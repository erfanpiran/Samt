import { describe, expect, it } from 'vitest';
import {
  UNIT_NORM_TOLERANCE,
  angularSeparation,
  angularSeparationOf,
  chordLength,
  norm,
  surfaceLength,
  tangentToward,
  unitVector,
} from '../../../src/core/geometry';
import { EPS, errorCode, randomRotation, randomUnit, rng, rotate, u, unwrap } from './testUtils';

// Tolerances by conditioning:
// - exact cases (0, π/2, π) are computed from exactly representable inputs: allow a few ulps of π (≤ 4ε·π).
// - rotated inputs carry ≈ 3ε rounding per component, so separations may move by ≈ 1e-15 absolute: allow 2e-14.
const ULP_PI = 4 * EPS * Math.PI;

describe('input boundary: unit vectors', () => {
  it('normalizes finite non-zero vectors, including extreme magnitudes', () => {
    for (const v of [
      [3, 4, 12],
      [1e-300, 2e-300, 2e-300],
      [1e300, -1e300, 1e300],
      [Number.MIN_VALUE, 0, 0],
      [Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE],
    ] as const) {
      const unit = unwrap(unitVector(v));
      expect(Math.abs(norm(unit) - 1)).toBeLessThanOrEqual(UNIT_NORM_TOLERANCE);
    }
    expect(unwrap(unitVector([3, 4, 12]))).toEqual([3 / 13, 4 / 13, 12 / 13]);
  });

  it('rejects zero, non-finite and malformed input instead of producing NaN', () => {
    expect(errorCode(unitVector([0, 0, 0]))).toBe('zero-vector');
    expect(errorCode(unitVector([-0, 0, -0]))).toBe('zero-vector');
    expect(errorCode(unitVector([NaN, 0, 1]))).toBe('non-finite');
    expect(errorCode(unitVector([Infinity, 0, 1]))).toBe('non-finite');
    expect(errorCode(unitVector([1, 2]))).toBe('non-finite');
    expect(errorCode(unitVector('1,0,0'))).toBe('non-finite');
    expect(errorCode(unitVector(null))).toBe('non-finite');
  });
});

