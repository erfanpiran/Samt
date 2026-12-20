import { fail, ok, type GeometryResult } from './result';
import { add, cross, dot, norm, scale, sub, unitVector, type Radians, type UnitVec3, type Vec3 } from './vector';

/**
 * p × q evaluated without cancellation: p × q = p × (q − p) = p × (q + p) for unit p. When p and q are close, q − p is
 * computed exactly (Sterbenz) and is small, so the result keeps full relative accuracy; near antipodes q + p plays that role.
 */
export function stableCross(p: UnitVec3, q: UnitVec3): Vec3 {
  return dot(p, q) >= 0 ? cross(p, sub(q, p)) : cross(p, add(q, p));
}

/**
 * Angular separation θ ∈ [0, π] = atan2(|p × q|, p · q) with the cancellation-free cross product above.
 * Accurate to a few ε absolutely everywhere, and relatively even for tiny θ or tiny π − θ.
 */
export function angularSeparation(p: UnitVec3, q: UnitVec3): Radians {
  // Evaluate in a canonical argument order so the result is bit-for-bit symmetric: θ(p, q) === θ(q, p).
  const [a, b] = lexicographicallyFirst(p, q) ? [p, q] : [q, p];
  return Math.atan2(norm(stableCross(a, b)), dot(a, b));
}

function lexicographicallyFirst(p: Vec3, q: Vec3): boolean {
  if (p[0] !== q[0]) return p[0] < q[0];
  if (p[1] !== q[1]) return p[1] < q[1];
  return p[2] <= q[2];
}

/** Boundary version: validates and normalizes raw vectors first. */
export function angularSeparationOf(p: unknown, q: unknown): GeometryResult<Radians> {
  const a = unitVector(p);
  if (!a.ok) return a;
  const b = unitVector(q);
  if (!b.ok) return b;
  return ok(angularSeparation(a.value, b.value));
}

/** Validates a physical sphere radius (finite, > 0). */
export function validateRadius(radius: number): GeometryResult<number> {
  return Number.isFinite(radius) && radius > 0 ? ok(radius) : fail('invalid-radius', 'radius must be finite and > 0', { radius });
}

/** Length along the sphere surface (great-circle distance) R·θ. This — not the chord — is the geodesic length. */
export function surfaceLength(theta: Radians, radius: number): GeometryResult<number> {
  const r = validateRadius(radius);
  if (!r.ok) return r;
  if (!Number.isFinite(theta) || theta < 0) return fail('invalid-angle', 'arc angle must be finite and ≥ 0', { theta });
  return ok(theta * radius);
}

/**
 * Euclidean chord length 2R·sin(θ/2) through the sphere's interior. Provided only for comparison/labeling:
 * it is NOT the surface distance and must never be used as one.
 */
export function chordLength(theta: Radians, radius = 1): GeometryResult<number> {
  const r = validateRadius(radius);
  if (!r.ok) return r;
  if (!Number.isFinite(theta) || theta < 0 || theta > Math.PI) return fail('invalid-angle', 'θ must be in [0, π]', { theta });
  return ok(2 * radius * Math.sin(theta / 2));
}

/**
 * Unnormalized tangent at `from` pointing along the great circle toward `to`: to − (from·to)·from, evaluated as
 * d − (from·d)·from with d = to ∓ from to avoid cancellation (exact for both near-coincident and near-antipodal points).
 * Its length is sin θ.
 */
export function tangentToward(from: UnitVec3, to: UnitVec3): Vec3 {
  const d = dot(from, to) >= 0 ? sub(to, from) : add(to, from);
  return sub(d, scale(from, dot(from, d)));
}
