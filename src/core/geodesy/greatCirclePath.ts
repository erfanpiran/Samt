/**
 * Session 20 — Spherical great-circle shortest path, vertex, and parallel comparison (Stage P24, pure core).
 *
 * Conventions: East-positive longitude [-180°, 180°], bearing 0° = True North clockwise N → E,
 * mean spherical Earth radius R_km = 6371 km (educational geodesic model; separate from WGS84 ellipsoidal datum).
 */

import type { Vec3 } from '../geometry/vector';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPS = 1e-9;

export interface GeoLatLon {
  readonly latDeg: number;
  readonly lonDeg: number;
}

export interface GreatCirclePathResult {
  readonly distRad: number;
  readonly greatCircleKm: number;
  readonly initialBearingDeg: number;
  readonly midpoint: GeoLatLon;
  readonly vertex: GeoLatLon;
  readonly vertexLatDeg: number;
  readonly vertexLonDeg: number;
  readonly vertexBetweenEndpoints: boolean;
  readonly parallelKm: number | null;
  readonly savedKm: number | null;
}

export const DEFAULT_ROUTE_FROM: GeoLatLon = { latDeg: 35.69, lonDeg: 51.39 }; // Tehran
export const DEFAULT_ROUTE_TO: GeoLatLon = { latDeg: 35.68, lonDeg: 139.69 }; // Tokyo

function wrapLon(lonDeg: number): number {
  let wrapped = ((((lonDeg + 180) % 360) + 360) % 360) - 180;
  if (wrapped === -180 && lonDeg > 0) wrapped = 180;
  return wrapped;
}

function latLonToVec(p: GeoLatLon): Vec3 {
  const lat = p.latDeg * DEG_TO_RAD;
  const lon = p.lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), cosLat * Math.sin(lon), Math.sin(lat)];
}

