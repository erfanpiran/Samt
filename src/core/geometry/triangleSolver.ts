import { sphericalTriangle, type SphericalTriangle } from './triangle';
import { unitVector } from './vector';

export const TRIANGLE_KEYS = ['a', 'b', 'c', 'A', 'B', 'C'] as const;
export type TriangleQuantity = typeof TRIANGLE_KEYS[number];
/** All six quantities are angular radians. Missing values are unknown, never zero. */
export type TriangleGivens = Partial<Record<TriangleQuantity, number>>;
export type TriangleSolveResult =
  | { status: 'solved'; solutions: readonly SphericalTriangle[] }
  | { status: 'invalid' | 'underdetermined' | 'impossible' | 'singular'; solutions: readonly [] };

const PI = Math.PI;
const clamp = (n: number) => Math.max(-1, Math.min(1, n));
/** Absolute angular agreement, not an observational uncertainty or a fitting tolerance. */
export const TRIANGLE_MATCH_TOLERANCE = 2e-8;
const EDGE = 1e-9;
const indices = [0, 1, 2] as const;
type Triple = [number, number, number];
type PartialTriple = [number | undefined, number | undefined, number | undefined];

/** Canonical placement: A=+X, B in XY with positive Y, C positive Z. Rotation/reflection are not distinct shapes. */
function fromSides(sides: Triple): SphericalTriangle | null {
  const [a, b, c] = sides;
  if (sides.some(s => !Number.isFinite(s) || s <= EDGE || s >= PI - EDGE)) return null;
  const sum = a + b + c;
  if (sum >= 2 * PI - EDGE || sides.some(s => 2 * s >= sum - EDGE)) return null;
  // Half-angle formula avoids subtracting nearly equal cosines for small triangles.
  const s = sum / 2;
  const A = 2 * Math.atan2(Math.sqrt(Math.sin(s - b) * Math.sin(s - c)), Math.sqrt(Math.sin(s) * Math.sin(s - a)));
  const p = unitVector([1, 0, 0]);
  const q = unitVector([Math.cos(c), Math.sin(c), 0]);
  const r = unitVector([Math.cos(b), Math.sin(b) * Math.cos(A), Math.sin(b) * Math.sin(A)]);
  if (!p.ok || !q.ok || !r.ok) return null;
  const result = sphericalTriangle(p.value, q.value, r.value);
  return result.ok && result.value.conditioning.level === 'well' ? result.value : null;
}

/**
 * Exhaustive analytic candidates: SSS, SAS, SSA and their polar duals AAA, ASA, AAS.
 * Cosine/sine laws: NIST DLMF 4.42.8–10. For SSA solve u cos(c)+v sin(c)=cos(a),
 * retaining BOTH branches in (0,π); arcsin alone silently loses obtuse solutions.
 * Every supplied value, including redundant fourth–sixth constraints, filters every candidate.
 * This solves convex minor-arc triangles, not reflex/complementary regions or noisy least squares.
 */
export function solveSphericalTriangle(given: TriangleGivens): TriangleSolveResult {
  const values = TRIANGLE_KEYS.map(key => given[key]);
  if (values.some(v => v !== undefined && (!Number.isFinite(v) || v <= 0 || v >= PI))) return { status: 'invalid', solutions: [] };
  if (values.filter(v => v !== undefined).length < 3) return { status: 'underdetermined', solutions: [] };
  let continuum = false, singular = false;
  const candidates: SphericalTriangle[] = [];
  const add = (sides: Triple, dual: boolean) => {
    let triangle = fromSides(sides);
    if (!triangle) {
      const sum=sides.reduce((a,b)=>a+b,0);
      // Strictly violated inequalities are impossible; the boundary and numerical conditioning are singular.
      if (sides.every(s=>s>0 && s<PI) && sum<=2*PI+EDGE && sides.every(s=>2*s<=sum+EDGE)) singular=true;
      return;
    }
    if (dual) triangle = fromSides(triangle.angles.map(a => PI - a) as Triple);
    if (!triangle) { singular = true; return; }
    const all = [...triangle.sides, ...triangle.angles];
    if (!values.every((v, i) => v === undefined || Math.abs(v - all[i]!) <= TRIANGLE_MATCH_TOLERANCE)) return;
    if (!candidates.some(t => t.sides.every((v, i) => Math.abs(v - triangle.sides[i]!) <= TRIANGLE_MATCH_TOLERANCE))) candidates.push(triangle);
  };
  for (const dual of [false, true]) {
    const side = (dual ? values.slice(3).map(v => v === undefined ? undefined : PI - v) : values.slice(0, 3)) as PartialTriple;
    const angle = (dual ? values.slice(0, 3).map(v => v === undefined ? undefined : PI - v) : values.slice(3)) as PartialTriple;
    if (side.every(v => v !== undefined)) add(side as Triple, dual);
    for (const k of indices) {
      const i = (k + 1) % 3, j = (k + 2) % 3;
      const b = side[i], c = side[j], A = angle[k];
      if (b !== undefined && c !== undefined && A !== undefined) {
        // Haversine form of SAS, stable for small sides.
        const h = Math.sin((b - c) / 2) ** 2 + Math.sin(b) * Math.sin(c) * Math.sin(A / 2) ** 2;
        const next = [...side] as Triple; next[k] = 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1, h)))); add(next, dual);
      }
      for (const j of indices.filter(index => index !== k)) {
        const a = side[k], b = side[j], A = angle[k], missing = 3 - k - j;
        if (a === undefined || b === undefined || A === undefined) continue;
        const u = Math.cos(b), v = Math.sin(b) * Math.cos(A), radius = Math.hypot(u, v), rhs = Math.cos(a);
        if (radius < 1e-14) { if (Math.abs(rhs) < 1e-14) continuum = true; continue; }
        if (Math.abs(rhs) > radius + 1e-14) continue;
        const phase = Math.atan2(v, u), delta = Math.acos(clamp(rhs / radius));
        for (const sign of [-1, 1]) for (const turn of [-1, 0, 1]) {
          const c = phase + sign * delta + turn * 2 * PI;
          if (c <= EDGE || c >= PI - EDGE) continue;
          const next = [...side] as Triple; next[missing] = c; add(next, dual);
        }
      }
    }
  }
  candidates.sort((x, y) => x.sides[0] - y.sides[0] || x.sides[1] - y.sides[1] || x.sides[2] - y.sides[2]);
  if (candidates.length) return { status: 'solved', solutions: candidates };
  // A fourth right angle/side can be redundant: a=b=A=B=π/2 still leaves c=C free.
  // Extra inconsistent constraints must not be misreported as a continuous family.
  if (continuum && indices.some(i => values[i] === undefined && values[i + 3] === undefined)
      && values.every(v => v === undefined || Math.abs(v - PI / 2) < 1e-14)) {
    return { status: 'underdetermined', solutions: [] };
  }
  return { status: singular ? 'singular' : 'impossible', solutions: [] };
}

