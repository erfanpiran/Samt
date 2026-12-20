/**
 * Pure geometry and plate carrée projection helpers for Stage P18 Olympiad overlays.
 * Zero DOM, Three.js, Zustand, or astronomy-provider imports.
 */
import { applyMatrix, transpose, vectorToAngles, type FrameContext, type Matrix3 } from './frames';
import { diurnalArc, type DiurnalResult } from './diurnal';
import { horizonDip, parallacticAngleDeg, type HorizonDipResult } from './observational';
import { dot, normalizeKnownNonZero, type UnitVec3, type Vec3 } from '../geometry/vector';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export type PzxElement = 'pz' | 'px' | 'zx' | 'H' | 'A' | 'q' | 'P' | 'Z' | 'X';

export interface PzxTriangleModel {
  readonly pEqj: UnitVec3;
  readonly zEqj: UnitVec3;
  readonly xEqj: UnitVec3;
  readonly pzArc: readonly Vec3[];
  readonly pxArc: readonly Vec3[];
  readonly zxArc: readonly Vec3[];
  readonly phiDeg: number;
  readonly decDeg: number;
  readonly hourAngleDeg: number;
  readonly azimuthDeg: number | undefined;
  readonly altitudeDeg: number;
  readonly parallacticDeg: number | null;
  readonly diurnal: DiurnalResult;
  readonly dip: HorizonDipResult;
}

/** Small circle of constant latitude `latDeg` in a frame's local basis (x, y, z). */
export function frameLatitudeCircle(latDeg: number, segments = 128): Vec3[] {
  const lat = latDeg * DEG;
  const c = Math.cos(lat);
  const s = Math.sin(lat);
  const points: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const phi = (i / segments) * 2 * Math.PI;
    points.push([c * Math.cos(phi), c * Math.sin(phi), s]);
  }
  return points;
}

/** Samples the minor great-circle arc between two unit vectors; returns `[]` if coincident or antipodal. */
export function sampleMinorGreatArc(a: UnitVec3, b: UnitVec3, segments = 48): Vec3[] {
  const cosTheta = Math.max(-1, Math.min(1, dot(a, b)));
  const theta = Math.acos(cosTheta);
  if (theta < 1e-6 || Math.PI - theta < 1e-6) return [];
  const sinTheta = Math.sin(theta);
  const points: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const wa = Math.sin((1 - t) * theta) / sinTheta;
    const wb = Math.sin(t * theta) / sinTheta;
    points.push(normalizeKnownNonZero([
      wa * a[0] + wb * b[0],
      wa * a[1] + wb * b[1],
      wa * a[2] + wb * b[2],
    ]));
  }
  return points;
}

/** Wraps degrees to (−180, +180]. */
function wrap180(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d <= -180) d += 360;
  return d === 0 ? 0 : d;
}

/**
 * Builds the live P–Z–X astronomical triangle in EQJ using the observer's current frames,
 * true-equator-of-date matrix (`eqjToEqd`), and target body EQJ direction.
 * Hour angle H is computed directly from the observer's local apparent sidereal time
 * and the body's of-date right ascension (West-positive: H = LAST − α_of_date).
 */
