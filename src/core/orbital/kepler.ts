/**
 * Pure, side-effect-free Keplerian orbital mechanics engine (SAMT v1.1 Stage 3).
 * Zero DOM, React, Three.js, or Zustand imports.
 *
 * Conventions (docs/SCIENCE_CONVENTIONS.md):
 * - Angles: radians internally; degree fields/helpers at API boundaries.
 * - Reference frame: Celestial Equator / ECI J2000 (EQJ).
 * - Horizontal Azimuth: 0° = True North, clockwise N → E (`atan2(E, N)`).
 * - Geographic longitude: East-positive [-180°, +180°].
 */

export const EARTH_RADIUS_EQ_KM = 6378.137;
export const EARTH_MU_KM3_S2 = 398600.4418;
export const EARTH_J2 = 1.08262668e-3;
export const SIDEREAL_DAY_S = 86164.0905;
export const EARTH_OMEGA_RAD_S = (2 * Math.PI) / SIDEREAL_DAY_S;
export const MIN_SAFE_PERIGEE_ALT_KM = 120;
export const MAX_KEPLER_ECCENTRICITY = 0.90;
export const MAX_SEMI_MAJOR_AXIS_KM = 200_000;

const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export type KeplerianPresetId = 'iss' | 'geo' | 'molniya' | 'sso' | 'custom';

export interface KeplerianElements {
  readonly semiMajorAxisKm: number;
  readonly eccentricity: number;
  readonly inclinationDeg: number;
  readonly raanDeg: number;
  readonly argPeriapsisDeg: number;
  readonly meanAnomalyAtEpochDeg: number;
  readonly epochMs: number;
  readonly j2Precession: boolean;
}

export interface KeplerianSatellite extends KeplerianElements {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly presetId?: KeplerianPresetId;
  readonly visible: boolean;
  readonly showMarkers: boolean;
  readonly showSightline: boolean;
}

export interface OrbitalKeyPoint {
  readonly trueAnomalyRad: number;
  readonly radiusKm: number;
  readonly speedKmS: number;
  readonly eciKm: readonly [number, number, number];
  readonly velKmS: readonly [number, number, number];
  readonly unitEqj: readonly [number, number, number];
  readonly raDeg: number;
  readonly decDeg: number;
}

export interface KeplerianState {
  readonly meanMotionRadS: number;
  readonly periodS: number;
  readonly periodMin: number;
  readonly meanAnomalyRad: number;
  readonly eccentricAnomalyRad: number;
  readonly trueAnomalyRad: number;
  readonly radiusKm: number;
  readonly speedKmS: number;
  readonly perigeeRadiusKm: number;
  readonly apogeeRadiusKm: number;
  readonly perigeeAltKm: number;
  readonly apogeeAltKm: number;
  readonly perigeeSpeedKmS: number;
  readonly apogeeSpeedKmS: number;
  readonly eciKm: readonly [number, number, number];
  readonly velKmS: readonly [number, number, number];
  readonly unitEqj: readonly [number, number, number];
  readonly raDeg: number;
  readonly decDeg: number;
  readonly horizonHalfAngleDeg: number;
  readonly coverageFraction: number;
  readonly orbitSense: 'prograde' | 'polar' | 'retrograde';
  readonly effRaanDeg: number;
  readonly effArgPeriapsisDeg: number;
  readonly nodalRateDegPerDay: number;
  readonly apsidalRateDegPerDay: number;
  readonly keyPoints: {
    readonly ascendingNode: OrbitalKeyPoint;
    readonly descendingNode: OrbitalKeyPoint;
    readonly perigee: OrbitalKeyPoint;
    readonly apogee: OrbitalKeyPoint;
  };
}

