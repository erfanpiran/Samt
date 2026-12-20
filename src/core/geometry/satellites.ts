/**
 * Pure analytical Keplerian satellite geometry, ground tracks, horizon footprints,
 * standard 15° time-zone helpers, and Qibla great-circle bearing (Stage P25, zero DOM/Three/adapter imports).
 */

export const SAT_EARTH_RADIUS_KM = 6371;
export const SAT_EARTH_MU_KM3_S2 = 398600.4418;
export const SAT_EARTH_OMEGA_RAD_S = (2 * Math.PI) / 86164.0905;
export const MECCA_LAT_LON = { latDeg: 21.4225, lonDeg: 39.8262 } as const;

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface AnalyticalSatelliteParams {
  readonly aKm: number;
  readonly e: number;
  readonly iDeg: number;
  readonly raanDeg: number;
  readonly argLatDeg: number;
}

export interface AnalyticalSatelliteState {
  readonly periodS: number;
  readonly periodMin: number;
  readonly perigeeRadiusKm: number;
  readonly apogeeRadiusKm: number;
  readonly perigeeAltKm: number;
  readonly apogeeAltKm: number;
  readonly radiusKm: number;
  readonly eciKm: readonly [number, number, number];
  readonly raDeg: number;
  readonly decDeg: number;
  readonly coverageFraction: number;
  readonly horizonHalfAngleDeg: number;
  readonly ascendingNodeDeg: number;
  readonly descendingNodeDeg: number;
  readonly orbitSense: 'prograde' | 'polar' | 'retrograde';
}

export interface GeoPoint {
  readonly latDeg: number;
  readonly lonDeg: number;
}

export interface GroundTrackResult {
  readonly subSatellite: GeoPoint & { readonly radiusKm: number; readonly horizonHalfAngleDeg: number };
  readonly segments: readonly (readonly GeoPoint[])[];
  readonly footprintSegments: readonly (readonly GeoPoint[])[];
}

const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;
const wrap180 = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;

export function computeAnalyticalSatellite(params: AnalyticalSatelliteParams): AnalyticalSatelliteState {
  const aKm = Math.max(SAT_EARTH_RADIUS_KM + 120, Math.min(200_000, Number.isFinite(params.aKm) ? params.aKm : 7000));
  const e = Math.max(0, Math.min(0.95, Number.isFinite(params.e) ? params.e : 0));
  const iDeg = Math.max(0, Math.min(180, Number.isFinite(params.iDeg) ? params.iDeg : 51.6));
  const raanDeg = wrap360(Number.isFinite(params.raanDeg) ? params.raanDeg : 0);
  const uDeg = wrap360(Number.isFinite(params.argLatDeg) ? params.argLatDeg : 0);

  const i = iDeg * DEG;
  const omegaNode = raanDeg * DEG;
  const u = uDeg * DEG;

  const radiusKm = (aKm * (1 - e * e)) / (1 + e * Math.cos(u));
  const perigeeRadiusKm = aKm * (1 - e);
  const apogeeRadiusKm = aKm * (1 + e);
  const periodS = 2 * Math.PI * Math.sqrt((aKm * aKm * aKm) / SAT_EARTH_MU_KM3_S2);

  const cosO = Math.cos(omegaNode);
  const sinO = Math.sin(omegaNode);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);

  const x = radiusKm * (cosO * cosU - sinO * sinU * cosI);
  const y = radiusKm * (sinO * cosU + cosO * sinU * cosI);
  const z = radiusKm * (sinU * sinI);

  const raDeg = wrap360(Math.atan2(y, x) * RAD);
  const decDeg = Math.asin(Math.max(-1, Math.min(1, z / radiusKm))) * RAD;

  const ratio = Math.min(1, SAT_EARTH_RADIUS_KM / radiusKm);
  const horizonHalfAngleDeg = Math.acos(ratio) * RAD;
  const coverageFraction = 0.5 * (1 - ratio);

  const orbitSense = Math.abs(iDeg - 90) < 0.5 ? 'polar' : iDeg < 90 ? 'prograde' : 'retrograde';

  return {
    periodS,
    periodMin: periodS / 60,
    perigeeRadiusKm,
    apogeeRadiusKm,
    perigeeAltKm: perigeeRadiusKm - SAT_EARTH_RADIUS_KM,
    apogeeAltKm: apogeeRadiusKm - SAT_EARTH_RADIUS_KM,
    radiusKm,
    eciKm: [x, y, z],
    raDeg,
    decDeg,
    coverageFraction,
    horizonHalfAngleDeg,
    ascendingNodeDeg: raanDeg,
    descendingNodeDeg: wrap360(raanDeg + 180),
    orbitSense,
  };
}