export function buildPzxTriangleModel(
  frames: FrameContext & { readonly sidereal: { readonly lastHours: number } },
  eqjToEqd: Matrix3,
  bodyEqj: UnitVec3,
  latitudeDeg: number,
  heightM: number,
  thresholdDeg = 0,
): PzxTriangleModel {
  const eqdToEqj = transpose(eqjToEqd);
  const enuToEqj = transpose(frames.eqjToHorizontal);
  const pEqj = normalizeKnownNonZero(applyMatrix(eqdToEqj, [0, 0, 1]));
  const zEqj = normalizeKnownNonZero(applyMatrix(enuToEqj, [0, 0, 1]));
  const xEqj = bodyEqj;

  const bodyEqd = normalizeKnownNonZero(applyMatrix(eqjToEqd, xEqj));
  const eqdAngles = vectorToAngles('equatorial', bodyEqd);
  const decDeg = eqdAngles.latDeg;
  const raDeg = eqdAngles.lonDeg ?? 0;
  const hourAngleDeg = eqdAngles.lonDeg === undefined ? 0 : wrap180(frames.sidereal.lastHours * 15 - raDeg);

  const bodyEnu = normalizeKnownNonZero(applyMatrix(frames.eqjToHorizontal, xEqj));
  const horAngles = vectorToAngles('horizontal', bodyEnu);

  return {
    pEqj,
    zEqj,
    xEqj,
    pzArc: sampleMinorGreatArc(pEqj, zEqj, 48),
    pxArc: sampleMinorGreatArc(pEqj, xEqj, 48),
    zxArc: sampleMinorGreatArc(zEqj, xEqj, 48),
    phiDeg: latitudeDeg,
    decDeg,
    hourAngleDeg,
    azimuthDeg: horAngles.lonDeg,
    altitudeDeg: horAngles.latDeg,
    parallacticDeg: parallacticAngleDeg(latitudeDeg, decDeg, hourAngleDeg),
    diurnal: diurnalArc(latitudeDeg, decDeg, thresholdDeg),
    dip: horizonDip(Math.max(0, heightM)),
  };
}

export interface TerminatorPolygon {
  /** Closed SVG polygon path(s) in plate carrée coordinates (x = lon ∈ [−180, 180], y = −lat ∈ [−90, 90]). */
  readonly fillPaths: readonly string[];
  /** Polyline curve(s) marking the exact altitude = thresholdDeg boundary. */
  readonly linePaths: readonly string[];
}

/**
 * Exact solar terminator (or twilight depression contour h₀ < 0°) on a plate carrée map
 * for geocentric sub-solar point `(subLatDeg, subLonDeg)`.
 * Solves `sin φ sin δ + cos φ cos δ cos Δλ = sin h₀` using `R cos(φ − α) = sin h₀` for every longitude.
 */