export interface KeplerianTopocentric {
  readonly azimuthDeg: number;
  readonly altitudeDeg: number;
  readonly zenithDistanceDeg: number;
  readonly slantRangeKm: number;
  readonly topocentricUnitEqj: readonly [number, number, number];
  readonly topocentricRaDeg: number;
  readonly topocentricDecDeg: number;
  readonly geocentricRaDeg: number;
  readonly geocentricDecDeg: number;
  readonly parallaxDeg: number;
  readonly subLatDeg: number;
  readonly subLonDeg: number;
  readonly aboveHorizon: boolean;
}

export interface GeoLatLonPoint {
  readonly latDeg: number;
  readonly lonDeg: number;
}

export interface KeplerGroundTrack {
  readonly subSatellite: GeoLatLonPoint & { readonly radiusKm: number; readonly horizonHalfAngleDeg: number };
  readonly segments: readonly (readonly GeoLatLonPoint[])[];
  readonly footprintSegments: readonly (readonly GeoLatLonPoint[])[];
}

export interface PassTrackPoint {
  readonly utcMs: number;
  readonly altitudeDeg: number;
  readonly azimuthDeg: number;
  readonly slantRangeKm: number;
}

export interface KeplerPassSummary {
  readonly aosUtcMs: number;
  readonly aosAzimuthDeg: number;
  readonly maxUtcMs: number;
  readonly maxElevationDeg: number;
  readonly maxAzimuthDeg: number;
  readonly losUtcMs: number;
  readonly losAzimuthDeg: number;
  readonly durationS: number;
  readonly clippedStart: boolean;
  readonly clippedEnd: boolean;
  readonly track: readonly PassTrackPoint[];
}

export interface Ellipse2dSample {
  readonly orbitPoints: readonly (readonly [number, number])[];
  readonly earthRadiusKm: number;
  readonly semiMajorAxisKm: number;
  readonly semiMinorAxisKm: number;
  readonly perigee: readonly [number, number];
  readonly apogee: readonly [number, number];
  readonly ascendingNode: readonly [number, number];
  readonly descendingNode: readonly [number, number];
  readonly satellite: readonly [number, number];
  readonly trueAnomalyDeg: number;
}

export const wrapRadTwoPi = (rad: number): number => ((rad % TWO_PI) + TWO_PI) % TWO_PI;
export const wrapDeg360 = (deg: number): number => ((deg % 360) + 360) % 360;
export const wrapDeg180 = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * Enforces physical orbital constraints:
 * - e ∈ [0, 0.90]
 * - perigee radius r_p = a(1 − e) ≥ R_E + 120 km
 * - a ∈ [R_E + 120, 200,000] km
 */
export function sanitizeKeplerianElements<T extends KeplerianElements>(el: T): T {
  const e = clamp(Number.isFinite(el.eccentricity) ? el.eccentricity : 0, 0, MAX_KEPLER_ECCENTRICITY);
  const minSafeA = (EARTH_RADIUS_EQ_KM + MIN_SAFE_PERIGEE_ALT_KM) / (1 - e);
  const rawA = Number.isFinite(el.semiMajorAxisKm) ? el.semiMajorAxisKm : EARTH_RADIUS_EQ_KM + 420;
  const semiMajorAxisKm = clamp(rawA, minSafeA, MAX_SEMI_MAJOR_AXIS_KM);
  return {
    ...el,
    semiMajorAxisKm,
    eccentricity: e,
    inclinationDeg: clamp(Number.isFinite(el.inclinationDeg) ? el.inclinationDeg : 0, 0, 180),
    raanDeg: wrapDeg360(Number.isFinite(el.raanDeg) ? el.raanDeg : 0),
    argPeriapsisDeg: wrapDeg360(Number.isFinite(el.argPeriapsisDeg) ? el.argPeriapsisDeg : 0),
    meanAnomalyAtEpochDeg: wrapDeg360(Number.isFinite(el.meanAnomalyAtEpochDeg) ? el.meanAnomalyAtEpochDeg : 0),
    epochMs: Number.isFinite(el.epochMs) ? el.epochMs : Date.UTC(2026, 0, 1),
    j2Precession: Boolean(el.j2Precession),
  };
}

