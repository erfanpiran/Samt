import { describe, expect, it } from 'vitest';
import {
  COLLINEAR_SINE,
  EXCESS_CROSS_CHECK_TOLERANCE,
  isOnArc,
  sphericalTriangle,
  triangleArea,
  trianglePerimeter,
  triangleSides,
  type SphericalTriangle,
  type UnitVec3,
} from '../../../src/core/geometry';
import { EPS, errorCode, expectFiniteDeep, randomRotation, randomUnit, rng, rotate, rotateAbout, u, unwrap } from './testUtils';

// Tolerances by conditioning (see SCIENCE_CONVENTIONS §9):
// - octant: inputs exact, a handful of operations → a few ulps of π/2 (≤ 8ε).
// - rotated random triangles: inputs carry ≈ 3ε, angles/sides/areas move by ≈ 1e-15 → 1e-13 absolute.
// - small triangles: compare Ω RELATIVELY with an independent side-based formula (L'Huilier) → 1e-9 relative.
const HALF_PI = Math.PI / 2;

/** Independent area from the three sides (L'Huilier). Test-only reference, stable for non-thin triangles. */
function lhuilier(t: SphericalTriangle): number {
  const [a, b, c] = t.sides;
  const s = (a + b + c) / 2;
  const q = Math.tan(s / 2) * Math.tan((s - a) / 2) * Math.tan((s - b) / 2) * Math.tan((s - c) / 2);
  return 4 * Math.atan(Math.sqrt(Math.max(q, 0)));
}

describe('octant triangle (1,0,0), (0,1,0), (0,0,1)', () => {
  const t = unwrap(sphericalTriangle(u([1, 0, 0]), u([0, 1, 0]), u([0, 0, 1])));

  it('all sides and angles are π/2; angle sum 270°', () => {
    for (const side of t.sides) expect(Math.abs(side - HALF_PI)).toBeLessThanOrEqual(8 * EPS);
    for (const angle of t.angles) expect(Math.abs(angle - HALF_PI)).toBeLessThanOrEqual(8 * EPS);
    expect(Math.abs((t.angleSum * 180) / Math.PI - 270)).toBeLessThanOrEqual(1e-12);
  });

  it('excess π/2 and unit-sphere area π/2 by both formulas; radius-2 area 2π; perimeter 3π/2', () => {
    expect(Math.abs(t.solidAngle - HALF_PI)).toBeLessThanOrEqual(8 * EPS);
    expect(Math.abs(t.excessFromAngles - HALF_PI)).toBeLessThanOrEqual(8 * EPS);
    expect(t.crossCheckPassed).toBe(true);
    expect(unwrap(triangleArea(t, 1))).toBe(t.solidAngle);
    expect(Math.abs(unwrap(triangleArea(t, 2)) - 2 * Math.PI)).toBeLessThanOrEqual(1e-14);
    expect(Math.abs(unwrap(trianglePerimeter(t, 1)) - (3 * Math.PI) / 2)).toBeLessThanOrEqual(1e-14);
    expect(t.orientation).toBe('counterclockwise');
    expect(t.conditioning.level).toBe('well');
  });

  it('the eight octants tile the sphere: total area 4π', () => {
    let total = 0;
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
      total += unwrap(sphericalTriangle(u([sx, 0, 0]), u([0, sy, 0]), u([0, 0, sz]))).solidAngle;
    }
    expect(Math.abs(total - 4 * Math.PI)).toBeLessThanOrEqual(1e-13);
  });

  it('reversing the vertex order flips the orientation, not the area', () => {
    const r = unwrap(sphericalTriangle(u([1, 0, 0]), u([0, 0, 1]), u([0, 1, 0])));
    expect(r.orientation).toBe('clockwise');
    expect(r.solidAngle).toBe(t.solidAngle);
  });

  it('radius validation', () => {
    for (const radius of [0, -2, NaN, Infinity]) {
      expect(errorCode(triangleArea(t, radius))).toBe('invalid-radius');
      expect(errorCode(trianglePerimeter(t, radius))).toBe('invalid-radius');
    }
  });
});