export function solarTerminatorPaths(
  subLatDeg: number,
  subLonDeg: number,
  thresholdDeg = 0,
  stepDeg = 2,
): TerminatorPolygon {
  const delta = subLatDeg * DEG;
  const sinD = Math.sin(delta);
  const cosD = Math.cos(delta);
  const sinH0 = Math.sin(thresholdDeg * DEG);

  // Near-equinox exact terminator (vertical meridians ±90° from sub-solar longitude).
  if (Math.abs(thresholdDeg) < 1e-6 && Math.abs(subLatDeg) < 1e-4) {
    const fills: string[] = [];
    const lines: string[] = [];
    let inNight = false;
    let startLon = -180;
    for (let lon = -180; lon <= 180; lon += stepDeg) {
      const dark = Math.cos((lon - subLonDeg) * DEG) < 0;
      if (dark && !inNight) {
        inNight = true;
        startLon = lon;
        lines.push(`M${lon} -90 L${lon} 90`);
      } else if (!dark && inNight) {
        inNight = false;
        fills.push(`M${startLon} -90 L${lon} -90 L${lon} 90 L${startLon} 90 Z`);
        lines.push(`M${lon} -90 L${lon} 90`);
      }
    }
    if (inNight) fills.push(`M${startLon} -90 L180 -90 L180 90 L${startLon} 90 Z`);
    return { fillPaths: fills, linePaths: lines };
  }

  // General boundary latitude(s) at each longitude λ from sin φ·sin δ + cos φ·cos δ·cos Δλ = sin h₀.
  // Pick the branch facing the dark side along each meridian.
  const darkNorth = sinD < sinH0; // North pole has sin h = sin δ < sin h₀
  const darkSouth = -sinD < sinH0; // South pole has sin h = -sin δ < sin h₀
  const upperPoints: { x: number; y: number }[] = [];
  const lineSegments: string[] = [];
  let currentLine: string[] = [];

  for (let lon = -180; lon <= 180; lon += stepDeg) {
    const a = sinD;
    const b = cosD * Math.cos((lon - subLonDeg) * DEG);
    const r = Math.hypot(a, b);
    const alpha = Math.atan2(b, a); // angle from +Z (North pole)

    // Candidate roots in φ ∈ [−π/2, π/2]: φ = (π/2 - alpha) ± acos(sinH0 / r)
    if (r < 1e-12 || Math.abs(sinH0) >= r) {
      // Whole meridian is strictly lit or strictly dark relative to thresholdDeg.
      if (currentLine.length > 1) lineSegments.push(currentLine.join(' '));
      currentLine = [];
      const poleDark = a < sinH0;
      upperPoints.push({ x: lon, y: poleDark ? (darkSouth ? -90 : 90) : (darkSouth ? 90 : -90) });
      continue;
    }

    const dPhi = Math.acos(Math.max(-1, Math.min(1, sinH0 / r)));
    const theta0 = Math.atan2(a, b);
    const candidates = [
      (theta0 + dPhi) * RAD,
      (theta0 - dPhi) * RAD,
    ].map((lat) => {
      // Reduce via sin/cos onto [-90, 90] only when valid solution of the original dot product.
      if (lat > 90) return 180 - lat;
      if (lat < -90) return -180 - lat;
      return lat;
    });
    const valid = candidates.filter((lat) => {
      const p = lat * DEG;
      const err = Math.abs(Math.sin(p) * a + Math.cos(p) * b - sinH0);
      return err < 1e-4;
    });
    const chosenLat = valid.length
      ? (darkNorth && !darkSouth ? Math.max(...valid) : Math.min(...valid))
      : Math.atan(-Math.cos((lon - subLonDeg) * DEG) / Math.tan(delta)) * RAD;
    void alpha;
    const y = -Math.max(-90, Math.min(90, chosenLat));
    upperPoints.push({ x: lon, y });
    currentLine.push(`${currentLine.length === 0 ? 'M' : 'L'}${lon} ${y.toFixed(3)}`);
  }
  if (currentLine.length > 1) lineSegments.push(currentLine.join(' '));

  // Build closed fill polygon(s) toward the dark pole(s).
  const fillPaths: string[] = [];
  if (upperPoints.length > 1 && (darkNorth || darkSouth)) {
    const edgeY = darkSouth && !darkNorth ? 90 : -90;
    const pts = upperPoints.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y.toFixed(3)}`).join(' ');
    fillPaths.push(`${pts} L180 ${edgeY} L-180 ${edgeY} Z`);
  }
  return { fillPaths, linePaths: lineSegments };
}

/**
 * Polar Triangle (Smart Ch. 1 §11) of spherical triangle ABC on the unit sphere:
 *   A' = normalized (B × C) oriented toward A (dot(A', A) > 0)
 *   B' = normalized (C × A) oriented toward B
 *   C' = normalized (A × B) oriented toward C
 * Returns null if ABC is degenerate (coplanar/collinear).
 */
export function buildPolarTriangle(
  a: Vec3,
  b: Vec3,
  c: Vec3,
): { aPrime: Vec3; bPrime: Vec3; cPrime: Vec3; arcBC: Vec3[]; arcCA: Vec3[]; arcAB: Vec3[]; srcArcBC: Vec3[]; srcArcCA: Vec3[]; srcArcAB: Vec3[] } | null {
  const cross = (u: Vec3, v: Vec3): Vec3 => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const dot = (u: Vec3, v: Vec3): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const orient = (raw: Vec3, ref: Vec3): Vec3 | null => {
    const len = Math.hypot(raw[0], raw[1], raw[2]);
    if (len < 1e-8) return null;
    const u: Vec3 = [raw[0] / len, raw[1] / len, raw[2] / len];
    const s = dot(u, ref) < 0 ? -1 : 1;
    return [u[0] * s, u[1] * s, u[2] * s];
  };
  const aPrime = orient(cross(b, c), a);
  const bPrime = orient(cross(c, a), b);
  const cPrime = orient(cross(a, b), c);
  if (!aPrime || !bPrime || !cPrime) return null;
  const arc = (p: Vec3, q: Vec3): Vec3[] => {
    const pts: Vec3[] = [];
    const omega = Math.acos(Math.max(-1, Math.min(1, dot(p, q))));
    const sinO = Math.sin(omega);
    const n = 48;
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      if (sinO < 1e-6) pts.push(p);
      else {
        const w1 = Math.sin((1 - t) * omega) / sinO;
        const w2 = Math.sin(t * omega) / sinO;
        pts.push([p[0] * w1 + q[0] * w2, p[1] * w1 + q[1] * w2, p[2] * w1 + q[2] * w2]);
      }
    }
    return pts;
  };
  return {
    aPrime,
    bPrime,
    cPrime,
    arcBC: arc(bPrime, cPrime),
    arcCA: arc(cPrime, aPrime),
    arcAB: arc(aPrime, bPrime),
    srcArcBC: arc(b, c),
    srcArcCA: arc(c, a),
    srcArcAB: arc(a, b),
  };
}

/**
 * Exact region polygon(s) where solar altitude `h <= thresholdDeg`, using clean meridian-band
 * sampling so equinoxes, polar day, polar night, and twilight bands (−6°/−18°) never flip or self-intersect.
 */
export function solarDarkBandRects(
  subLatDeg: number,
  subLonDeg: number,
  thresholdDeg = 0,
  stepDeg = 4,
): readonly string[] {
  const delta = subLatDeg * DEG;
  const sinD = Math.sin(delta);
  const cosD = Math.cos(delta);
  const sinH0 = Math.sin(thresholdDeg * DEG);
  const paths: string[] = [];
  const latStep = 3;

  for (let lon = -180; lon < 180; lon += stepDeg) {
    const cosDLon = Math.cos(((lon + stepDeg / 2) - subLonDeg) * DEG);
    let bandStart: number | null = null;
    for (let lat = -90; lat < 90; lat += latStep) {
      const phi = (lat + latStep / 2) * DEG;
      const sinH = Math.sin(phi) * sinD + Math.cos(phi) * cosD * cosDLon;
      const dark = sinH <= sinH0;
      if (dark && bandStart === null) {
        bandStart = lat;
      } else if (!dark && bandStart !== null) {
        paths.push(`M${lon} ${-lat}h${stepDeg}v${lat - bandStart}h${-stepDeg}Z`);
        bandStart = null;
      }
    }
    if (bandStart !== null) {
      paths.push(`M${lon} -90h${stepDeg}v${90 - bandStart}h${-stepDeg}Z`);
    }
  }
  return paths;
}

/**
 * Converts a dragged Zenith unit vector (in EQJ) into observer geodetic latitude and longitude
 * given Greenwich Apparent Sidereal Time (hours) and the active celestial pole unit vector (EQJ).
 * Clamps latitude to [-89.5°, +89.5°] to avoid zenith/pole azimuth singularity.
 */
export function observerFromZenithEqj(
  zenithEqj: Vec3,
  gastHours: number,
  poleEqj: Vec3 = [0, 0, 1],
): { readonly latitudeDeg: number; readonly longitudeDeg: number } {
  const zLen = Math.hypot(zenithEqj[0], zenithEqj[1], zenithEqj[2]) || 1;
  const zx = zenithEqj[0] / zLen;
  const zy = zenithEqj[1] / zLen;
  const zz = zenithEqj[2] / zLen;
  const pLen = Math.hypot(poleEqj[0], poleEqj[1], poleEqj[2]) || 1;
  const px = poleEqj[0] / pLen;
  const py = poleEqj[1] / pLen;
  const pz = poleEqj[2] / pLen;
  const sinLat = Math.max(-1, Math.min(1, zx * px + zy * py + zz * pz));
  const rawLat = Math.asin(sinLat) * RAD;
  const latitudeDeg = Math.max(-89.5, Math.min(89.5, rawLat));
  const raDeg = ((Math.atan2(zy, zx) * RAD) % 360 + 360) % 360;
  const gastDeg = ((gastHours * 15) % 360 + 360) % 360;
  let lonDeg = ((raDeg - gastDeg) % 360 + 540) % 360 - 180;
  if (lonDeg === -180) lonDeg = 180;
  return {
    latitudeDeg: Math.round(latitudeDeg * 10000) / 10000,
    longitudeDeg: Math.round(lonDeg * 10000) / 10000,
  };
}