/**
 * Solves Kepler's equation E − e·sin(E) = M via Newton-Raphson to < 1e-12 rad.
 */
export function solveKeplerEquation(meanAnomalyRad: number, eccentricity: number): number {
  const e = clamp(eccentricity, 0, MAX_KEPLER_ECCENTRICITY);
  const M = wrapRadTwoPi(meanAnomalyRad);
  if (e < 1e-12) return M;
  let E = e < 0.8 ? M + (e * Math.sin(M)) / (1 - e * Math.cos(M)) : Math.PI;
  for (let iter = 0; iter < 32; iter += 1) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const delta = f / fp;
    E -= delta;
    if (Math.abs(delta) < 1e-13 && Math.abs(E - e * Math.sin(E) - M) < 1e-12) break;
  }
  return wrapRadTwoPi(E);
}

/** True anomaly ν ∈ [0, 2π) from eccentric anomaly E and eccentricity e. */
export function eccentricToTrueAnomaly(E: number, e: number): number {
  const halfE = E / 2;
  const sinV2 = Math.sqrt(1 + e) * Math.sin(halfE);
  const cosV2 = Math.sqrt(1 - e) * Math.cos(halfE);
  return wrapRadTwoPi(2 * Math.atan2(sinV2, cosV2));
}

/** Rotate perifocal vector (p, q) into ECI J2000 via R_z(Ω) · R_x(i) · R_z(ω). */
function perifocalToEci(
  xp: number,
  yp: number,
  cosO: number,
  sinO: number,
  cosI: number,
  sinI: number,
  cosW: number,
  sinW: number,
): [number, number, number] {
  // P = R_z(Ω) R_x(i) R_z(ω) [1,0,0], Q = ... [0,1,0]
  const px = cosO * cosW - sinO * sinW * cosI;
  const py = sinO * cosW + cosO * sinW * cosI;
  const pz = sinW * sinI;
  const qx = -cosO * sinW - sinO * cosW * cosI;
  const qy = -sinO * sinW + cosO * cosW * cosI;
  const qz = cosW * sinI;
  return [xp * px + yp * qx, xp * py + yp * qy, xp * pz + yp * qz];
}

function keyPointFromNu(
  nuRad: number,
  a: number,
  e: number,
  p: number,
  cosO: number,
  sinO: number,
  cosI: number,
  sinI: number,
  cosW: number,
  sinW: number,
): OrbitalKeyPoint {
  const cosNu = Math.cos(nuRad);
  const sinNu = Math.sin(nuRad);
  const r = p / (1 + e * cosNu);
  const xp = r * cosNu;
  const yp = r * sinNu;
  const vFactor = Math.sqrt(EARTH_MU_KM3_S2 / p);
  const vxp = -vFactor * sinNu;
  const vyp = vFactor * (e + cosNu);
  const eciKm = perifocalToEci(xp, yp, cosO, sinO, cosI, sinI, cosW, sinW);
  const velKmS = perifocalToEci(vxp, vyp, cosO, sinO, cosI, sinI, cosW, sinW);
  const norm = Math.hypot(eciKm[0], eciKm[1], eciKm[2]) || 1;
  const unitEqj: [number, number, number] = [eciKm[0] / norm, eciKm[1] / norm, eciKm[2] / norm];
  const speedKmS = Math.sqrt(Math.max(0, EARTH_MU_KM3_S2 * (2 / r - 1 / a)));
  return {
    trueAnomalyRad: wrapRadTwoPi(nuRad),
    radiusKm: r,
    speedKmS,
    eciKm,
    velKmS,
    unitEqj,
    raDeg: wrapDeg360(Math.atan2(unitEqj[1], unitEqj[0]) * RAD),
    decDeg: Math.asin(clamp(unitEqj[2], -1, 1)) * RAD,
  };
}