function splitAntimeridian(points: readonly GeoPoint[]): GeoPoint[][] {
  if (points.length === 0) return [];
  const segs: GeoPoint[][] = [];
  let current: GeoPoint[] = [points[0]!];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const pt = points[i]!;
    if (Math.abs(pt.lonDeg - prev.lonDeg) > 180) {
      segs.push(current);
      current = [pt];
    } else {
      current.push(pt);
    }
  }
  if (current.length > 0) segs.push(current);
  return segs;
}

/** Samples a small circle of angular radius `halfAngleDeg` around `(latDeg, lonDeg)` split safely at ±180°. */
export function sampleVisibilityFootprint(centerLatDeg: number, centerLonDeg: number, halfAngleDeg: number, samples = 72): GeoPoint[][] {
  const lat0 = centerLatDeg * DEG;
  const lon0 = centerLonDeg * DEG;
  const d = Math.max(0.1, Math.min(89.9, halfAngleDeg)) * DEG;
  const sinL = Math.sin(lat0);
  const cosL = Math.cos(lat0);
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);
  const pts: GeoPoint[] = [];
  for (let k = 0; k <= samples; k += 1) {
    const brg = (2 * Math.PI * k) / samples;
    const lat = Math.asin(Math.max(-1, Math.min(1, sinL * cosD + cosL * sinD * Math.cos(brg))));
    const lon = lon0 + Math.atan2(Math.sin(brg) * sinD * cosL, cosD - sinL * Math.sin(lat));
    pts.push({ latDeg: lat * RAD, lonDeg: wrap180(lon * RAD) });
  }
  return splitAntimeridian(pts);
}

/** Computes analytical satellite ground track and instantaneous Earth horizon visibility footprint. */
export function sampleSatelliteGroundTrack(
  params: AnalyticalSatelliteParams & { readonly gmstDeg: number; readonly orbits?: number; readonly segments?: number },
): GroundTrackResult {
  const state = computeAnalyticalSatellite(params);
  const orbits = params.orbits ?? 1;
  const segments = params.segments ?? 128;
  const meanMotionRadS = (2 * Math.PI) / state.periodS;
  const pts: GeoPoint[] = [];

  for (let k = 0; k <= segments; k += 1) {
    const dt = (k / segments) * orbits * state.periodS;
    const uDeg = wrap360(params.argLatDeg + meanMotionRadS * dt * RAD);
    const s = computeAnalyticalSatellite({ ...params, argLatDeg: uDeg });
    const ghaDeg = params.gmstDeg + SAT_EARTH_OMEGA_RAD_S * dt * RAD;
    pts.push({ latDeg: s.decDeg, lonDeg: wrap180(s.raDeg - ghaDeg) });
  }

  const subLat = state.decDeg;
  const subLon = wrap180(state.raDeg - params.gmstDeg);
  return {
    subSatellite: { latDeg: subLat, lonDeg: subLon, radiusKm: state.radiusKm, horizonHalfAngleDeg: state.horizonHalfAngleDeg },
    segments: splitAntimeridian(pts),
    footprintSegments: sampleVisibilityFootprint(subLat, subLon, state.horizonHalfAngleDeg, 72),
  };
}

