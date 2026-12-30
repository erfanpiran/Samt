/**
 * Closed 360° instantaneous lunar orbital great circle and closed diurnal small-circle helpers (pure core).
 * Ensures the Moon's path on the celestial sphere ALWAYS forms a complete, unbroken closed loop passing
 * accurately through the live Moon marker with zero seam gap.
 */
import type { Vec3 } from '../geometry/vector';

const TWO_PI = Math.PI * 2;

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Computes the Moon's exact closed 360° instantaneous orbital great circle in EQJ from
 * strictly geocentric Moon directions using a symmetric central difference (`rMinus` at `t - 1h`,
 * `rPlus` at `t + 1h`). Eliminates topocentric parallax wobble and forward-difference lag during
 * 1-day/sec year-window playback.
 * `points[0]` lies on the live geocentric Moon direction projected into the instantaneous orbital plane,
 * and `points[segments]` closes identically onto `points[0]` (`0°` seam gap).
 */
export function buildClosedMoonOrbitCircleFromCentral(
  rNow: Vec3,
  rMinus: Vec3,
  rPlus: Vec3,
  segments = 180,
): Vec3[] {
  const count = Math.max(36, Math.floor(segments));
  const uRaw = normalize(rNow);
  let nRaw = cross(normalize(rMinus), normalize(rPlus));
  let nLen = Math.hypot(nRaw[0], nRaw[1], nRaw[2]);
  if (nLen < 1e-6) {
    // Degenerate fallback: perpendicular to current direction.
    const ref: Vec3 = Math.abs(uRaw[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    nRaw = cross(uRaw, ref);
    nLen = Math.hypot(nRaw[0], nRaw[1], nRaw[2]) || 1;
  }
  const n: Vec3 = [nRaw[0] / nLen, nRaw[1] / nLen, nRaw[2] / nLen];
  // Project uRaw cleanly into the instantaneous orbital plane perpendicular to n.
  const uDotN = uRaw[0] * n[0] + uRaw[1] * n[1] + uRaw[2] * n[2];
  const u = normalize([uRaw[0] - uDotN * n[0], uRaw[1] - uDotN * n[1], uRaw[2] - uDotN * n[2]]);
  const w = normalize(cross(n, u));
  const pts: Vec3[] = [];
  for (let i = 0; i < count; i += 1) {
    const theta = (TWO_PI * i) / count;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    pts.push([c * u[0] + s * w[0], c * u[1] + s * w[1], c * u[2] + s * w[2]]);
  }
  // Exact closure: last point === first point (0° seam gap).
  pts.push([pts[0]![0], pts[0]![1], pts[0]![2]]);
  return pts;
}

/**
 * Computes the Moon's exact closed 360° instantaneous orbital great circle in EQJ from two
 * geocentric lunar directions separated by a short forward step (e.g., +6h).
 * `points[0]` equals `rNow`, and `points[segments]` explicitly closes back onto `points[0]`.
 */
export function buildClosedMoonOrbitCircle(rNow: Vec3, rLater: Vec3, segments = 180): Vec3[] {
  return buildClosedMoonOrbitCircleFromCentral(rNow, rNow, rLater, segments);
}

/**
 * Ensures any closed spherical path (such as a diurnal sky circle) cleanly loops back onto its start point.
 */
export function closeLoopPoints(points: readonly Vec3[]): Vec3[] {
  if (points.length < 3) return [...points];
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const gap = Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]);
  if (gap < 1e-9) return [...points];
  return [...points, [first[0], first[1], first[2]]];
}

/**
 * Computes the Moon's exact waxing/waning illuminated phase sign (+1 waxing, -1 waning)
 * from geocentric Sun and Moon unit directions using the ecliptic longitude difference proxy
 * (`dot(cross(sun, moon), northEclipticPole)`).
 */
export function moonWaxingSign(sunEqj: Vec3, moonEqj: Vec3): 1 | -1 {
  const eps = (23.439291 * Math.PI) / 180;
  const nep: Vec3 = [0, -Math.sin(eps), Math.cos(eps)];
  const c = cross(sunEqj, moonEqj);
  const d = c[0] * nep[0] + c[1] * nep[1] + c[2] * nep[2];
  return d >= 0 ? 1 : -1;
}