/** Secular J₂ nodal & apsidal drift rates (rad/s). */
export function computeJ2RatesRadS(aKm: number, e: number, iRad: number): { raanDotRadS: number; argPDotRadS: number } {
  const p = aKm * (1 - e * e);
  const n = Math.sqrt(EARTH_MU_KM3_S2 / (aKm * aKm * aKm));
  const factor = 1.5 * EARTH_J2 * (EARTH_RADIUS_EQ_KM / p) ** 2 * n;
  const cosI = Math.cos(iRad);
  return {
    raanDotRadS: -factor * cosI,
    argPDotRadS: 0.5 * factor * (5 * cosI * cosI - 1),
  };
}

/** Exact Keplerian state propagation at `utcMs` (with optional J₂ secular precession). */
export function propagateKepler(elements: KeplerianElements, utcMs: number): KeplerianState {
  const el = sanitizeKeplerianElements(elements);
  const a = el.semiMajorAxisKm;
  const e = el.eccentricity;
  const iRad = el.inclinationDeg * DEG;
  const p = a * (1 - e * e);
  const meanMotionRadS = Math.sqrt(EARTH_MU_KM3_S2 / (a * a * a));
  const periodS = TWO_PI / meanMotionRadS;
  const dtS = (utcMs - el.epochMs) / 1000;

  const { raanDotRadS, argPDotRadS } = computeJ2RatesRadS(a, e, iRad);
  const effRaanRad = (el.raanDeg * DEG) + (el.j2Precession ? raanDotRadS * dtS : 0);
  const effArgPRad = (el.argPeriapsisDeg * DEG) + (el.j2Precession ? argPDotRadS * dtS : 0);
  const effRaanDeg = wrapDeg360(effRaanRad * RAD);
  const effArgPeriapsisDeg = wrapDeg360(effArgPRad * RAD);

  const meanAnomalyRad = wrapRadTwoPi(el.meanAnomalyAtEpochDeg * DEG + meanMotionRadS * dtS);
  const eccentricAnomalyRad = solveKeplerEquation(meanAnomalyRad, e);
  const trueAnomalyRad = eccentricToTrueAnomaly(eccentricAnomalyRad, e);

  const cosO = Math.cos(effRaanRad);
  const sinO = Math.sin(effRaanRad);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);
  const cosW = Math.cos(effArgPRad);
  const sinW = Math.sin(effArgPRad);

  const live = keyPointFromNu(trueAnomalyRad, a, e, p, cosO, sinO, cosI, sinI, cosW, sinW);
  const perigee = keyPointFromNu(0, a, e, p, cosO, sinO, cosI, sinI, cosW, sinW);
  const apogee = keyPointFromNu(Math.PI, a, e, p, cosO, sinO, cosI, sinI, cosW, sinW);
  const ascendingNode = keyPointFromNu(-effArgPRad, a, e, p, cosO, sinO, cosI, sinI, cosW, sinW);
  const descendingNode = keyPointFromNu(Math.PI - effArgPRad, a, e, p, cosO, sinO, cosI, sinI, cosW, sinW);

  const perigeeRadiusKm = a * (1 - e);
  const apogeeRadiusKm = a * (1 + e);
  const ratio = clamp(EARTH_RADIUS_EQ_KM / live.radiusKm, 0, 1);
  const orbitSense = Math.abs(el.inclinationDeg - 90) < 0.5 ? 'polar' : el.inclinationDeg < 90 ? 'prograde' : 'retrograde';

  return {
    meanMotionRadS,
    periodS,
    periodMin: periodS / 60,
    meanAnomalyRad,
    eccentricAnomalyRad,
    trueAnomalyRad,
    radiusKm: live.radiusKm,
    speedKmS: live.speedKmS,
    perigeeRadiusKm,
    apogeeRadiusKm,
    perigeeAltKm: perigeeRadiusKm - EARTH_RADIUS_EQ_KM,
    apogeeAltKm: apogeeRadiusKm - EARTH_RADIUS_EQ_KM,
    perigeeSpeedKmS: perigee.speedKmS,
    apogeeSpeedKmS: apogee.speedKmS,
    eciKm: live.eciKm,
    velKmS: live.velKmS,
    unitEqj: live.unitEqj,
    raDeg: live.raDeg,
    decDeg: live.decDeg,
    horizonHalfAngleDeg: Math.acos(ratio) * RAD,
    coverageFraction: 0.5 * (1 - ratio),
    orbitSense,
    effRaanDeg,
    effArgPeriapsisDeg,
    nodalRateDegPerDay: raanDotRadS * RAD * 86400,
    apsidalRateDegPerDay: argPDotRadS * RAD * 86400,
    keyPoints: {
      ascendingNode,
      descendingNode,
      perigee,
      apogee,
    },
  };
}

