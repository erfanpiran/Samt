import { eciToEcf, gstime, json2satrec, propagate, sgp4, twoline2satrec, type OMMJsonObject, type SatRec } from './satelliteJsRuntime';
import { applyMatrix, transpose } from '../core/coordinates/frames';
import { geodeticToEcef, PROVIDER_ELLIPSOID } from '../core/geodesy/ellipsoid';
import { normalizeKnownNonZero, type Vec3 } from '../core/geometry/vector';
import { ALTITUDE_RADIUS_KM, classicalPosition, DEG, derivedOrbit, OrbitInputError, validateClassical, type ClassicalElements } from '../core/satellites/orbit';
import { ommObject, parseOmm, parseTle, sourceAge, tleLines, type MeanSource } from '../core/satellites/source';
import { createObserverFrames, observerPositionM, type ObserverFrames, type ObserverSite } from './astronomyEngine';

export type SatelliteOrbit = ClassicalElements | MeanSource;
const records = new Map<string, SatRec>();
export function sourceRecord(source: MeanSource): SatRec {
  let rec = records.get(source.source);
  if (!rec) {
    rec = source.kind === 'tle' ? twoline2satrec(...tleLines(source.source)) : json2satrec(ommObject(source.source) as unknown as OMMJsonObject);
    if (rec.error) throw new OrbitInputError('propagation');
    if (records.size >= 24) records.delete(records.keys().next().value!);
    records.set(source.source, rec);
  }
  return rec;
}
/** Reparse source at every trust boundary; no editable TLE/OMM mean elements. */
export function validatedOrbit(o: SatelliteOrbit): SatelliteOrbit {
  if (o.kind === 'classical') { validateClassical(o); return { ...o }; }
  const parsed = o.kind === 'tle' ? parseTle(o.source) : o.kind === 'omm' ? parseOmm(o.source) : null;
  if (!parsed) throw new OrbitInputError('unsupported');
  const rec = sourceRecord(parsed);
  if (!sgp4(rec, 0)) throw new OrbitInputError('propagation');
  return parsed;
}
export function orbitPeriodS(o: SatelliteOrbit): number { return o.kind === 'classical' ? derivedOrbit(o).periodS : 86400 / o.meanMotionRevDay; }
/** Official SGP4 output, TEME km, without extra community decay heuristic; used for published-vector verification. */
export function temeAtMinutes(source: MeanSource, minutes: number): Vec3 {
  const pv = sgp4(sourceRecord(source), minutes);
  if (!pv) throw new OrbitInputError('propagation');
  return [pv.position.x, pv.position.y, pv.position.z];
}
export function geocentricPosition(o: SatelliteOrbit, utcMs: number): Vec3 {
  if (!Number.isFinite(utcMs) || utcMs < Date.UTC(1957, 0, 1) || utcMs >= Date.UTC(2101, 0, 1)) throw new OrbitInputError('epoch');
  if (o.kind === 'classical') return classicalPosition(o, utcMs);
  const pv = propagate(sourceRecord(o), new Date(utcMs), { communityDecayCheckEnabled: true });
  if (!pv || ![pv.position.x, pv.position.y, pv.position.z].every(Number.isFinite)) throw new OrbitInputError('propagation');
  return [pv.position.x, pv.position.y, pv.position.z];
}
/** TEME → PEF using Vallado GMST(UTC≈UT1), xp=yp=0; PEF≈ECEF. No TEME→EQJ shortcut. */
export function temeToEcefKm(teme: Vec3, utcMs: number): Vec3 {
  const p = eciToEcf({ x: teme[0], y: teme[1], z: teme[2] }, gstime(new Date(utcMs)));
  return [p.x, p.y, p.z];
}
export function ecefToTopocentric(pKm: Vec3, site: ObserverSite): Vec3 {
  const obs = geodeticToEcef(PROVIDER_ELLIPSOID, site.latitudeDeg, site.longitudeDeg, site.heightM);
  const [x, y, z] = pKm.map((v, i) => v - obs[i]! / 1000) as [number, number, number];
  const lat = site.latitudeDeg * DEG, lon = site.longitudeDeg * DEG;
  return [-Math.sin(lon) * x + Math.cos(lon) * y, -Math.sin(lat) * Math.cos(lon) * x - Math.sin(lat) * Math.sin(lon) * y + Math.cos(lat) * z, Math.cos(lat) * Math.cos(lon) * x + Math.cos(lat) * Math.sin(lon) * y + Math.sin(lat) * z];
}
export function satelliteObservation(o: SatelliteOrbit, utcMs: number, site: ObserverSite, frames?: ObserverFrames) {
  const p = geocentricPosition(o, utcMs);
  let enu: Vec3;
  if (o.kind === 'classical') {
    const obs = observerPositionM(utcMs, site, 'eqj');
    const relative: Vec3 = [p[0] - obs[0] / 1000, p[1] - obs[1] / 1000, p[2] - obs[2] / 1000];
    enu = applyMatrix((frames ?? createObserverFrames(utcMs, site)).eqjToHorizontal, relative);
  } else enu = ecefToTopocentric(temeToEcefKm(p, utcMs), site);
  const rangeKm = Math.hypot(...enu);
  if (!(rangeKm > 0) || !Number.isFinite(rangeKm)) throw new OrbitInputError('propagation');
  const horizontal = Math.hypot(enu[0], enu[1]);
  return { geocentricRadiusKm: Math.hypot(...p), referenceAltitudeKm: Math.hypot(...p)-ALTITUDE_RADIUS_KM, enu: normalizeKnownNonZero(enu), rangeKm, azimuthDeg: horizontal / rangeKm < 1e-10 ? null : ((Math.atan2(enu[0], enu[1]) / DEG) + 360) % 360, elevationDeg: Math.atan2(enu[2], horizontal) / DEG, age: sourceAge(o.epochUtcMs, utcMs) };
}
/** Direction registered to the CURRENT horizon for drawing only. This is not an inertial TEME→J2000 position. */
export function satelliteDisplayDirection(enu: Vec3, frames: ObserverFrames): Vec3 { return applyMatrix(transpose(frames.eqjToHorizontal), enu); }
