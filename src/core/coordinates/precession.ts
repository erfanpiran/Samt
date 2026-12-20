/**
 * Session 19 — Educational long-epoch precession cone around the J2000 North Ecliptic Pole (Stage P24, pure core).
 *
 * Uses constant obliquity ε = 23.439291° and period T = 25,772 yr (retrograde rotation of NCP around NEP).
 * Explicitly educational — for precision astrometric reductions across ±100 yr, use the adapter's IAU 2006/2000B frame.
 */

import type { Vec3 } from '../geometry/vector';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const PRECESSION_PERIOD_YEARS = 25772;
export const OBLIQUITY_J2000_DEG = 23.439291;
export const PRECESSION_MIN_EPOCH = -13000;
export const PRECESSION_MAX_EPOCH = 15000;

export interface PoleStarEntry {
  readonly name: string;
  readonly approxYear: number;
  readonly raDeg: number;
  readonly decDeg: number;
}

export const POLE_STARS: readonly PoleStarEntry[] = [
  { name: 'Thuban', approxYear: -2800, raDeg: 211.097, decDeg: 64.376 },
  { name: 'Kochab', approxYear: -1000, raDeg: 222.676, decDeg: 74.156 },
  { name: 'Polaris', approxYear: 2100, raDeg: 37.955, decDeg: 89.264 },
  { name: 'Errai', approxYear: 4000, raDeg: 354.837, decDeg: 77.632 },
  { name: 'Alderamin', approxYear: 7500, raDeg: 319.645, decDeg: 62.586 },
  { name: 'Deneb', approxYear: 9800, raDeg: 310.358, decDeg: 45.28 },
  { name: 'Vega', approxYear: 13700, raDeg: 279.235, decDeg: 38.784 },
];

export interface PrecessedPoleResult {
  readonly epochYear: number;
  readonly eqjVec: Vec3;
  readonly raDeg: number;
  readonly decDeg: number;
  readonly nearestPoleStar: string;
}

function raDecToUnit(raDeg: number, decDeg: number): Vec3 {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const cosD = Math.cos(dec);
  return [cosD * Math.cos(ra), cosD * Math.sin(ra), Math.sin(dec)];
}

/** North Ecliptic Pole in EQJ (RA = 270°, Dec = 90° − 23.439291°). */
export const NORTH_ECLIPTIC_POLE_EQJ: Vec3 = (() => {
  const eps = OBLIQUITY_J2000_DEG * DEG_TO_RAD;
  return [0, -Math.sin(eps), Math.cos(eps)];
})();

function rotateAroundAxis(v: Vec3, axis: Vec3, thetaRad: number): Vec3 {
  const cosT = Math.cos(thetaRad);
  const sinT = Math.sin(thetaRad);
  const dot = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
  const cx = axis[1] * v[2] - axis[2] * v[1];
  const cy = axis[2] * v[0] - axis[0] * v[2];
  const cz = axis[0] * v[1] - axis[1] * v[0];
  const x = v[0] * cosT + cx * sinT + axis[0] * dot * (1 - cosT);
  const y = v[1] * cosT + cy * sinT + axis[1] * dot * (1 - cosT);
  const z = v[2] * cosT + cz * sinT + axis[2] * dot * (1 - cosT);
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function nearestStar(eqjVec: Vec3): string {
  let best = POLE_STARS[0]!;
  let bestDot = -2;
  for (const star of POLE_STARS) {
    const sv = raDecToUnit(star.raDeg, star.decDeg);
    const dot = sv[0] * eqjVec[0] + sv[1] * eqjVec[1] + sv[2] * eqjVec[2];
    if (dot > bestDot) {
      bestDot = dot;
      best = star;
    }
  }
  return best.name;
}

/** Rotates J2000 NCP (0,0,1) around the North Ecliptic Pole for `epochYear ∈ [-13000, +15000]`. */
export function precessedNorthPoleEqj(epochYear: number): PrecessedPoleResult {
  const year = Math.max(PRECESSION_MIN_EPOCH, Math.min(PRECESSION_MAX_EPOCH, Number.isFinite(epochYear) ? epochYear : 2000));
  const theta = (-2 * Math.PI * (year - 2000)) / PRECESSION_PERIOD_YEARS;
  const eqjVec = rotateAroundAxis([0, 0, 1], NORTH_ECLIPTIC_POLE_EQJ, theta);
  const raRaw = Math.atan2(eqjVec[1], eqjVec[0]) * RAD_TO_DEG;
  const raDeg = ((raRaw % 360) + 360) % 360;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, eqjVec[2]))) * RAD_TO_DEG;
  return {
    epochYear: year,
    eqjVec,
    raDeg,
    decDeg,
    nearestPoleStar: nearestStar(eqjVec),
  };
}