/** Exact observer-to-satellite topocentric geometry (azimuth 0° = N, clockwise N → E). */
export function computeKeplerTopocentric(
  state: KeplerianState,
  obsLatDeg: number,
  obsLonDeg: number,
  obsHeightM: number,
  gmstDeg: number,
): KeplerianTopocentric {
  const lst = (gmstDeg + obsLonDeg) * DEG;
  const phi = obsLatDeg * DEG;
  const rObs = EARTH_RADIUS_EQ_KM + obsHeightM / 1000;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const cosLst = Math.cos(lst);
  const sinLst = Math.sin(lst);

  const ox = rObs * cosPhi * cosLst;
  const oy = rObs * cosPhi * sinLst;
  const oz = rObs * sinPhi;

  const dx = state.eciKm[0] - ox;
  const dy = state.eciKm[1] - oy;
  const dz = state.eciKm[2] - oz;
  const slantRangeKm = Math.hypot(dx, dy, dz) || 1;
  const topocentricUnitEqj: [number, number, number] = [dx / slantRangeKm, dy / slantRangeKm, dz / slantRangeKm];

  const east = -sinLst * dx + cosLst * dy;
  const north = -sinPhi * cosLst * dx - sinPhi * sinLst * dy + cosPhi * dz;
  const up = cosPhi * cosLst * dx + cosPhi * sinLst * dy + sinPhi * dz;

  const altitudeDeg = Math.asin(clamp(up / slantRangeKm, -1, 1)) * RAD;
  const azimuthDeg = wrapDeg360(Math.atan2(east, north) * RAD);
  const topocentricRaDeg = wrapDeg360(Math.atan2(topocentricUnitEqj[1], topocentricUnitEqj[0]) * RAD);
  const topocentricDecDeg = Math.asin(clamp(topocentricUnitEqj[2], -1, 1)) * RAD;
  const dot = clamp(
    state.unitEqj[0] * topocentricUnitEqj[0] +
      state.unitEqj[1] * topocentricUnitEqj[1] +
      state.unitEqj[2] * topocentricUnitEqj[2],
    -1,
    1,
  );
  const parallaxDeg = Math.acos(dot) * RAD;

  return {
    azimuthDeg,
    altitudeDeg,
    zenithDistanceDeg: 90 - altitudeDeg,
    slantRangeKm,
    topocentricUnitEqj,
    topocentricRaDeg,
    topocentricDecDeg,
    geocentricRaDeg: state.raDeg,
    geocentricDecDeg: state.decDeg,
    parallaxDeg,
    subLatDeg: state.decDeg,
    subLonDeg: wrapDeg180(state.raDeg - gmstDeg),
    aboveHorizon: altitudeDeg > 0,
  };
}

export interface KeplerOrbit3dEqj {
  readonly ringEqj: readonly [number, number, number][];
  readonly ascendingNodeEqj: readonly [number, number, number];
  readonly descendingNodeEqj: readonly [number, number, number];
  readonly perigeeEqj: readonly [number, number, number];
  readonly apogeeEqj: readonly [number, number, number];
  readonly bodyEqj: readonly [number, number, number];
}

