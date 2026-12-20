import { conditioningFromSine } from './circles';
import { fail, ok, type Conditioning, type GeometryResult } from './result';
import { angularSeparation, tangentToward } from './separation';
import { ANTIPODAL_ANGLE, COINCIDENT_ANGLE, GUIDE_PLANE_TOLERANCE, ON_ARC_TOLERANCE } from './tolerances';
import { cross, dot, negate, norm, normalizeKnownNonZero, scale, sub, type Radians, type UnitVec3, type Vec3 } from './vector';

/**
 * A finite great-circle arc, parametrized as x(φ) = origin·cos φ + tangent·sin φ for φ ∈ [0, length],
 * with normal = origin × tangent (right-handed rotation from start toward end).
 * - Unguided arcs are always the MINOR arc (length < π). Guided arcs follow the guide and may be major (length ≥ π).
 * - `origin` equals `start` for unguided arcs; for guided arcs it is `start` projected into the chosen plane, and the
 *   residuals below record how far the true endpoints are from the plane/arc.
 */
export interface GreatCircleArc {
  readonly start: UnitVec3;
  readonly end: UnitVec3;
  readonly origin: UnitVec3;
  readonly tangent: UnitVec3;
  readonly normal: UnitVec3;
  readonly length: Radians;
  readonly isMinor: boolean;
  readonly guided: boolean;
  readonly conditioning: Conditioning;
  /** Angular distance between x(0) and `start`. */
  readonly startResidual: Radians;
  /** Angular distance between x(length) and `end`. */
  readonly endResidual: Radians;
}

/** How to choose the plane when the endpoints do not determine it (antipodal) or to select the major arc. */
export type ArcGuide =
  /** The arc runs from start THROUGH this point to end (plane = span(start, point)). */
  | { readonly kind: 'point'; readonly point: UnitVec3 }
  /** The arc lies in the plane ⟂ normal and runs counter-clockwise about `normal` (right-hand rule) from start to end. */
  | { readonly kind: 'normal'; readonly normal: UnitVec3 };

/** Point at parameter φ on the arc's circle. */
export function pointAt(arc: Pick<GreatCircleArc, 'origin' | 'tangent'>, phi: Radians): Vec3 {
  const c = Math.cos(phi);
  const s = Math.sin(phi);
  return [arc.origin[0] * c + arc.tangent[0] * s, arc.origin[1] * c + arc.tangent[1] * s, arc.origin[2] * c + arc.tangent[2] * s];
}

/** Rotation angle about `normal` from `origin` to the projection of x, in [0, 2π). */
export function arcParameter(arc: Pick<GreatCircleArc, 'origin' | 'tangent'>, x: Vec3): Radians {
  const phi = Math.atan2(dot(x, arc.tangent), dot(x, arc.origin));
  return phi < 0 ? phi + 2 * Math.PI : phi;
}

const asUnit = (v: Vec3): UnitVec3 => normalizeKnownNonZero(v);

function minorArc(start: UnitVec3, end: UnitVec3): GeometryResult<GreatCircleArc> {
  const theta = angularSeparation(start, end);
  if (theta <= COINCIDENT_ANGLE) return fail('coincident-points', 'arc endpoints coincide', { theta });
  if (Math.PI - theta <= ANTIPODAL_ANGLE) {
    return fail('antipodal-points', 'arc endpoints are antipodal: the minor arc is undefined; supply a guide point or plane', {
      theta,
    });
  }
  const t = tangentToward(start, end); // length sin θ, cancellation-free
  const tangent = asUnit(t);
  const arc = {
    start,
    end,
    origin: start,
    tangent,
    normal: asUnit(cross(start, tangent)),
    length: theta,
    isMinor: true,
    guided: false,
    conditioning: conditioningFromSine(norm(t)),
  };
  const reached = asUnit(pointAt(arc, theta));
  return ok({ ...arc, startResidual: 0, endResidual: angularSeparation(reached, end) });
}

/** Angular distance of a unit vector from the plane ⟂ n. */
const planeDistance = (n: UnitVec3, x: UnitVec3): Radians => Math.asin(Math.min(1, Math.abs(dot(n, x))));