/** Samples unit EQJ vectors along the 23.439291° precession cone traced by the NCP around the NEP. */
export function samplePrecessionConeEqj(segments = 128): Vec3[] {
  const count = Math.max(24, Math.floor(segments));
  const out: Vec3[] = [];
  for (let i = 0; i <= count; i += 1) {
    const theta = (-2 * Math.PI * i) / count;
    out.push(rotateAroundAxis([0, 0, 1], NORTH_ECLIPTIC_POLE_EQJ, theta));
  }
  return out;
}

/** Bidirectional conversion: retrograde precession angle (deg since J2000) ↔ epoch year. */
export function precessionAngleDegFromEpoch(epochYear: number): number {
  const year = Math.max(PRECESSION_MIN_EPOCH, Math.min(PRECESSION_MAX_EPOCH, Number.isFinite(epochYear) ? epochYear : 2000));
  return ((year - 2000) / PRECESSION_PERIOD_YEARS) * 360;
}

export function epochFromPrecessionAngleDeg(angleDeg: number): number {
  const safe = Number.isFinite(angleDeg) ? angleDeg : 0;
  const year = 2000 + (safe / 360) * PRECESSION_PERIOD_YEARS;
  return Math.max(PRECESSION_MIN_EPOCH, Math.min(PRECESSION_MAX_EPOCH, Math.round(year)));
}

export interface PrecessionFrameResult extends PrecessedPoleResult {
  readonly angleDeg: number;
  readonly vernalEquinoxEqj: Vec3;
  readonly equatorCircleEqj: Vec3[];
  readonly meridianArcEqj: Vec3[];
}

/**
 * Full coupled geometric frame for an educational precession epoch (Stage P27):
 * rotates NCP (`P`), Vernal Equinox (`γ`), Celestial Equator great circle, and optional `PZ` meridian arc
 * rigidly around the North Ecliptic Pole by `theta = -2π * (year - 2000) / 25772`.
 */
export function precessionEpochToEqjFrame(epochYear: number, zenithEqj?: Vec3, segments = 128): PrecessionFrameResult {
  const pole = precessedNorthPoleEqj(epochYear);
  const theta = (-2 * Math.PI * (pole.epochYear - 2000)) / PRECESSION_PERIOD_YEARS;
  const vernalEquinoxEqj = rotateAroundAxis([1, 0, 0], NORTH_ECLIPTIC_POLE_EQJ, theta);
  const qVec = rotateAroundAxis([0, 1, 0], NORTH_ECLIPTIC_POLE_EQJ, theta);
  const count = Math.max(24, Math.floor(segments));
  const equatorCircleEqj: Vec3[] = [];
  for (let i = 0; i <= count; i += 1) {
    const phi = (2 * Math.PI * i) / count;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    equatorCircleEqj.push([
      c * vernalEquinoxEqj[0] + s * qVec[0],
      c * vernalEquinoxEqj[1] + s * qVec[1],
      c * vernalEquinoxEqj[2] + s * qVec[2],
    ]);
  }
  const meridianArcEqj: Vec3[] = [];
  if (zenithEqj) {
    const zLen = Math.hypot(zenithEqj[0], zenithEqj[1], zenithEqj[2]) || 1;
    const z: Vec3 = [zenithEqj[0] / zLen, zenithEqj[1] / zLen, zenithEqj[2] / zLen];
    const p = pole.eqjVec;
    const dot = Math.max(-1, Math.min(1, p[0] * z[0] + p[1] * z[1] + p[2] * z[2]));
    const omega = Math.acos(dot);
    if (omega > 1e-4 && Math.PI - omega > 1e-4) {
      const sinO = Math.sin(omega);
      for (let i = 0; i <= 48; i += 1) {
        const t = i / 48;
        const a = Math.sin((1 - t) * omega) / sinO;
        const b = Math.sin(t * omega) / sinO;
        meridianArcEqj.push([a * p[0] + b * z[0], a * p[1] + b * z[1], a * p[2] + b * z[2]]);
      }
    }
  }
  return {
    ...pole,
    angleDeg: precessionAngleDegFromEpoch(pole.epochYear),
    vernalEquinoxEqj,
    equatorCircleEqj,
    meridianArcEqj,
  };
}