describe('random triangles (seeded property tests)', () => {
  it('solid angle and angle excess agree; both rotation invariant; angles in (0, π); area in (0, 2π)', () => {
    const next = rng(123456);
    let checked = 0;
    for (let i = 0; i < 1500; i += 1) {
      const [a, b, c] = [randomUnit(next), randomUnit(next), randomUnit(next)];
      const result = sphericalTriangle(a, b, c);
      if (!result.ok) continue;
      const t = result.value;
      checked += 1;
      expect(t.excessDiscrepancy).toBeLessThanOrEqual(EXCESS_CROSS_CHECK_TOLERANCE);
      expect(t.solidAngle).toBeGreaterThan(0);
      expect(t.solidAngle).toBeLessThan(2 * Math.PI);
      for (const angle of t.angles) {
        expect(angle).toBeGreaterThan(0);
        expect(angle).toBeLessThan(Math.PI);
      }
      const m = randomRotation(next);
      const r = unwrap(sphericalTriangle(rotate(m, a), rotate(m, b), rotate(m, c)));
      expect(Math.abs(r.solidAngle - t.solidAngle)).toBeLessThanOrEqual(1e-13);
      for (let k = 0; k < 3; k += 1) {
        expect(Math.abs(r.angles[k]! - t.angles[k]!)).toBeLessThanOrEqual(1e-12);
        expect(Math.abs(r.sides[k]! - t.sides[k]!)).toBeLessThanOrEqual(1e-13);
      }
      expect(r.orientation).toBe(t.orientation); // rotations are proper: no mirroring
    }
    expect(checked).toBeGreaterThan(1400);
  });

  it('the area equals the independent side-based (L\'Huilier) value', () => {
    const next = rng(5);
    for (let i = 0; i < 500; i += 1) {
      const result = sphericalTriangle(randomUnit(next), randomUnit(next), randomUnit(next));
      if (!result.ok || result.value.collinearitySine < 1e-3) continue;
      expect(Math.abs(result.value.solidAngle - lhuilier(result.value))).toBeLessThanOrEqual(1e-11);
    }
  });
});

describe('small triangles: stable area where A+B+C−π loses precision', () => {
  it('equilateral triangles from 1e-2 down to 1e-7 rad: Ω matches L\'Huilier relatively; the excess formula does not', () => {
    const center = u([0.3, -0.5, 0.8]);
    for (const size of [1e-2, 1e-4, 1e-5, 1e-6, 1e-7]) {
      const offset = rotateAbout(u([-(center[1]), center[0], 0]), size, center);
      const pts: UnitVec3[] = [0, 1, 2].map((k) => rotateAbout(center, (2 * Math.PI * k) / 3, offset));
      const t = unwrap(sphericalTriangle(pts[0]!, pts[1]!, pts[2]!));
      const reference = lhuilier(t);
      expect(Math.abs(t.solidAngle - reference) / reference).toBeLessThanOrEqual(1e-9);
      // planar approximation for an equilateral triangle with circumradius r: (3√3/4) r²
      expect(t.solidAngle / ((3 * Math.sqrt(3) * size * size) / 4)).toBeCloseTo(1, 4);
      // the excess from angles is only absolutely accurate (≈ 1e-15): fine as a cross-check, useless relatively when tiny
      expect(t.excessDiscrepancy).toBeLessThanOrEqual(EXCESS_CROSS_CHECK_TOLERANCE);
      expect(t.crossCheckPassed).toBe(true);
      expectFiniteDeep(t);
    }
  });

  it('a small but valid THIN triangle is accepted although its triple product is far below the old fixed 1e-9 threshold', () => {
    const t = unwrap(sphericalTriangle(u([1, 0, 0]), u([1, 1e-5, 0]), u([1, 5e-6, 1e-8])));
    expect(Math.abs(t.tripleProduct)).toBeLessThan(1e-12); // a fixed |det| < 1e-9 rule would reject it
    expect(t.collinearitySine).toBeGreaterThan(1e-4); // scale-free measure: clearly not collinear
    expect(t.solidAngle).toBeGreaterThan(0);
    expect(t.solidAngle).toBeCloseTo(0.5 * 1e-5 * 1e-8, 20); // ≈ planar ½·base·height
    expect(t.angles.reduce((s, a) => s + a, 0)).toBeGreaterThan(Math.PI - 1e-12);
  });
});