export interface PolarTriangleMeasures {
  /** Dual sides in radians: a' = π − A, b' = π − B, c' = π − C. */
  readonly sides: readonly [number, number, number];
  /** Dual angles in radians: A' = π − a, B' = π − b, C' = π − c. */
  readonly angles: readonly [number, number, number];
  /** Dual spherical excess E' = A' + B' + C' − π = 2π − (a + b + c) in steradians. */
  readonly excess: number;
  /** Perimeter a' + b' + c' = 3π − (A + B + C) = 2π − E in radians. */
  readonly perimeter: number;
  /** Maximum identity residual against the primal triangle (should be ~0). */
  readonly maxDualityResidual: number;
}

/** Computes exact polar-dual triangle measures (a' = π − A, A' = π − a, cyclic). */
export function polarTriangleMeasures(triangle: Pick<SphericalTriangle, 'sides' | 'angles' | 'solidAngle' | 'perimeter'>): PolarTriangleMeasures {
  const [a, b, c] = triangle.sides;
  const [A, B, C] = triangle.angles;
  const sides: [number, number, number] = [PI - A, PI - B, PI - C];
  const angles: [number, number, number] = [PI - a, PI - b, PI - c];
  const excess = angles[0] + angles[1] + angles[2] - PI;
  const perimeter = sides[0] + sides[1] + sides[2];
  const r1 = Math.abs(excess - (2 * PI - triangle.perimeter));
  const r2 = Math.abs(perimeter - (2 * PI - triangle.solidAngle));
  return { sides, angles, excess, perimeter, maxDualityResidual: Math.max(r1, r2) };
}

export interface FourPartCotangentCheck {
  readonly id: string;
  readonly outerSide: TriangleQuantity;
  readonly innerSide: TriangleQuantity;
  readonly innerAngle: TriangleQuantity;
  readonly outerAngle: TriangleQuantity;
  /** Symbolic identity: cos(innerSide)·cos(innerAngle) = sin(innerSide)·cot(otherSide) − sin(innerAngle)·cot(otherAngle). */
  readonly formula: string;
  readonly lhs: number;
  readonly rhs: number;
  readonly residual: number;
  readonly passed: boolean;
}

const cot = (rad: number): number => Math.cos(rad) / Math.sin(rad);

/**
 * Evaluates all six cyclic Four-Part (Cotangent) Formulas for a convex minor-arc spherical triangle:
 *   cos(inner side)·cos(inner angle) = sin(inner side)·cot(other side) − sin(inner angle)·cot(other angle)
 * For ordered consecutive four-parts `(outerSide, innerAngle, innerSide, outerAngle)`:
 * e.g., `(a, C, b, A)` -> `cos(b)·cos(C) = sin(b)·cot(a) − sin(C)·cot(A)`.
 */
export function fourPartCotangentChecks(
  triangle: Pick<SphericalTriangle, 'sides' | 'angles'>,
  tolerance = 1e-8,
): readonly FourPartCotangentCheck[] {
  const [a, b, c] = triangle.sides;
  const [A, B, C] = triangle.angles;
  const specs: readonly [TriangleQuantity, number, TriangleQuantity, number, TriangleQuantity, number, TriangleQuantity, number][] = [
    ['a', a, 'b', b, 'C', C, 'A', A],
    ['b', b, 'a', a, 'C', C, 'B', B],
    ['b', b, 'c', c, 'A', A, 'B', B],
    ['c', c, 'b', b, 'A', A, 'C', C],
    ['c', c, 'a', a, 'B', B, 'C', C],
    ['a', a, 'c', c, 'B', B, 'A', A],
  ];
  return specs.map(([outerSide, osVal, innerSide, isVal, innerAngle, iaVal, outerAngle, oaVal]) => {
    const lhs = Math.cos(isVal) * Math.cos(iaVal);
    const rhs = Math.sin(isVal) * cot(osVal) - Math.sin(iaVal) * cot(oaVal);
    const residual = Math.abs(lhs - rhs);
    return {
      id: `${outerSide}-${iaVal === C ? 'C' : iaVal === A ? 'A' : 'B'}-${innerSide}-${outerAngle}`,
      outerSide,
      innerSide,
      innerAngle,
      outerAngle,
      formula: `cos(${innerSide})·cos(${innerAngle}) = sin(${innerSide})·cot(${outerSide}) − sin(${innerAngle})·cot(${outerAngle})`,
      lhs,
      rhs,
      residual,
      passed: Number.isFinite(residual) && residual <= tolerance,
    };
  });
}
