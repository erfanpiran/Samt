import { expect } from 'vitest';
import { unitVector, type GeometryResult, type UnitVec3, type Vec3 } from '../../../src/core/geometry';

export const EPS = Number.EPSILON;

/** Deterministic PRNG (mulberry32) so property tests are reproducible without extra dependencies. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function unwrap<T>(result: GeometryResult<T>): T {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}: ${result.error.message}`);
  return result.value;
}

export function errorCode<T>(result: GeometryResult<T>): string {
  return result.ok ? 'ok' : result.error.code;
}

export function u(v: Vec3): UnitVec3 {
  return unwrap(unitVector(v));
}

/** Uniformly distributed random unit vector (normal deviates via Box–Muller). */
export function randomUnit(next: () => number): UnitVec3 {
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return u([gauss(), gauss(), gauss()]);
}

export type Matrix3 = readonly [Vec3, Vec3, Vec3];

/** Random proper rotation from a random unit quaternion. */
export function randomRotation(next: () => number): Matrix3 {
  const gauss = (): number => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  let [w, x, y, z] = [gauss(), gauss(), gauss(), gauss()];
  const n = Math.hypot(w, x, y, z);
  [w, x, y, z] = [w / n, x / n, y / n, z / n];
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ];
}

export function rotate(m: Matrix3, v: Vec3): UnitVec3 {
  return u([
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ]);
}

/** Rotation of `v` about unit `axis` by angle (Rodrigues), returned as a unit vector. */
export function rotateAbout(axis: Vec3, angle: number, v: Vec3): UnitVec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2];
  const k: Vec3 = [axis[1] * v[2] - axis[2] * v[1], axis[2] * v[0] - axis[0] * v[2], axis[0] * v[1] - axis[1] * v[0]];
  return u([v[0] * c + k[0] * s + axis[0] * d * (1 - c), v[1] * c + k[1] * s + axis[1] * d * (1 - c), v[2] * c + k[2] * s + axis[2] * d * (1 - c)]);
}

export function expectFiniteDeep(value: unknown): void {
  const walk = (v: unknown): void => {
    if (typeof v === 'number') expect(Number.isNaN(v)).toBe(false);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
}