function vecToLatLon(v: Vec3): GeoLatLon {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  const z = Math.max(-1, Math.min(1, v[2] / len));
  return {
    latDeg: Math.asin(z) * RAD_TO_DEG,
    lonDeg: wrapLon(Math.atan2(v[1], v[0]) * RAD_TO_DEG),
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function angularDist(a: Vec3, b: Vec3): number {
  const c = cross(a, b);
  return Math.atan2(Math.hypot(c[0], c[1], c[2]), Math.max(-1, Math.min(1, dot(a, b))));
}

function slerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  const d = Math.max(-1, Math.min(1, dot(a, b)));
  const omega = Math.acos(d);
  if (omega < 1e-8) {
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    const z = a[2] + (b[2] - a[2]) * t;
    const len = Math.hypot(x, y, z) || 1;
    return [x / len, y / len, z / len];
  }
  if (Math.PI - omega < 1e-6) {
    // Antipodal fallback: pick deterministic orthogonal great circle via pole or x-axis.
    const ref: Vec3 = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const axis = cross(a, ref);
    const al = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    const u: Vec3 = [axis[0] / al, axis[1] / al, axis[2] / al];
    const angle = Math.PI * t;
    return [
      a[0] * Math.cos(angle) + u[0] * Math.sin(angle),
      a[1] * Math.cos(angle) + u[1] * Math.sin(angle),
      a[2] * Math.cos(angle) + u[2] * Math.sin(angle),
    ];
  }
  const sinO = Math.sin(omega);
  const w1 = Math.sin((1 - t) * omega) / sinO;
  const w2 = Math.sin(t * omega) / sinO;
  return [a[0] * w1 + b[0] * w2, a[1] * w1 + b[1] * w2, a[2] * w1 + b[2] * w2];
}

export function computeGreatCirclePath(from: GeoLatLon, to: GeoLatLon, radiusKm = 6371): GreatCirclePathResult {
  const lat1 = from.latDeg * DEG_TO_RAD;
  const lon1 = from.lonDeg * DEG_TO_RAD;
  const lat2 = to.latDeg * DEG_TO_RAD;
  const lon2 = to.lonDeg * DEG_TO_RAD;
  const dLat = lat2 - lat1;
  const dLon = lon2 - lon1;

  const sLat = Math.sin(dLat / 2);
  const sLon = Math.sin(dLon / 2);
  const hav = Math.min(1, Math.max(0, sLat * sLat + Math.cos(lat1) * Math.cos(lat2) * sLon * sLon));
  const distRad = 2 * Math.atan2(Math.sqrt(hav), Math.sqrt(Math.max(0, 1 - hav)));
  const greatCircleKm = distRad * radiusKm;

  const by = Math.sin(dLon) * Math.cos(lat2);
  const bx = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  const initialBearingDeg = ((Math.atan2(by, bx) * RAD_TO_DEG) + 360) % 360;

  const u1 = latLonToVec(from);
  const u2 = latLonToVec(to);
  const midVec = slerpVec(u1, u2, 0.5);
  const midpoint = vecToLatLon(midVec);

  const normalRaw = cross(u1, u2);
  const normalLen = Math.hypot(normalRaw[0], normalRaw[1], normalRaw[2]);
  let vertex: GeoLatLon;
  let vertexBetweenEndpoints = false;
  if (normalLen < EPS) {
    vertex = { latDeg: midpoint.latDeg, lonDeg: midpoint.lonDeg };
  } else {
    const n: Vec3 = [normalRaw[0] / normalLen, normalRaw[1] / normalLen, normalRaw[2] / normalLen];
    const zDotN = n[2];
    const vx = -zDotN * n[0];
    const vy = -zDotN * n[1];
    const vz = 1 - zDotN * n[2];
    const vl = Math.hypot(vx, vy, vz);
    if (vl < EPS) {
      // Equatorial great circle: constant latitude 0°.
      vertex = { latDeg: 0, lonDeg: midpoint.lonDeg };
      vertexBetweenEndpoints = true;
    } else {
      const sign = midpoint.latDeg >= 0 ? 1 : -1;
      const vCandidate: Vec3 = [(sign * vx) / vl, (sign * vy) / vl, (sign * vz) / vl];
      const vAlt: Vec3 = [-vCandidate[0], -vCandidate[1], -vCandidate[2]];
      const onArc = (v: Vec3): boolean => Math.abs(angularDist(u1, v) + angularDist(v, u2) - distRad) < 1e-6;
      const chosen = onArc(vCandidate) ? vCandidate : onArc(vAlt) ? vAlt : vCandidate;
      vertex = vecToLatLon(chosen);
      vertexBetweenEndpoints = onArc(chosen);
    }
  }

  // Allow near-equal-latitude routes (such as Tehran 35.69°N ↔ Tokyo 35.68°N) to show the parallel comparison explicitly.
  const sameLat = Math.abs(from.latDeg - to.latDeg) <= 0.05;
  const meanLatRad = ((from.latDeg + to.latDeg) / 2) * DEG_TO_RAD;
  const deltaLonDeg = Math.abs(((((to.lonDeg - from.lonDeg) + 540) % 360) + 360) % 360 - 180);
  const parallelKm = sameLat ? deltaLonDeg * DEG_TO_RAD * Math.cos(meanLatRad) * radiusKm : null;
  const savedKm = parallelKm === null ? null : Math.max(0, parallelKm - greatCircleKm);

  return {
    distRad,
    greatCircleKm,
    initialBearingDeg,
    midpoint,
    vertex,
    vertexLatDeg: vertex.latDeg,
    vertexLonDeg: vertex.lonDeg,
    vertexBetweenEndpoints,
    parallelKm,
    savedKm,
  };
}

/** Pure dense 3D unit-vector SLERP sampling along a great circle (returns lat/lon points). */
export function sampleGreatCirclePoints(from: GeoLatLon, to: GeoLatLon, segments = 200): GeoLatLon[] {
  const count = Math.max(16, Math.floor(segments));
  const u1 = latLonToVec(from);
  const u2 = latLonToVec(to);
  const samples: GeoLatLon[] = [];
  for (let i = 0; i <= count; i += 1) {
    samples.push(vecToLatLon(slerpVec(u1, u2, i / count)));
  }
  return samples;
}

/** Splits a great-circle polyline cleanly at the ±180° antimeridian for safe plate carrée rendering. */
export function sampleGreatCirclePath(from: GeoLatLon, to: GeoLatLon, segments = 200): GeoLatLon[][] {
  const samples = sampleGreatCirclePoints(from, to, segments);

  const parts: GeoLatLon[][] = [];
  let current: GeoLatLon[] = [samples[0]!];
  for (let i = 1; i < samples.length; i += 1) {
    const prev = samples[i - 1]!;
    const next = samples[i]!;
    const diff = next.lonDeg - prev.lonDeg;
    if (Math.abs(diff) > 180) {
      // Split cleanly at ±180° crossing.
      const eastToWest = diff < 0;
      const seamPrev = eastToWest ? 180 : -180;
      const seamNext = eastToWest ? -180 : 180;
      const d1 = Math.abs(seamPrev - prev.lonDeg);
      const d2 = Math.abs(next.lonDeg - seamNext);
      const frac = d1 + d2 > 0 ? d1 / (d1 + d2) : 0.5;
      const latCross = prev.latDeg + (next.latDeg - prev.latDeg) * frac;
      current.push({ latDeg: latCross, lonDeg: seamPrev });
      parts.push(current);
      current = [{ latDeg: latCross, lonDeg: seamNext }, next];
    } else {
      current.push(next);
    }
  }
  if (current.length > 0) parts.push(current);
  return parts;
}
