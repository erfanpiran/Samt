import { angularSeparation } from '../geometry/separation';
import { sphericalTriangle } from '../geometry/triangle';
import { normalizeKnownNonZero, type UnitVec3 } from '../geometry/vector';

/** Of-date directions, north pole P. The unsigned P angle is acos(cos H), in [0,pi],
 * not a signed hour angle. Formula is valid in either hemisphere. */
export function astronomicalTriangle(latitudeDeg: number, declinationDeg: number, hourAngleDeg: number) {
  const rad = Math.PI / 180, phi = latitudeDeg * rad, delta = declinationDeg * rad, h = hourAngleDeg * rad;
  const p = normalizeKnownNonZero([0, 0, 1]);
  const z = normalizeKnownNonZero([Math.cos(phi), 0, Math.sin(phi)]);
  const s = normalizeKnownNonZero([Math.cos(delta) * Math.cos(h), -Math.cos(delta) * Math.sin(h), Math.sin(delta)]);
  const altitudeRad = Math.asin(Math.max(-1, Math.min(1, Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(h))));
  return { p, z, s, altitudeRad, coLatitudeRad: Math.PI / 2 - phi, zenithDistanceRad: Math.PI / 2 - altitudeRad, polarDistanceRad: Math.PI / 2 - delta, unsignedHourAngleRad: Math.acos(Math.cos(h)), triangle: sphericalTriangle(p, z, s) };
}

/** Infinite, fixed-of-date stellar directions, flat unobstructed geometric horizon, no refraction.
 * Tangency is separate: an altitude of exactly zero is not a rise/set crossing. */
export function dailyVisibility(latitudeDeg: number, declinationDeg: number): { minAltitudeDeg: number; maxAltitudeDeg: number; kind: 'circumpolar' | 'never-rising' | 'crosses' | 'tangent' } {
  const r = Math.PI / 180, a = Math.sin(latitudeDeg * r) * Math.sin(declinationDeg * r), b = Math.abs(Math.cos(latitudeDeg * r) * Math.cos(declinationDeg * r));
  const min = Math.asin(Math.max(-1, Math.min(1, a - b))) / r, max = Math.asin(Math.max(-1, Math.min(1, a + b))) / r;
  return { minAltitudeDeg: min, maxAltitudeDeg: max, kind: min > 1e-10 ? 'circumpolar' : max < -1e-10 ? 'never-rising' : Math.abs(min) <= 1e-10 || Math.abs(max) <= 1e-10 ? 'tangent' : 'crosses' };
}

/** Live spherical lengths from actual evaluated directions, independent of the rendered meshes. */
export function triangleDistances(p: UnitVec3, z: UnitVec3, s: UnitVec3) {
  return { coLatitudeRad: angularSeparation(p, z), zenithDistanceRad: angularSeparation(z, s), polarDistanceRad: angularSeparation(p, s), triangle: sphericalTriangle(p, z, s) };
}
