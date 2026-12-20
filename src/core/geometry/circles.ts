import { fail, ok, type Conditioning, type GeometryResult } from './result';
import { angularSeparation, stableCross } from './separation';
import {
  ANTIPODAL_ANGLE,
  CIRCLE_POINT_ANGLE,
  COINCIDENT_ANGLE,
  EPSILON,
  GREAT_CIRCLE_OFFSET,
  ILL_CONDITIONED_ANGLE,
  ROUNDING_FACTOR,
} from './tolerances';
import { cross, dot, negate, norm, normalizeKnownNonZero, scale, sub, unitVector, type Radians, type UnitVec3, type Vec3 } from './vector';

/** A great circle: the sphere ∩ a plane through the centre, given by its unit normal. Its two poles are ±normal. */
export interface GreatCircle {
  readonly kind: 'great';
  readonly normal: UnitVec3;
}

/**
 * A circle on the unit sphere given by an angular pole n and angular radius ρ: { x : n·x = cos ρ }.
 * - ρ ∈ [0, π]. ρ = 0 → the single point n; ρ = π/2 → a great circle; ρ = π → the single point −n.
 * - (n, ρ) and (−n, π − ρ) describe the same circle; `canonicalSmallCircle` returns the form with ρ ≤ π/2.
 * - The ANGULAR pole n is on the sphere. The EUCLIDEAN centre of the circle's plane is cos ρ · n (inside the sphere),
 *   and the circle's Euclidean radius in space is sin ρ. Do not confuse the two centres.
 * - Only great circles are geodesics.
 */
export interface SmallCircle {
  readonly kind: 'small';
  readonly pole: UnitVec3;
  readonly angularRadius: Radians;
  /** cos ρ: signed distance of the circle's plane from the sphere centre along `pole`. */
  readonly planeOffset: number;
  /** cos ρ · pole — the Euclidean centre of the circle (not on the sphere unless ρ = 0 or π). */
  readonly euclideanCenter: Vec3;
  /** sin ρ — the circle's radius measured in space (unit sphere). */
  readonly euclideanRadius: number;
  readonly classification: 'point' | 'small' | 'great';
}

export type Circle = GreatCircle | SmallCircle;

function conditioningFromSine(sine: number): Conditioning {
  const bound = (ROUNDING_FACTOR * EPSILON) / Math.max(sine, Number.MIN_VALUE);
  return { level: sine < Math.sin(ILL_CONDITIONED_ANGLE) ? 'ill' : 'well', normalErrorBound: bound };
}
export { conditioningFromSine };

export function greatCircleFromNormal(normal: unknown): GeometryResult<GreatCircle> {
  const n = unitVector(normal);
  return n.ok ? ok({ kind: 'great', normal: n.value }) : n;
}

/**
 * The unique great circle through two points. Fails for coincident points (no plane) and for (near-)antipodal points
 * (infinitely many planes): use a guide (see arcs.ts) for those.
 */
export function greatCircleThrough(p: UnitVec3, q: UnitVec3): GeometryResult<GreatCircle & { readonly conditioning: Conditioning }> {
  const theta = angularSeparation(p, q);
  if (theta <= COINCIDENT_ANGLE) return fail('coincident-points', 'points coincide: no unique great circle', { theta });
  if (Math.PI - theta <= ANTIPODAL_ANGLE) {
    return fail('antipodal-points', 'points are antipodal: infinitely many great circles; choose a plane or guide point', { theta });
  }
  const c = stableCross(p, q);
  return ok({ kind: 'great', normal: normalizeKnownNonZero(c), conditioning: conditioningFromSine(norm(c)) });
}

export function smallCircle(pole: unknown, angularRadius: number): GeometryResult<SmallCircle> {
  const n = unitVector(pole);
  if (!n.ok) return n;
  if (!Number.isFinite(angularRadius) || angularRadius < 0 || angularRadius > Math.PI) {
    return fail('invalid-angle', 'small-circle angular radius must be in [0, π]', { angularRadius });
  }
  const offset = Math.cos(angularRadius);
  const radius = Math.sin(angularRadius);
  const classification =
    angularRadius <= CIRCLE_POINT_ANGLE || Math.PI - angularRadius <= CIRCLE_POINT_ANGLE
      ? 'point'
      : Math.abs(offset) <= GREAT_CIRCLE_OFFSET
        ? 'great'
        : 'small';
  return ok({
    kind: 'small',
    pole: n.value,
    angularRadius,
    planeOffset: classification === 'great' ? 0 : offset,
    euclideanCenter: classification === 'great' ? [0, 0, 0] : scale(n.value, offset),
    euclideanRadius: radius,
    classification,
  });
}

