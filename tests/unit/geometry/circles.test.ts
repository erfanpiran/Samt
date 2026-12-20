import { describe, expect, it } from 'vitest';
import {
  angularDistanceToCircle,
  canonicalSmallCircle,
  dot,
  greatCircleFromNormal,
  norm,
  orthonormalBasis,
  sampleCircle,
  smallCircle,
} from '../../../src/core/geometry';
import { errorCode, randomUnit, rng, u, unwrap } from './testUtils';

// Plane constraint n·x = cos ρ for samples x = cos ρ·n + sin ρ·(u cos t + v sin t): rounding ≈ 3ε → allow 1e-15.
const PLANE_TOL = 1e-15;

describe('small circles {x : n·x = cos ρ}', () => {
  it('samples satisfy the plane constraint and lie on the unit sphere (random poles and radii, seeded)', () => {
    const next = rng(99);
    for (let i = 0; i < 200; i += 1) {
      const pole = randomUnit(next);
      const rho = 0.01 + (Math.PI - 0.02) * next();
      const circle = unwrap(smallCircle(pole, rho));
      for (const x of unwrap(sampleCircle(circle, 64))) {
        expect(Math.abs(dot(pole, x) - Math.cos(rho))).toBeLessThanOrEqual(PLANE_TOL);
        expect(Math.abs(norm(x) - 1)).toBeLessThanOrEqual(PLANE_TOL);
        expect(Math.abs(angularDistanceToCircle(circle, u(x)))).toBeLessThanOrEqual(1e-14); // atan2-based, no acos loss
      }
    }
  });

  it('distinguishes the Euclidean centre of the plane from the angular pole', () => {
    const c = unwrap(smallCircle([0, 0, 1], Math.PI / 3));
    expect(c.pole).toEqual([0, 0, 1]);
    expect(c.euclideanCenter[2]).toBeCloseTo(0.5, 15);
    expect(norm(c.euclideanCenter)).toBeLessThan(1); // inside the sphere, not on it
    expect(c.euclideanRadius).toBeCloseTo(Math.sqrt(3) / 2, 15);
  });

  it('ρ = 0 and ρ = π are points (n and −n), ρ = π/2 is a great circle', () => {
    expect(unwrap(smallCircle([0, 0, 1], 0)).classification).toBe('point');
    expect(unwrap(smallCircle([0, 0, 1], Math.PI)).classification).toBe('point');
    expect(unwrap(sampleCircle(unwrap(smallCircle([0, 0, 1], Math.PI)), 8))).toEqual([[0, 0, -1]]);
    expect(unwrap(sampleCircle(unwrap(smallCircle([0, 0, 1], 0)), 8))).toEqual([[0, 0, 1]]);
    const great = unwrap(smallCircle([0, 0, 1], Math.PI / 2));
    expect(great.classification).toBe('great');
    expect(great.planeOffset).toBe(0);
    expect(unwrap(smallCircle([0, 0, 1], Math.PI / 2 - 1e-9)).classification).toBe('small');
    expect(unwrap(smallCircle([0, 0, 1], 1e-11)).classification).toBe('point');
    expect(unwrap(smallCircle([0, 0, 1], 1e-9)).classification).toBe('small');
  });

  it('(n, ρ) and (−n, π − ρ) are the same circle; canonical form has ρ ≤ π/2', () => {
    const c = unwrap(smallCircle([0, 0, 1], (2 * Math.PI) / 3));
    const canon = canonicalSmallCircle(c);
    expect(canon.pole[2]).toBe(-1);
    expect(canon.angularRadius).toBeCloseTo(Math.PI / 3, 15);
    for (const x of unwrap(sampleCircle(c, 16))) expect(Math.abs(dot(canon.pole, x) - Math.cos(canon.angularRadius))).toBeLessThanOrEqual(PLANE_TOL);
  });

  it('rejects invalid radii and poles', () => {
    for (const rho of [-0.1, Math.PI + 1e-9, NaN, Infinity]) expect(errorCode(smallCircle([0, 0, 1], rho))).toBe('invalid-angle');
    expect(errorCode(smallCircle([0, 0, 0], 1))).toBe('zero-vector');
    expect(errorCode(sampleCircle(unwrap(smallCircle([0, 0, 1], 1)), 2))).toBe('invalid-parameter');
  });
});

describe('great circles from a plane normal', () => {
  it('samples lie in the plane, closed polyline', () => {
    const gc = unwrap(greatCircleFromNormal([1, 2, 3]));
    const points = unwrap(sampleCircle(gc, 90));
    expect(points[0]).toEqual(points[points.length - 1]);
    for (const x of points) expect(Math.abs(dot(gc.normal, x))).toBeLessThanOrEqual(PLANE_TOL);
    expect(errorCode(greatCircleFromNormal([0, 0, 0]))).toBe('zero-vector');
  });

  it('orthonormal basis honours a start hint and is right-handed', () => {
    const n = u([0, 0, 1]);
    const [a, b] = orthonormalBasis(n, [0, 5, 7]);
    expect(a).toEqual([0, 1, 0]);
    expect(b[0]).toBeCloseTo(-1, 15); // n × a
    const [c] = orthonormalBasis(n, [0, 0, 3]); // hint parallel to n → deterministic fallback
    expect(Math.abs(dot(c, n))).toBeLessThanOrEqual(1e-16);
  });
});