/** Topocentric geometric elevation & azimuth from an observer `(latDeg, lonDeg)` to an ECI satellite vector. */
export function satelliteTopocentricFromEci(
  eciKm: readonly [number, number, number],
  obsLatDeg: number,
  obsLonDeg: number,
  gmstDeg: number,
): { altitudeDeg: number; azimuthDeg: number; slantRangeKm: number; visible: boolean } {
  const lst = (gmstDeg + obsLonDeg) * DEG;
  const phi = obsLatDeg * DEG;
  const ox = SAT_EARTH_RADIUS_KM * Math.cos(phi) * Math.cos(lst);
  const oy = SAT_EARTH_RADIUS_KM * Math.cos(phi) * Math.sin(lst);
  const oz = SAT_EARTH_RADIUS_KM * Math.sin(phi);
  const dx = eciKm[0] - ox;
  const dy = eciKm[1] - oy;
  const dz = eciKm[2] - oz;
  const slantRangeKm = Math.hypot(dx, dy, dz);
  const east = -Math.sin(lst) * dx + Math.cos(lst) * dy;
  const north = -Math.sin(phi) * Math.cos(lst) * dx - Math.sin(phi) * Math.sin(lst) * dy + Math.cos(phi) * dz;
  const up = Math.cos(phi) * Math.cos(lst) * dx + Math.cos(phi) * Math.sin(lst) * dy + Math.sin(phi) * dz;
  const altitudeDeg = Math.asin(Math.max(-1, Math.min(1, up / (slantRangeKm || 1)))) * RAD;
  const azimuthDeg = wrap360(Math.atan2(east, north) * RAD);
  return { altitudeDeg, azimuthDeg, slantRangeKm, visible: altitudeDeg > 0 };
}

/** Great-circle bearing (0° = North, clockwise N→E) and distance (km) from observer to target (default Mecca). */
export function computeBearingToTarget(
  fromLatDeg: number,
  fromLonDeg: number,
  toLatDeg = MECCA_LAT_LON.latDeg,
  toLonDeg = MECCA_LAT_LON.lonDeg,
): { bearingDeg: number; distanceKm: number } {
  const p1 = fromLatDeg * DEG;
  const p2 = toLatDeg * DEG;
  const dLon = (toLonDeg - fromLonDeg) * DEG;
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  const bearingDeg = wrap360(Math.atan2(y, x) * RAD);
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dLon / 2) ** 2;
  const distanceKm = 2 * SAT_EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return { bearingDeg, distanceKm };
}

export interface SatelliteOrbit3dEqj {
  readonly ringEqj: readonly [number, number, number][];
  readonly ascendingNodeEqj: readonly [number, number, number];
  readonly descendingNodeEqj: readonly [number, number, number];
  readonly perigeeEqj: readonly [number, number, number];
  readonly apogeeEqj: readonly [number, number, number];
  readonly bodyEqj: readonly [number, number, number];
}

/** Unit-sphere (EQJ) projection of an analytical satellite orbit ring, nodes (Ω/☋), apsides, and live position. */
export function sampleSatelliteOrbit3dEqj(params: AnalyticalSatelliteParams, segments = 128): SatelliteOrbit3dEqj {
  const unitFromU = (uDeg: number): [number, number, number] => {
    const s = computeAnalyticalSatellite({ ...params, argLatDeg: uDeg });
    const r = s.radiusKm || 1;
    return [s.eciKm[0] / r, s.eciKm[1] / r, s.eciKm[2] / r];
  };
  const ringEqj: [number, number, number][] = [];
  const count = Math.max(24, Math.floor(segments));
  for (let k = 0; k <= count; k += 1) {
    ringEqj.push(unitFromU((360 * k) / count));
  }
  return {
    ringEqj,
    ascendingNodeEqj: unitFromU(0),
    descendingNodeEqj: unitFromU(180),
    perigeeEqj: unitFromU(0),
    apogeeEqj: unitFromU(180),
    bodyEqj: unitFromU(params.argLatDeg),
  };
}

/** Standard 15° nautical time zone for east-positive longitude in [-180°, 180°]. */
export function standardTimeZoneForLon(lonDeg: number): { offsetHours: number; centralMeridianDeg: number; lmtMinusUtcHours: number; label: string } {
  const wrapped = wrap180(lonDeg);
  const offsetHours = Math.max(-12, Math.min(12, Math.round(wrapped / 15)));
  const label = offsetHours === 0 ? 'UTC±0' : `UTC${offsetHours > 0 ? '+' : ''}${offsetHours}`;
  return {
    offsetHours,
    centralMeridianDeg: offsetHours * 15,
    lmtMinusUtcHours: wrapped / 15,
    label,
  };
}
