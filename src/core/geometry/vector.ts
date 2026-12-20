import { fail, ok, type GeometryResult } from './result';
import { UNIT_NORM_TOLERANCE } from './tolerances';

/** Plain 3-vector (components are dimensionless unless a function says otherwise). Shared by core/coordinates. */
export type Vec3 = readonly [number, number, number];

declare const unitBrand: unique symbol;
/**
 * A direction on the unit sphere: |v| = 1 within UNIT_NORM_TOLERANCE. Obtain it only through `unitVector()` (input boundary)
 * or from geometry functions; the brand prevents passing unchecked arrays where a direction is required.
 */
export type UnitVec3 = Vec3 & { readonly [unitBrand]: true };

/** Angle in radians (all geometry is radians internally; degrees exist only at UI/file boundaries). */
export type Radians = number;
/** Solid angle in steradians (area on the unit sphere). */
export type Steradians = number;

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const negate = (a: Vec3): Vec3 => [0 - a[0], 0 - a[1], 0 - a[2]];

export function isFiniteVec3(value: unknown): value is Vec3 {
  return Array.isArray(value) && value.length === 3 && value.every((component) => typeof component === 'number' && Number.isFinite(component));
}

/**
 * Input boundary: validates and normalizes any finite, non-zero vector. Scaling by the largest component first avoids
 * overflow/underflow for extreme magnitudes.
 */
export function unitVector(value: unknown): GeometryResult<UnitVec3> {
  if (!isFiniteVec3(value)) return fail('non-finite', 'expected three finite numbers');
  const largest = Math.max(Math.abs(value[0]), Math.abs(value[1]), Math.abs(value[2]));
  if (largest === 0) return fail('zero-vector', 'the zero vector has no direction');
  const scaled: Vec3 = [value[0] / largest, value[1] / largest, value[2] / largest];
  const length = norm(scaled);
  const unit: Vec3 = [scaled[0] / length, scaled[1] / length, scaled[2] / length];
  if (!isFiniteVec3(unit) || Math.abs(norm(unit) - 1) > UNIT_NORM_TOLERANCE) {
    return fail('non-finite', 'normalization failed', { length });
  }
  return ok(unit as UnitVec3);
}

/**
 * Internal: normalizes a vector that is known to be non-zero (e.g. a cross product already checked against a threshold).
 * Not for raw user input — use `unitVector()` there.
 */
export function normalizeKnownNonZero(value: Vec3): UnitVec3 {
  const length = norm(value);
  return [value[0] / length, value[1] / length, value[2] / length] as unknown as UnitVec3;
}

/** Test/assertion helper: is `v` a unit vector within UNIT_NORM_TOLERANCE? */
export function isUnit(v: Vec3, tolerance = UNIT_NORM_TOLERANCE): boolean {
  return isFiniteVec3(v) && Math.abs(norm(v) - 1) <= tolerance;
}

export const degToRad = (degrees: number): Radians => (degrees * Math.PI) / 180;
export const radToDeg = (radians: Radians): number => (radians * 180) / Math.PI;