/** Unit-sphere EQJ orbit ring (sampled uniformly in true anomaly ν) + key points + live body. */
export function sampleKeplerOrbit3dEqj(elements: KeplerianElements, utcMs: number, segments = 128): KeplerOrbit3dEqj {
  const el = sanitizeKeplerianElements(elements);
  const st = propagateKepler(el, utcMs);
  const a = el.semiMajorAxisKm;
  const e = el.eccentricity;
  const p = a * (1 - e * e);
  const iRad = el.inclinationDeg * DEG;
  const effO = st.effRaanDeg * DEG;
  const effW = st.effArgPeriapsisDeg * DEG;
  const cosO = Math.cos(effO);
  const sinO = Math.sin(effO);
  const cosI = Math.cos(iRad);
  const sinI = Math.sin(iRad);
  const cosW = Math.cos(effW);
  const sinW = Math.sin(effW);

  const count = Math.max(24, Math.floor(segments));
  const ringEqj: [number, number, number][] = [];
  for (let k = 0; k <= count; k += 1) {
    const nu = (TWO_PI * k) / count;
    const pt = keyPointFromNu(nu, a, e, p, cosO, sinO, cosI, sinI, cosW, sinW);
    ringEqj.push([pt.unitEqj[0], pt.unitEqj[1], pt.unitEqj[2]]);
  }
  return {
    ringEqj,
    ascendingNodeEqj: st.keyPoints.ascendingNode.unitEqj,
    descendingNodeEqj: st.keyPoints.descendingNode.unitEqj,
    perigeeEqj: st.keyPoints.perigee.unitEqj,
    apogeeEqj: st.keyPoints.apogee.unitEqj,
    bodyEqj: st.unitEqj,
  };
}

/** Perifocal 2D ellipse coordinates (x toward Perigee, Earth disk centered at focus 0,0). */
export function sampleKeplerEllipse2d(elements: KeplerianElements, utcMs: number, segments = 128): Ellipse2dSample {
  const el = sanitizeKeplerianElements(elements);
  const st = propagateKepler(el, utcMs);
  const a = el.semiMajorAxisKm;
  const e = el.eccentricity;
  const b = a * Math.sqrt(Math.max(0, 1 - e * e));
  const p = a * (1 - e * e);
  const effW = st.effArgPeriapsisDeg * DEG;

  const pt = (nu: number): [number, number] => {
    const r = p / (1 + e * Math.cos(nu));
    return [r * Math.cos(nu), r * Math.sin(nu)];
  };
  const orbitPoints: [number, number][] = [];
  const count = Math.max(48, Math.floor(segments));
  for (let k = 0; k <= count; k += 1) {
    orbitPoints.push(pt((TWO_PI * k) / count));
  }
  return {
    orbitPoints,
    earthRadiusKm: EARTH_RADIUS_EQ_KM,
    semiMajorAxisKm: a,
    semiMinorAxisKm: b,
    perigee: pt(0),
    apogee: pt(Math.PI),
    ascendingNode: pt(-effW),
    descendingNode: pt(Math.PI - effW),
    satellite: pt(st.trueAnomalyRad),
    trueAnomalyDeg: wrapDeg360(st.trueAnomalyRad * RAD),
  };
}

