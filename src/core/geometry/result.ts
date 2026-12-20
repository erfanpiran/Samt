/**
 * Explicit, discriminated results for the geometry core. Invalid input never produces NaN or a silently "repaired"
 * value: functions that can fail return `{ ok: false, error }` with a stable machine-readable code.
 */

export type GeometryErrorCode =
  /** A vector or scalar contains NaN or ±Infinity, or has the wrong shape. */
  | 'non-finite'
  /** A direction was requested from the zero vector. */
  | 'zero-vector'
  /** A physical radius is not finite and > 0. */
  | 'invalid-radius'
  /** An angle is outside its documented range (e.g. small-circle radius outside [0, π]). */
  | 'invalid-angle'
  /** A non-angle numeric parameter is invalid (e.g. segment count). */
  | 'invalid-parameter'
  /** Two points are closer than COINCIDENT_ANGLE: no arc or plane is defined. */
  | 'coincident-points'
  /** Two points are within ANTIPODAL_ANGLE of antipodal: infinitely many great circles; a guide is required. */
  | 'antipodal-points'
  /** A guide point/normal cannot define a plane (e.g. guide point coincident with or antipodal to the start). */
  | 'guide-invalid'
  /** The plane chosen by the guide does not contain both endpoints within GUIDE_PLANE_TOLERANCE. */
  | 'guide-inconsistent'
  /** Two triangle vertices coincide (within COINCIDENT_ANGLE). */
  | 'repeated-vertex'
  /** Three triangle vertices lie on one great circle (scale-free test, COLLINEAR_SINE). */
  | 'collinear-vertices'
  /** A triangle side is (near-)antipodal: the side's minor arc is undefined. */
  | 'antipodal-side'
  /** A small circle degenerates to a point (ρ ≈ 0 or ρ ≈ π) where a curve is required. */
  | 'degenerate-circle';

export interface GeometryError {
  readonly code: GeometryErrorCode;
  /** English, developer-facing explanation. UI code maps `code` to localized text. */
  readonly message: string;
  /** Numeric context (angles in radians, residuals, ...). */
  readonly details?: Readonly<Record<string, number>>;
}

export type GeometryResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: GeometryError };

export function ok<T>(value: T): GeometryResult<T> {
  return { ok: true, value };
}

export function fail<T = never>(code: GeometryErrorCode, message: string, details?: Readonly<Record<string, number>>): GeometryResult<T> {
  return details ? { ok: false, error: { code, message, details } } : { ok: false, error: { code, message } };
}

/** Numerical conditioning of a constructed object (see SCIENCE_CONVENTIONS §11). */
export interface Conditioning {
  /** 'ill' means: valid, but small input changes move the result a lot (e.g. near-antipodal endpoints). */
  readonly level: 'well' | 'ill';
  /** Estimated bound (radians) on the direction error of the derived plane normal from floating-point rounding alone. */
  readonly normalErrorBound: number;
}
