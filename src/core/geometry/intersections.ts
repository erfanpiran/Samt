import { arcOnBasis, arcParameter, isOnArc, pointAt, type GreatCircleArc } from './arcs';
import { asSmallCircle, type Circle } from './circles';
import { fail, ok, type Conditioning, type GeometryResult } from './result';
import { angularSeparation, stableCross } from './separation';
import { EPSILON, ILL_CONDITIONED_ANGLE, ON_ARC_TOLERANCE, PARALLEL_SINE, ROUNDING_FACTOR, TANGENCY_ANGLE } from './tolerances';
import { add, dot, norm, normalizeKnownNonZero, scale, type UnitVec3, type Vec3 } from './vector';

/** Intersection of two FULL circles (great or small). */
export type CircleIntersection =
  | { readonly kind: 'none'; readonly reason: 'disjoint' | 'concentric' }
  | { readonly kind: 'tangent'; readonly points: readonly [UnitVec3]; readonly conditioning: Conditioning }
  | { readonly kind: 'crossing'; readonly points: readonly [UnitVec3, UnitVec3]; readonly conditioning: Conditioning }
  /** Both inputs describe the same circle. */
  | { readonly kind: 'coincident' };

/** Intersection restricted to FINITE arcs. */
export type ArcIntersection =
  | { readonly kind: 'none' }
  | { readonly kind: 'points'; readonly points: readonly UnitVec3[] }
  /** The arcs share a great circle: common sub-arcs, plus isolated touching points. */
  | { readonly kind: 'overlap'; readonly segments: readonly GreatCircleArc[]; readonly points: readonly UnitVec3[] };

const unit = (v: Vec3): UnitVec3 => normalizeKnownNonZero(v);

/**
 * Full-circle intersection. Each circle is {x : n·x = cos ρ}; a great circle has ρ = π/2.
 * Classification is angular: with pole separation ψ, the circles meet iff |ρ1 − ρ2| ≤ ψ ≤ min(ρ1 + ρ2, 2π − ρ1 − ρ2);
 * within TANGENCY_ANGLE of a bound they are tangent. Degenerate ('point') circles are rejected.
 */
export function intersectCircles(first: Circle, second: Circle): GeometryResult<CircleIntersection> {
  const c1 = asSmallCircle(first);
  const c2 = asSmallCircle(second);
  if (c1.classification === 'point' || c2.classification === 'point') {
    return fail('degenerate-circle', 'a circle with ρ ≈ 0 or ρ ≈ π is a point, not a curve');
  }
  const n1 = c1.pole;
  const n2 = c2.pole;
  const rho1 = c1.angularRadius;
  const rho2 = c2.angularRadius;
  const w = stableCross(n1, n2);
  const sinPsi = norm(w);
  const gamma = dot(n1, n2);

  if (sinPsi <= PARALLEL_SINE) {
    const sameCircle = gamma > 0 ? Math.abs(rho1 - rho2) <= TANGENCY_ANGLE : Math.abs(rho1 - (Math.PI - rho2)) <= TANGENCY_ANGLE;
    return ok(sameCircle ? { kind: 'coincident' } : { kind: 'none', reason: 'concentric' });
  }

  const psi = angularSeparation(n1, n2);
  const lower = Math.abs(rho1 - rho2);
  const upper = Math.min(rho1 + rho2, 2 * Math.PI - rho1 - rho2);
  if (psi < lower - TANGENCY_ANGLE || psi > upper + TANGENCY_ANGLE) return ok({ kind: 'none', reason: 'disjoint' });

  const cos1 = c1.planeOffset;
  const cos2 = c2.planeOffset;
  const s2 = sinPsi * sinPsi;
  const a = (cos1 - cos2 * gamma) / s2;
  const b = (cos2 - cos1 * gamma) / s2;
  const base = add(scale(n1, a), scale(n2, b));
  const h2 = 1 - dot(base, base);

  if (Math.abs(psi - lower) <= TANGENCY_ANGLE || Math.abs(psi - upper) <= TANGENCY_ANGLE) {
    return ok({
      kind: 'tangent',
      points: [unit(base)],
      conditioning: { level: 'ill', normalErrorBound: Math.sqrt(EPSILON) / sinPsi },
    });
  }

  const t = Math.sqrt(Math.max(h2, 0)) / sinPsi;
  const h = Math.sqrt(Math.max(h2, 0));
  const offset = scale(w, t);
  const conditioning: Conditioning = {
    level: sinPsi < Math.sin(ILL_CONDITIONED_ANGLE) || h < Math.sin(ILL_CONDITIONED_ANGLE) ? 'ill' : 'well',
    normalErrorBound: (ROUNDING_FACTOR * EPSILON) / (sinPsi * Math.max(h, EPSILON)),
  };
  return ok({ kind: 'crossing', points: [unit(add(base, scale(offset, -1))), unit(add(base, offset))], conditioning });
}