describe('degeneracy policy', () => {
  const x = u([1, 0, 0]);
  const y = u([0, 1, 0]);
  const z = u([0, 0, 1]);

  it('repeated and nearly repeated vertices', () => {
    expect(errorCode(sphericalTriangle(x, x, y))).toBe('repeated-vertex');
    expect(errorCode(sphericalTriangle(x, y, u([1, 5e-11, 0])))).toBe('repeated-vertex');
  });

  it('collinear vertices (one great circle) are rejected — including large, nearly coplanar sets where the region is ambiguous', () => {
    expect(errorCode(sphericalTriangle(x, y, u([-1, 1, 0])))).toBe('collinear-vertices');
    expect(errorCode(sphericalTriangle(x, u([1, 1e-3, 0]), u([1, 2e-3, 0])))).toBe('collinear-vertices'); // small, on the equator
    // three points 120° apart, 1e-14 rad above the equator: both candidate regions ≈ 2π → rejected, not guessed
    const lat = 1e-14;
    const ring = [0, 1, 2].map((k) => u([Math.cos((2 * Math.PI * k) / 3), Math.sin((2 * Math.PI * k) / 3), Math.tan(lat)]));
    const ambiguous = sphericalTriangle(ring[0]!, ring[1]!, ring[2]!);
    expect(errorCode(ambiguous)).toBe('collinear-vertices');
    if (!ambiguous.ok) expect(ambiguous.error.details?.['collinearitySine']).toBeLessThanOrEqual(COLLINEAR_SINE);
    // ... but 1e-3 rad above the equator it is a valid, nearly hemispherical triangle (area just below 2π)
    const ok = unwrap(sphericalTriangle(...([0, 1, 2].map((k) => u([Math.cos((2 * Math.PI * k) / 3), Math.sin((2 * Math.PI * k) / 3), Math.tan(1e-3)])) as [UnitVec3, UnitVec3, UnitVec3])));
    expect(ok.solidAngle).toBeGreaterThan(2 * Math.PI - 0.05);
    expect(ok.solidAngle).toBeLessThan(2 * Math.PI);
    expect(ok.excessDiscrepancy).toBeLessThanOrEqual(EXCESS_CROSS_CHECK_TOLERANCE);
  });

  it('antipodal sides are rejected; near-antipodal sides are valid but ill-conditioned', () => {
    expect(errorCode(sphericalTriangle(x, u([-1, 0, 0]), z))).toBe('antipodal-side');
    const t = unwrap(sphericalTriangle(x, u([-1, 1e-8, 0]), z));
    expect(t.conditioning.level).toBe('ill');
    expect(t.solidAngle).toBeGreaterThan(0);
    expect(t.crossCheckPassed).toBe(true);
    expectFiniteDeep(t);
  });

  it('never returns NaN for hostile near-degenerate inputs (seeded fuzz)', () => {
    const next = rng(31337);
    for (let i = 0; i < 2000; i += 1) {
      const base = randomUnit(next);
      const scaleA = Math.pow(10, -16 * next());
      const scaleB = Math.pow(10, -16 * next());
      const flipB = next() < 0.5 ? 1 : -1;
      const a = u([base[0] + scaleA * (next() - 0.5), base[1] + scaleA * (next() - 0.5), base[2]]);
      const b = u([flipB * base[0] + scaleB * (next() - 0.5), flipB * base[1], flipB * base[2] + scaleB * (next() - 0.5)]);
      const result = sphericalTriangle(base, a, b);
      if (result.ok) expectFiniteDeep(result.value);
      else expect(['repeated-vertex', 'antipodal-side', 'collinear-vertices']).toContain(result.error.code);
    }
  });
});

describe('triangle sides as arcs', () => {
  it('returns the three minor arcs; each contains its endpoints', () => {
    const t = unwrap(sphericalTriangle(u([1, 0, 0]), u([0, 1, 0]), u([0, 0, 1])));
    const sides = unwrap(triangleSides(t));
    sides.forEach((arc, k) => {
      expect(arc.isMinor).toBe(true);
      expect(Math.abs(arc.length - HALF_PI)).toBeLessThanOrEqual(8 * EPS);
      expect(isOnArc(arc, t.vertices[k]!)).toBe(true);
      expect(isOnArc(arc, t.vertices[(k + 1) % 3]!)).toBe(true);
    });
  });
});