/** Same circle with ρ ≤ π/2 (pole flipped if needed). */
export function canonicalSmallCircle(circle: SmallCircle): SmallCircle {
  if (circle.angularRadius <= Math.PI / 2) return circle;
  const result = smallCircle(negate(circle.pole), Math.PI - circle.angularRadius);
  // cannot fail: the pole is a unit vector and π − ρ ∈ [0, π/2)
  return result.ok ? result.value : circle;
}

/** Views any circle as a small circle (a great circle has ρ = π/2 and pole = its normal). */
export function asSmallCircle(circle: Circle): SmallCircle {
  if (circle.kind === 'small') return circle;
  return {
    kind: 'small',
    pole: circle.normal,
    angularRadius: Math.PI / 2,
    planeOffset: 0,
    euclideanCenter: [0, 0, 0],
    euclideanRadius: 1,
    classification: 'great',
  };
}

/**
 * Orthonormal basis (u, v) of the plane ⟂ n with v = n × u (so u → v is counter-clockwise seen from the tip of n).
 * If `startHint` has a usable component in the plane, u points along it; otherwise the coordinate axis least aligned
 * with n is used (deterministic).
 */
export function orthonormalBasis(n: UnitVec3, startHint?: Vec3): readonly [UnitVec3, UnitVec3] {
  const project = (h: Vec3): Vec3 => sub(h, scale(n, dot(n, h)));
  let u: Vec3 | undefined;
  if (startHint) {
    const projected = project(startHint);
    if (norm(projected) > 1e-8 * Math.max(1, norm(startHint))) u = projected;
  }
  if (!u) {
    const absolute = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])];
    const axis: Vec3 = absolute[0]! <= absolute[1]! && absolute[0]! <= absolute[2]! ? [1, 0, 0] : absolute[1]! <= absolute[2]! ? [0, 1, 0] : [0, 0, 1];
    u = project(axis);
  }
  const unitU = normalizeKnownNonZero(u);
  const v = normalizeKnownNonZero(cross(n, unitU));
  return [unitU, v];
}

/**
 * Closed polyline of `segments + 1` points (first = last) on the circle, counter-clockwise about the pole/normal.
 * A degenerate ('point') small circle yields a single point. Display aid only: measurements never use samples.
 */
export function sampleCircle(circle: Circle, segments: number, startHint?: Vec3): GeometryResult<Vec3[]> {
  if (!Number.isInteger(segments) || segments < 3 || segments > 1_000_000) {
    return fail('invalid-parameter', 'segments must be an integer in [3, 1e6]', { segments });
  }
  const c = asSmallCircle(circle);
  if (c.classification === 'point') return ok([c.angularRadius < Math.PI / 2 ? c.pole : negate(c.pole)]);
  const [u, v] = orthonormalBasis(c.pole, startHint);
  const points: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = (2 * Math.PI * (i % segments)) / segments;
    const ct = Math.cos(t);
    const st = Math.sin(t);
    points.push([
      c.planeOffset * c.pole[0] + c.euclideanRadius * (ct * u[0] + st * v[0]),
      c.planeOffset * c.pole[1] + c.euclideanRadius * (ct * u[1] + st * v[1]),
      c.planeOffset * c.pole[2] + c.euclideanRadius * (ct * u[2] + st * v[2]),
    ]);
  }
  return ok(points);
}

/** Signed angular distance of a point from the circle: angle(pole, x) − ρ (positive outside, i.e. farther from the pole). */
export function angularDistanceToCircle(circle: Circle, x: UnitVec3): Radians {
  const c = asSmallCircle(circle);
  return angularSeparation(c.pole, x) - c.angularRadius;
}