describe('angular separation atan2(|p×q|, p·q)', () => {
  it('identical → 0, orthogonal → π/2, antipodal → π', () => {
    const x = u([1, 0, 0]);
    expect(angularSeparation(x, x)).toBe(0);
    expect(Math.abs(angularSeparation(x, u([0, 1, 0])) - Math.PI / 2)).toBeLessThanOrEqual(ULP_PI);
    expect(Math.abs(angularSeparation(x, u([0, 0, -1])) - Math.PI / 2)).toBeLessThanOrEqual(ULP_PI);
    expect(Math.abs(angularSeparation(x, u([-1, 0, 0])) - Math.PI)).toBeLessThanOrEqual(ULP_PI);
    const r = u([0.3, -0.4, 0.5]);
    expect(Math.abs(angularSeparation(r, u([-0.3, 0.4, -0.5])) - Math.PI)).toBeLessThanOrEqual(ULP_PI);
  });

  it('keeps full RELATIVE precision for tiny angles and near the antipode', () => {
    const x = u([1, 0, 0]);
    for (const delta of [1e-3, 1e-8, 1e-12, 1e-16, 1e-200, 5e-324]) {
      // reference: the exact angle of the float input (1, δ, 0) is atan2(δ, 1)
      const tiny = angularSeparation(x, u([1, delta, 0]));
      expect(Math.abs(tiny - Math.atan2(delta, 1))).toBeLessThanOrEqual(4 * EPS * Math.atan2(delta, 1));
      const near = angularSeparation(x, u([-1, delta, 0]));
      expect(Math.abs(Math.PI - near - (Math.PI - Math.atan2(delta, -1)))).toBeLessThanOrEqual(ULP_PI);
      expect(Number.isNaN(tiny) || Number.isNaN(near)).toBe(false);
    }
  });

  it('is symmetric and invariant under random rotations (property test, seeded)', () => {
    const next = rng(20261003);
    for (let i = 0; i < 2000; i += 1) {
      const p = randomUnit(next);
      const q = randomUnit(next);
      const m = randomRotation(next);
      const theta = angularSeparation(p, q);
      expect(angularSeparation(q, p)).toBe(theta);
      expect(Math.abs(angularSeparation(rotate(m, p), rotate(m, q)) - theta)).toBeLessThanOrEqual(2e-14);
      expect(theta).toBeGreaterThanOrEqual(0);
      expect(theta).toBeLessThanOrEqual(Math.PI);
    }
  });

  it('rotation invariance also holds for tiny and near-π separations (absolute 1e-15)', () => {
    const next = rng(7);
    for (let i = 0; i < 300; i += 1) {
      const p = randomUnit(next);
      const m = randomRotation(next);
      const offset = Math.pow(10, -2 - 10 * next());
      const q = u([p[0] + offset * (next() - 0.5), p[1] + offset * (next() - 0.5), p[2] + offset * (next() - 0.5)]);
      const qa = u([-q[0], -q[1], -q[2]]);
      expect(Math.abs(angularSeparation(rotate(m, p), rotate(m, q)) - angularSeparation(p, q))).toBeLessThanOrEqual(1e-15);
      expect(Math.abs(angularSeparation(rotate(m, p), rotate(m, qa)) - angularSeparation(p, qa))).toBeLessThanOrEqual(1e-15);
    }
  });

  it('boundary version validates raw vectors', () => {
    expect(unwrap(angularSeparationOf([2, 0, 0], [0, 5, 0]))).toBeCloseTo(Math.PI / 2, 15);
    expect(errorCode(angularSeparationOf([0, 0, 0], [0, 1, 0]))).toBe('zero-vector');
    expect(errorCode(angularSeparationOf([1, 0, 0], [NaN, 1, 0]))).toBe('non-finite');
  });
});

describe('surface length vs chord', () => {
  it('surface length is R·θ and rejects invalid radii/angles', () => {
    expect(unwrap(surfaceLength(Math.PI / 2, 2))).toBe(Math.PI);
    for (const radius of [0, -1, NaN, Infinity]) expect(errorCode(surfaceLength(1, radius))).toBe('invalid-radius');
    expect(errorCode(surfaceLength(-0.1, 1))).toBe('invalid-angle');
    expect(errorCode(surfaceLength(NaN, 1))).toBe('invalid-angle');
  });

  it('the chord is a different (shorter) quantity: never the geodesic', () => {
    const theta = Math.PI / 2;
    const chord = unwrap(chordLength(theta, 1));
    expect(chord).toBeCloseTo(Math.SQRT2, 15);
    expect(chord).toBeLessThan(unwrap(surfaceLength(theta, 1)));
    expect(unwrap(chordLength(Math.PI, 1))).toBe(2);
    expect(Math.abs(unwrap(surfaceLength(Math.PI, 1)) - Math.PI)).toBe(0);
  });
});

describe('tangent toward', () => {
  it('has length sin θ and is perpendicular to the base point, also for tiny/near-π separations', () => {
    const x = u([1, 0, 0]);
    for (const delta of [1, 1e-6, 1e-12]) {
      for (const q of [u([Math.cos(delta), Math.sin(delta), 0]), u([-Math.cos(delta), Math.sin(delta), 0])]) {
        const t = tangentToward(x, q);
        // exact sine of the angle between x and the float vector q is |q_y| / |q| (|q| = 1 within 2ε);
        // comparing with Math.sin(θ) would be wrong near π, where θ itself is only known to ≈ ulp(π) ≈ 4e-16 absolutely
        expect(Math.abs(norm(t) - Math.abs(q[1]) / norm(q))).toBeLessThanOrEqual(4 * EPS * norm(t));
        expect(Math.abs(t[0])).toBeLessThanOrEqual(4 * EPS * norm(t));
        expect(t[1]).toBeGreaterThan(0); // points toward q
      }
    }
  });
});
