import type { Vec3 } from '../geometry/vector';

/** Educational two-body elements: geocentric mean equator/equinox J2000, UTC epoch. */
export interface ClassicalElements {
  kind: 'classical';
  aKm: number;
  e: number;
  iDeg: number;
  raanDeg: number;
  omegaDeg: number;
  epochUtcMs: number;
  anomalyKind: 'mean' | 'true' | 'eccentric';
  anomalyDeg: number;
}
export type OrbitError = 'epoch' | 'finite' | 'eccentricity' | 'axis' | 'angles' | 'circular' | 'equatorial' | 'earth' | 'altitudes' | 'tleFormat' | 'checksum' | 'catalog' | 'meanMotion' | 'omm' | 'unsupported' | 'propagation' | 'limit';
export class OrbitInputError extends Error {
  constructor(public readonly code: OrbitError) { super(code); }
}
export const MU_KM3_S2 = 398600.4418;
export const ALTITUDE_RADIUS_KM = 6378.137;
export const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;
export const wrapRad = (x: number): number => ((x % TAU) + TAU) % TAU;

/** Require explicit UTC, calendar-valid date; never silently accept local time or roll February 30. */
export function parseUtc(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/.test(value)) throw new OrbitInputError('epoch');
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 19) !== value.slice(0, 19)) throw new OrbitInputError('epoch');
  return ms;
}

export function validateClassical(o: ClassicalElements): void {
  if (!Number.isFinite(o.epochUtcMs) || o.epochUtcMs < Date.UTC(1957, 0, 1) || o.epochUtcMs >= Date.UTC(2101, 0, 1)) throw new OrbitInputError('epoch');
  if (![o.aKm, o.e, o.iDeg, o.raanDeg, o.omegaDeg, o.anomalyDeg].every(Number.isFinite)) throw new OrbitInputError('finite');
  if (o.aKm <= 0 || o.aKm > 1e6) throw new OrbitInputError('axis');
  if (o.e < 0 || o.e >= 1) throw new OrbitInputError('eccentricity');
  if (o.e < 1e-6) throw new OrbitInputError('circular');
  if (o.iDeg < 0 || o.iDeg > 180 || [o.raanDeg, o.omegaDeg, o.anomalyDeg].some(x => x < 0 || x >= 360) || !['mean', 'true', 'eccentric'].includes(o.anomalyKind)) throw new OrbitInputError('angles');
  if (Math.abs(Math.sin(o.iDeg * DEG)) < 1e-6) throw new OrbitInputError('equatorial');
  if (o.aKm * (1 - o.e) <= ALTITUDE_RADIUS_KM) throw new OrbitInputError('earth');
}

export function fromAltitudes(perigeeKm: number, apogeeKm: number): { aKm: number; e: number } {
  if (![perigeeKm, apogeeKm].every(Number.isFinite) || perigeeKm <= 0 || apogeeKm < perigeeKm) throw new OrbitInputError('altitudes');
  const rp = perigeeKm + ALTITUDE_RADIUS_KM, ra = apogeeKm + ALTITUDE_RADIUS_KM;
  return fromCenterDistances(rp, ra);
}

/** Distances from Earth's centre, NOT heights above a surface. Both apsides must clear the reference radius. */
export function fromCenterDistances(rp: number, ra: number): { aKm: number; e: number } {
  if (![rp,ra].every(Number.isFinite) || rp <= ALTITUDE_RADIUS_KM || ra < rp) throw new OrbitInputError('altitudes');
  return { aKm: (rp + ra) / 2, e: (ra - rp) / (ra + rp) };
}

/** Bracketed solve, including high eccentricity: Newton alone need not converge. */
export function eccentricFromMean(meanRad: number, e: number): number {
  if (!Number.isFinite(meanRad) || !Number.isFinite(e) || e < 0 || e >= 1) throw new OrbitInputError('eccentricity');
  const m = wrapRad(meanRad);
  let lo = 0, hi = TAU;
  for (let j = 0; j < 60; j++) {
    const mid = (lo + hi) / 2;
    if (mid - e * Math.sin(mid) < m) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
export function meanFromTrue(trueRad: number, e: number): number {
  const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(trueRad), e + Math.cos(trueRad));
  return wrapRad(E - e * Math.sin(E));
}
export function trueFromEccentric(E: number, e: number): number {
  return wrapRad(Math.atan2(Math.sqrt(1 - e * e) * Math.sin(E), Math.cos(E) - e));
}
export function classicalAnomalies(o: ClassicalElements, utcMs: number) {
  const anomaly=o.anomalyDeg*DEG;
  const mean0 = o.anomalyKind === 'mean' ? anomaly : o.anomalyKind === 'eccentric' ? anomaly-o.e*Math.sin(anomaly) : meanFromTrue(anomaly, o.e);
  const mean = wrapRad(mean0 + Math.sqrt(MU_KM3_S2 / o.aKm ** 3) * (utcMs - o.epochUtcMs) / 1000);
  const eccentric = eccentricFromMean(mean,o.e);
  return { mean, eccentric, true: trueFromEccentric(eccentric,o.e) };
}
export function derivedOrbit(o: ClassicalElements) {
  return { periodS: TAU * Math.sqrt(o.aKm ** 3 / MU_KM3_S2), perigeeKm: o.aKm * (1 - o.e) - ALTITUDE_RADIUS_KM, apogeeKm: o.aKm * (1 + o.e) - ALTITUDE_RADIUS_KM, perigeeRadiusKm: o.aKm * (1 - o.e), apogeeRadiusKm: o.aKm * (1 + o.e) };
}

/** Elliptical two-body position in EQJ km; no drag, J2, lunar/solar forces, manoeuvres or light time. */
export function classicalPosition(o: ClassicalElements, utcMs: number): Vec3 {
  const E = classicalAnomalies(o,utcMs).eccentric;
  const x = o.aKm * (Math.cos(E) - o.e), y = o.aKm * Math.sqrt(1 - o.e * o.e) * Math.sin(E);
  const O = o.raanDeg * DEG, w = o.omegaDeg * DEG, i = o.iDeg * DEG;
  const p = Math.cos(w) * x - Math.sin(w) * y, q = Math.sin(w) * x + Math.cos(w) * y;
  return [Math.cos(O) * p - Math.sin(O) * Math.cos(i) * q, Math.sin(O) * p + Math.cos(O) * Math.cos(i) * q, Math.sin(i) * q];
}