function dedupe(points: readonly UnitVec3[]): UnitVec3[] {
  const result: UnitVec3[] = [];
  for (const p of points) if (!result.some((q) => angularSeparation(p, q) <= ON_ARC_TOLERANCE * 10)) result.push(p);
  return result;
}

function overlapOnSameCircle(a: GreatCircleArc, b: GreatCircleArc): ArcIntersection {
  const sameDirection = dot(a.normal, b.normal) > 0;
  const bFrom = sameDirection ? pointAt(b, 0) : pointAt(b, b.length);
  const alpha = arcParameter(a, bFrom);
  const segments: GreatCircleArc[] = [];
  const touches: UnitVec3[] = [];
  for (const shift of [0, -2 * Math.PI]) {
    const lo = Math.max(0, alpha + shift);
    const hi = Math.min(a.length, alpha + b.length + shift);
    if (hi > lo + ON_ARC_TOLERANCE) segments.push(arcOnBasis(a.origin, a.tangent, a.normal, lo, hi));
    else if (hi >= lo - ON_ARC_TOLERANCE) touches.push(unit(pointAt(a, Math.min(Math.max(lo, 0), a.length))));
  }
  const isolated = dedupe(touches).filter((p) => !segments.some((s) => isOnArc(s, p, ON_ARC_TOLERANCE * 10)));
  if (segments.length > 0) return { kind: 'overlap', segments, points: isolated };
  return isolated.length > 0 ? { kind: 'points', points: isolated } : { kind: 'none' };
}

/** Intersection of two finite great-circle arcs (crossing points, touching endpoints, or overlapping sub-arcs). */
export function intersectArcs(a: GreatCircleArc, b: GreatCircleArc): GeometryResult<ArcIntersection> {
  const w = stableCross(a.normal, b.normal);
  if (norm(w) <= PARALLEL_SINE) return ok(overlapOnSameCircle(a, b));
  const d = unit(w);
  const candidates = [d, unit(scale(d, -1))];
  const points = dedupe(candidates.filter((p) => isOnArc(a, p) && isOnArc(b, p)));
  return ok(points.length > 0 ? { kind: 'points', points } : { kind: 'none' });
}

/** Intersection of a finite arc with a full circle. If the circle IS the arc's great circle, the whole arc overlaps. */
export function intersectArcWithCircle(arc: GreatCircleArc, circle: Circle): GeometryResult<ArcIntersection> {
  const full = intersectCircles({ kind: 'great', normal: arc.normal }, circle);
  if (!full.ok) return full;
  const value = full.value;
  if (value.kind === 'coincident') return ok({ kind: 'overlap', segments: [arc], points: [] });
  if (value.kind === 'none') return ok({ kind: 'none' });
  const points = dedupe(value.points.filter((p) => isOnArc(arc, p)));
  return ok(points.length > 0 ? { kind: 'points', points } : { kind: 'none' });
}