function guidedArc(start: UnitVec3, end: UnitVec3, guide: ArcGuide): GeometryResult<GreatCircleArc> {
  let normal: UnitVec3;
  let guideSine = 1;
  if (guide.kind === 'normal') {
    normal = guide.normal;
  } else {
    const g = guide.point;
    const theta = angularSeparation(start, g);
    if (theta <= COINCIDENT_ANGLE || Math.PI - theta <= ANTIPODAL_ANGLE) {
      return fail('guide-invalid', 'the guide point must not coincide with, or be antipodal to, the start point', { theta });
    }
    const t = tangentToward(start, g);
    guideSine = norm(t);
    normal = asUnit(cross(start, asUnit(t)));
  }

  const startOff = planeDistance(normal, start);
  const endOff = planeDistance(normal, end);
  if (startOff > GUIDE_PLANE_TOLERANCE || endOff > GUIDE_PLANE_TOLERANCE) {
    return fail('guide-inconsistent', 'the plane chosen by the guide does not contain both endpoints', {
      startPlaneDistance: startOff,
      endPlaneDistance: endOff,
      tolerance: GUIDE_PLANE_TOLERANCE,
    });
  }

  // Project the start into the plane; the arc lies exactly in the plane.
  const origin = asUnit(sub(start, scale(normal, dot(normal, start))));
  let tangent = asUnit(cross(normal, origin));
  let arcNormal = normal;
  const projectedEnd = sub(end, scale(normal, dot(normal, end)));
  let phiEnd = arcParameter({ origin, tangent }, projectedEnd);

  if (guide.kind === 'point') {
    // Run in the direction that meets the guide point before reaching the end.
    const phiGuide = arcParameter({ origin, tangent }, guide.point);
    if (phiGuide > phiEnd + ON_ARC_TOLERANCE) {
      tangent = asUnit(negate(tangent));
      arcNormal = asUnit(negate(normal));
      phiEnd = 2 * Math.PI - phiEnd;
    }
  }
  if (phiEnd <= COINCIDENT_ANGLE || 2 * Math.PI - phiEnd <= COINCIDENT_ANGLE) {
    return fail('coincident-points', 'arc endpoints coincide', { length: phiEnd });
  }

  const base = { origin, tangent };
  const startResidual = angularSeparation(origin, start);
  const endResidual = angularSeparation(asUnit(pointAt(base, phiEnd)), end);
  const conditioning: Conditioning = guide.kind === 'normal' ? { level: 'well', normalErrorBound: 0 } : conditioningFromSine(guideSine);
  return ok({
    start,
    end,
    origin,
    tangent,
    normal: arcNormal,
    length: phiEnd,
    isMinor: phiEnd < Math.PI,
    guided: true,
    conditioning,
    startResidual,
    endResidual,
  });
}

/**
 * Great-circle arc from `start` to `end`.
 * - Without a guide: the minor arc; fails for coincident (`coincident-points`) or antipodal (`antipodal-points`) endpoints.
 *   Near-antipodal/near-coincident endpoints are accepted but flagged `conditioning.level = 'ill'`.
 * - With a guide: the plane comes from the guide, both endpoints must lie within GUIDE_PLANE_TOLERANCE of it
 *   (`guide-inconsistent` otherwise), and the arc may be major. The residuals report how well it joins the endpoints.
 */
export function greatCircleArc(start: UnitVec3, end: UnitVec3, guide?: ArcGuide): GeometryResult<GreatCircleArc> {
  return guide ? guidedArc(start, end, guide) : minorArc(start, end);
}

/** Builds an arc directly on a known circle basis between parameters φ0 < φ1 (used for overlaps). */
export function arcOnBasis(origin: UnitVec3, tangent: UnitVec3, normal: UnitVec3, phi0: Radians, phi1: Radians): GreatCircleArc {
  const start = asUnit(pointAt({ origin, tangent }, phi0));
  const startTangent = asUnit(pointAt({ origin, tangent }, phi0 + Math.PI / 2));
  const length = phi1 - phi0;
  return {
    start,
    end: asUnit(pointAt({ origin, tangent }, phi1)),
    origin: start,
    tangent: startTangent,
    normal,
    length,
    isMinor: length < Math.PI,
    guided: true,
    conditioning: { level: 'well', normalErrorBound: 0 },
    startResidual: 0,
    endResidual: 0,
  };
}

export interface ArcSamplingOptions {
  /** Largest angular step between samples (default 1°). */
  readonly maxStep?: Radians;
  /** Minimum number of segments (default 1). */
  readonly minSegments?: number;
}

/**
 * Samples x(φ) for φ = 0 … length (inclusive). Every sample lies on the unit sphere and in the arc's plane to rounding
 * accuracy. Display aid only — measurements use the analytic arc, never these samples.
 */
export function sampleArc(arc: GreatCircleArc, options: ArcSamplingOptions = {}): GeometryResult<Vec3[]> {
  const maxStep = options.maxStep ?? Math.PI / 180;
  const minSegments = options.minSegments ?? 1;
  if (!Number.isFinite(maxStep) || maxStep <= 0) return fail('invalid-parameter', 'maxStep must be > 0', { maxStep });
  if (!Number.isInteger(minSegments) || minSegments < 1) return fail('invalid-parameter', 'minSegments must be an integer ≥ 1', { minSegments });
  const segments = Math.max(minSegments, Math.ceil(arc.length / maxStep));
  if (segments > 1_000_000) return fail('invalid-parameter', 'too many segments', { segments });
  const points: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) points.push(pointAt(arc, (arc.length * i) / segments));
  return ok(points);
}

/** Does x lie on the finite arc (within `tolerance` in angle along and across the arc)? */
export function isOnArc(arc: GreatCircleArc, x: UnitVec3, tolerance: Radians = ON_ARC_TOLERANCE): boolean {
  if (Math.abs(dot(arc.normal, x)) > Math.sin(tolerance)) return false;
  const phi = arcParameter(arc, x);
  return phi <= arc.length + tolerance || phi >= 2 * Math.PI - tolerance;
}
