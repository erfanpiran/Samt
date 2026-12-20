import { greatCircleArc, type GreatCircleArc } from './arcs';
import { fail, ok, type Conditioning, type GeometryResult } from './result';
import { angularSeparation, tangentToward, validateRadius } from './separation';
import { ANTIPODAL_ANGLE, COINCIDENT_ANGLE, COLLINEAR_SINE, EPSILON, ILL_CONDITIONED_ANGLE, ROUNDING_FACTOR } from './tolerances';
import { cross, dot, norm, sub, type Radians, type Steradians, type UnitVec3 } from './vector';

/**
 * Allowed triangle class (v1): a simple, convex ("Euler") spherical triangle — three distinct, non-antipodal,
 * non-collinear vertices joined by their MINOR great-circle arcs. Such a triangle is the intersection of three
 * hemispheres; its interior angles are in (0, π) and its area is in (0, 2π).
 * The complementary region (area 4π − Ω) is never returned: there is no option to select it, and nearly coplanar
 * vertex sets — where the two candidate regions both approach a hemisphere and the choice is numerically ambiguous —
 * are rejected as `collinear-vertices` instead of silently picking one.
 */
export interface SphericalTriangle {
  readonly vertices: readonly [UnitVec3, UnitVec3, UnitVec3];
  /** a = |BC| (opposite A), b = |CA|, c = |AB| — angular lengths of the minor arcs. */
  readonly sides: readonly [Radians, Radians, Radians];
  /** Interior angles at A, B, C from the tangent directions of the two sides at each vertex. */
  readonly angles: readonly [Radians, Radians, Radians];
  readonly angleSum: Radians;
  /**
   * Area on the unit sphere = solid angle of the triangle (primary value), from the Van Oosterom–Strackee formula
   * Ω = 2·atan2(|A·(B×C)|, 1 + A·B + B·C + C·A). Accurate relatively even for tiny triangles.
   */
  readonly solidAngle: Steradians;
  /**
   * Spherical excess from the angles, A + B + C − π (Girard). Mathematically equal to `solidAngle`; numerically it has
   * only ABSOLUTE accuracy (≈ 1e-15), so for small triangles it loses all relative precision. Kept as a cross-check.
   */
  readonly excessFromAngles: Radians;
  readonly excessDiscrepancy: number;
  readonly crossCheckPassed: boolean;
  /** Seen from outside the sphere: A → B → C counter-clockwise when the triple product is positive. */
  readonly orientation: 'counterclockwise' | 'clockwise';
  readonly perimeter: Radians;
  /** Scale-free collinearity measure (largest chordal-angle sine); ≤ COLLINEAR_SINE means rejected. */
  readonly collinearitySine: number;
  /** A·(B×C), evaluated as A·((B−A)×(C−A)) to keep relative accuracy for small triangles. */
  readonly tripleProduct: number;
  readonly conditioning: Conditioning;
}

/** Absolute tolerance for |excessFromAngles − solidAngle| in the well-conditioned case. */
export const EXCESS_CROSS_CHECK_TOLERANCE = 1e-13;

function interiorAngle(vertex: UnitVec3, toward1: UnitVec3, toward2: UnitVec3): Radians {
  const t1 = tangentToward(vertex, toward1);
  const t2 = tangentToward(vertex, toward2);
  return Math.atan2(norm(cross(t1, t2)), dot(t1, t2));
}

export function sphericalTriangle(a: UnitVec3, b: UnitVec3, c: UnitVec3): GeometryResult<SphericalTriangle> {
  const sideA = angularSeparation(b, c);
  const sideB = angularSeparation(c, a);
  const sideC = angularSeparation(a, b);
  const sides = [sideA, sideB, sideC] as const;

  if (Math.min(...sides) <= COINCIDENT_ANGLE) {
    return fail('repeated-vertex', 'two vertices coincide', { a: sideA, b: sideB, c: sideC });
  }
  if (Math.PI - Math.max(...sides) <= ANTIPODAL_ANGLE) {
    return fail('antipodal-side', 'two vertices are antipodal: that side has no unique minor arc', { a: sideA, b: sideB, c: sideC });
  }

  const ab = sub(b, a);
  const ac = sub(c, a);
  const bc = sub(c, b);
  const det = dot(a, cross(ab, ac)); // = A·(B×C), cancellation-free for small triangles
  const lab = norm(ab);
  const lac = norm(ac);
  const lbc = norm(bc);
  const collinearitySine = Math.max(Math.abs(det) / (lab * lac), Math.abs(det) / (lab * lbc), Math.abs(det) / (lac * lbc));
  if (!(collinearitySine > COLLINEAR_SINE)) {
    return fail('collinear-vertices', 'the three vertices lie on one great circle (or too close to it to choose a region)', {
      collinearitySine,
      tolerance: COLLINEAR_SINE,
    });
  }

  const angles = [interiorAngle(a, b, c), interiorAngle(b, c, a), interiorAngle(c, a, b)] as const;
  const angleSum = angles[0] + angles[1] + angles[2];
  const solidAngle = 2 * Math.atan2(Math.abs(det), 1 + dot(a, b) + dot(b, c) + dot(c, a));
  const excessFromAngles = angleSum - Math.PI;
  const excessDiscrepancy = Math.abs(excessFromAngles - solidAngle);

  const nearAntipodalSide = Math.PI - Math.max(...sides) < ILL_CONDITIONED_ANGLE;
  const ill = collinearitySine < Math.sin(ILL_CONDITIONED_ANGLE) || nearAntipodalSide;
  const sensitivity = Math.min(collinearitySine, Math.sin(Math.PI - Math.max(...sides)) || Number.MIN_VALUE);
  const tolerance = ill ? EXCESS_CROSS_CHECK_TOLERANCE / Math.max(sensitivity, Number.MIN_VALUE) : EXCESS_CROSS_CHECK_TOLERANCE;

  return ok({
    vertices: [a, b, c],
    sides,
    angles,
    angleSum,
    solidAngle,
    excessFromAngles,
    excessDiscrepancy,
    crossCheckPassed: excessDiscrepancy <= tolerance,
    orientation: det > 0 ? 'counterclockwise' : 'clockwise',
    perimeter: sideA + sideB + sideC,
    collinearitySine,
    tripleProduct: det,
    conditioning: { level: ill ? 'ill' : 'well', normalErrorBound: (ROUNDING_FACTOR * EPSILON) / Math.max(sensitivity, Number.MIN_VALUE) },
  });
}

/** Area R²·Ω for a sphere of radius R (the celestial default is the solid angle itself, in steradians). */
export function triangleArea(triangle: SphericalTriangle, radius: number): GeometryResult<number> {
  const r = validateRadius(radius);
  return r.ok ? ok(triangle.solidAngle * radius * radius) : r;
}

/** Perimeter R·(a + b + c). */
export function trianglePerimeter(triangle: SphericalTriangle, radius: number): GeometryResult<number> {
  const r = validateRadius(radius);
  return r.ok ? ok(triangle.perimeter * radius) : r;
}

/** The three minor-arc sides (AB, BC, CA) — the triangle's boundary as arcs. */
export function triangleSides(triangle: SphericalTriangle): GeometryResult<readonly [GreatCircleArc, GreatCircleArc, GreatCircleArc]> {
  const [a, b, c] = triangle.vertices;
  const ab = greatCircleArc(a, b);
  if (!ab.ok) return ab;
  const bc = greatCircleArc(b, c);
  if (!bc.ok) return bc;
  const ca = greatCircleArc(c, a);
  if (!ca.ok) return ca;
  return ok([ab.value, bc.value, ca.value]);
}