function splitAntimeridian(points: readonly GeoLatLonPoint[]): GeoLatLonPoint[][] {
  if (points.length === 0) return [];
  const segs: GeoLatLonPoint[][] = [];
  let current: GeoLatLonPoint[] = [points[0]!];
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

function sampleFootprint(centerLatDeg: number, centerLonDeg: number, halfAngleDeg: number, samples = 72): GeoLatLonPoint[][] {
  const lat0 = centerLatDeg * DEG;
  const lon0 = centerLonDeg * DEG;
  const d = clamp(halfAngleDeg, 0.1, 89.9) * DEG;
  const sinL = Math.sin(lat0);
  const cosL = Math.cos(lat0);
  const sinD = Math.sin(d);
  const cosD = Math.cos(d);
  const pts: GeoLatLonPoint[] = [];
  for (let k = 0; k <= samples; k += 1) {
    const brg = (TWO_PI * k) / samples;
    const lat = Math.asin(clamp(sinL * cosD + cosL * sinD * Math.cos(brg), -1, 1));
    const lon = lon0 + Math.atan2(Math.sin(brg) * sinD * cosL, cosD - sinL * Math.sin(lat));
    pts.push({ latDeg: lat * RAD, lonDeg: wrapDeg180(lon * RAD) });
  }
  return splitAntimeridian(pts);
}

/** Exact Keplerian ground track (propagated densely over 1.75 orbits by default for continuous trajectories). */
export function sampleKeplerGroundTrack(
  elements: KeplerianElements,
  utcMs: number,
  gmstDeg: number,
  orbits = 1.75,
  segments = 360,
): KeplerGroundTrack {
  const el = sanitizeKeplerianElements(elements);
  const cur = propagateKepler(el, utcMs);
  const count = Math.max(96, Math.floor(segments));
  const totalS = orbits * cur.periodS;
  const startS = -0.5 * cur.periodS;
  const pts: GeoLatLonPoint[] = [];
  for (let k = 0; k <= count; k += 1) {
    const dtS = startS + (k / count) * totalS;
    const st = propagateKepler(el, utcMs + dtS * 1000);
    const ghaDeg = gmstDeg + EARTH_OMEGA_RAD_S * dtS * RAD;
    pts.push({ latDeg: st.decDeg, lonDeg: wrapDeg180(st.raDeg - ghaDeg) });
  }
  const subLat = cur.decDeg;
  const subLon = wrapDeg180(cur.raDeg - gmstDeg);
  return {
    subSatellite: { latDeg: subLat, lonDeg: subLon, radiusKm: cur.radiusKm, horizonHalfAngleDeg: cur.horizonHalfAngleDeg },
    segments: splitAntimeridian(pts),
    footprintSegments: sampleFootprint(subLat, subLon, cur.horizonHalfAngleDeg, 128),
  };
}

/** Predicts upcoming overhead passes (altitude > 0°) over `durationHours` (default 24h) for an observer. */
export function predictKeplerPasses(
  elements: KeplerianElements,
  startUtcMs: number,
  durationHours: number,
  obsLatDeg: number,
  obsLonDeg: number,
  obsHeightM: number,
  gmstAtStartDeg: number,
  maxPasses = 20,
): KeplerPassSummary[] {
  const el = sanitizeKeplerianElements(elements);
  const baseState = propagateKepler(el, startUtcMs);
  const endMs = startUtcMs + Math.max(1, durationHours) * 3_600_000;
  const stepMs = Math.max(15_000, Math.min(60_000, (baseState.periodS / 96) * 1000));

  const evalTopo = (utcMs: number): KeplerianTopocentric => {
    const dtS = (utcMs - startUtcMs) / 1000;
    const gmstDeg = gmstAtStartDeg + EARTH_OMEGA_RAD_S * dtS * RAD;
    return computeKeplerTopocentric(propagateKepler(el, utcMs), obsLatDeg, obsLonDeg, obsHeightM, gmstDeg);
  };

  const bisectCrossing = (tLo: number, tHi: number, rising: boolean): number => {
    let a = tLo;
    let b = tHi;
    for (let i = 0; i < 20; i += 1) {
      const m = (a + b) / 2;
      const alt = evalTopo(m).altitudeDeg;
      if ((rising && alt < 0) || (!rising && alt >= 0)) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };

  const refineMax = (tLo: number, tHi: number): PassTrackPoint => {
    const phi = (Math.sqrt(5) - 1) / 2;
    let a = tLo;
    let b = tHi;
    let c = b - phi * (b - a);
    let d = a + phi * (b - a);
    let fc = evalTopo(c).altitudeDeg;
    let fd = evalTopo(d).altitudeDeg;
    for (let i = 0; i < 22; i += 1) {
      if (fc < fd) {
        a = c;
        c = d;
        fc = fd;
        d = a + phi * (b - a);
        fd = evalTopo(d).altitudeDeg;
      } else {
        b = d;
        d = c;
        fd = fc;
        c = b - phi * (b - a);
        fc = evalTopo(c).altitudeDeg;
      }
    }
    const utcMs = (a + b) / 2;
    const tp = evalTopo(utcMs);
    return { utcMs, altitudeDeg: tp.altitudeDeg, azimuthDeg: tp.azimuthDeg, slantRangeKm: tp.slantRangeKm };
  };

  const buildPass = (aosUtcMs: number, losUtcMs: number, clippedStart: boolean, clippedEnd: boolean): KeplerPassSummary => {
    const aos = evalTopo(aosUtcMs);
    const los = evalTopo(losUtcMs);
    const samples = Math.max(12, Math.min(48, Math.ceil((losUtcMs - aosUtcMs) / 30_000)));
    const track: PassTrackPoint[] = [];
    let bestT = aosUtcMs;
    let bestAlt = -90;
    for (let k = 0; k <= samples; k += 1) {
      const utcMs = aosUtcMs + ((losUtcMs - aosUtcMs) * k) / samples;
      const tp = evalTopo(utcMs);
      track.push({ utcMs, altitudeDeg: tp.altitudeDeg, azimuthDeg: tp.azimuthDeg, slantRangeKm: tp.slantRangeKm });
      if (tp.altitudeDeg > bestAlt) {
        bestAlt = tp.altitudeDeg;
        bestT = utcMs;
      }
    }
    const span = Math.max(1000, (losUtcMs - aosUtcMs) / samples);
    const maxPt = refineMax(Math.max(aosUtcMs, bestT - span), Math.min(losUtcMs, bestT + span));
    return {
      aosUtcMs,
      aosAzimuthDeg: aos.azimuthDeg,
      maxUtcMs: maxPt.utcMs,
      maxElevationDeg: maxPt.altitudeDeg,
      maxAzimuthDeg: maxPt.azimuthDeg,
      losUtcMs,
      losAzimuthDeg: los.azimuthDeg,
      durationS: Math.max(0, (losUtcMs - aosUtcMs) / 1000),
      clippedStart,
      clippedEnd,
      track,
    };
  };

  const passes: KeplerPassSummary[] = [];
  let prevT = startUtcMs;
  let prevAlt = evalTopo(prevT).altitudeDeg;
  let inPass = prevAlt > 0;
  let passStart = inPass ? startUtcMs : 0;
  let clippedStart = inPass;

  for (let t = startUtcMs + stepMs; t <= endMs + 1; t += stepMs) {
    const curT = Math.min(t, endMs);
    const curAlt = evalTopo(curT).altitudeDeg;
    if (!inPass && prevAlt <= 0 && curAlt > 0) {
      passStart = bisectCrossing(prevT, curT, true);
      clippedStart = false;
      inPass = true;
    } else if (inPass && prevAlt > 0 && curAlt <= 0) {
      const passEnd = bisectCrossing(prevT, curT, false);
      passes.push(buildPass(passStart, passEnd, clippedStart, false));
      inPass = false;
      clippedStart = false;
      if (passes.length >= maxPasses) break;
    }
    prevT = curT;
    prevAlt = curAlt;
    if (curT >= endMs) break;
  }

  if (inPass && passes.length < maxPasses) {
    passes.push(buildPass(passStart, endMs, clippedStart, true));
  }
  return passes;
}
