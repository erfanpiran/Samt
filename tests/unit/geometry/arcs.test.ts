import { describe, expect, it } from 'vitest';
import {
  GUIDE_PLANE_TOLERANCE,
  angularSeparation,
  arcParameter,
  dot,
  greatCircleArc,
  greatCircleThrough,
  isOnArc,
  norm,
  pointAt,
  sampleArc,
  type GreatCircleArc,
} from '../../../src/core/geometry';
import { EPS, errorCode, randomUnit, rng, u, unwrap } from './testUtils';

// Sample accuracy: x(φ) = origin·cos φ + tangent·sin φ with orthonormal (origin, tangent) to ≈ 2ε, so every sample is
// on the unit sphere and in the plane to a few ε. Allow 1e-15 (≈ 4.5ε).
const SAMPLE_TOL = 1e-15;

function checkSamples(arc: GreatCircleArc, step = Math.PI / 90): void {
  const points = unwrap(sampleArc(arc, { maxStep: step }));
  expect(points.length).toBeGreaterThanOrEqual(2);
  for (const p of points) {
    expect(Math.abs(norm(p) - 1)).toBeLessThanOrEqual(SAMPLE_TOL);
    expect(Math.abs(dot(arc.normal, p))).toBeLessThanOrEqual(SAMPLE_TOL);
  }
  const first = points[0]!;
  const last = points[points.length - 1]!;
  expect(angularSeparation(u(first), arc.start)).toBeLessThanOrEqual(arc.startResidual + 1e-15);
  expect(angularSeparation(u(last), arc.end)).toBeLessThanOrEqual(arc.endResidual + 1e-15);
  // consecutive samples never exceed the step
  for (let i = 1; i < points.length; i += 1) expect(angularSeparation(u(points[i - 1]!), u(points[i]!))).toBeLessThanOrEqual(step + 1e-12);
}

describe('minor great-circle arcs', () => {
  it('x → y: length π/2, normal z, samples on the sphere and in the plane, endpoints joined', () => {
    const arc = unwrap(greatCircleArc(u([1, 0, 0]), u([0, 1, 0])));
    expect(arc.length).toBeCloseTo(Math.PI / 2, 15);
    expect(arc.isMinor).toBe(true);
    expect(arc.normal[2]).toBeCloseTo(1, 15);
    expect(arc.endResidual).toBeLessThanOrEqual(1e-15);
    checkSamples(arc);
  });

  it('random arcs (seeded): samples stay on sphere and plane; the end is reached within a few ε', () => {
    const next = rng(42);
    for (let i = 0; i < 300; i += 1) {
      const result = greatCircleArc(randomUnit(next), randomUnit(next));
      if (!result.ok) continue;
      expect(result.value.endResidual).toBeLessThanOrEqual(4e-16 * 4);
      checkSamples(result.value, Math.PI / 30);
    }
  });

  it('near-coincident endpoints: valid arc, accurate length, flagged ill-conditioned below 1e-6 rad', () => {
    const x = u([1, 0, 0]);
    for (const delta of [1e-5, 1e-7, 1e-9]) {
      const arc = unwrap(greatCircleArc(x, u([1, delta, 0])));
      expect(Math.abs(arc.length - Math.atan2(delta, 1))).toBeLessThanOrEqual(4 * EPS * delta);
      expect(arc.conditioning.level).toBe(delta < 1e-6 ? 'ill' : 'well');
      expect(arc.endResidual).toBeLessThanOrEqual(1e-15);
      checkSamples(arc);
    }
  });

  it('coincident endpoints are rejected; the threshold is 1e-10 rad', () => {
    const x = u([1, 0, 0]);
    expect(errorCode(greatCircleArc(x, x))).toBe('coincident-points');
    expect(errorCode(greatCircleArc(x, u([1, 9e-11, 0])))).toBe('coincident-points');
    expect(errorCode(greatCircleArc(x, u([1, 2e-10, 0])))).toBe('ok');
  });

  it('exactly antipodal endpoints require a guide; near-antipodal ones are accepted and flagged ill', () => {
    const x = u([1, 0, 0]);
    expect(errorCode(greatCircleArc(x, u([-1, 0, 0])))).toBe('antipodal-points');
    expect(errorCode(greatCircleArc(x, u([-1, 5e-11, 0])))).toBe('antipodal-points');
    const near = unwrap(greatCircleArc(x, u([-1, 1e-8, 0])));
    expect(near.conditioning.level).toBe('ill');
    expect(near.length).toBeLessThan(Math.PI);
    expect(near.endResidual).toBeLessThanOrEqual(1e-15); // the end is still reached accurately
    expect(near.normal[2]).toBeCloseTo(1, 12); // the arc bends through +y, the side of the end point
    checkSamples(near);
  });

  it('great circle through two points mirrors the same degeneracy rules', () => {
    const x = u([1, 0, 0]);
    expect(errorCode(greatCircleThrough(x, x))).toBe('coincident-points');
    expect(errorCode(greatCircleThrough(x, u([-1, 0, 0])))).toBe('antipodal-points');
    expect(unwrap(greatCircleThrough(x, u([0, 0, 1]))).normal).toEqual([0, -1, 0]);
  });
});

describe('guided arcs (antipodal endpoints, chosen plane, major arcs)', () => {
  const x = u([1, 0, 0]);
  const minusX = u([-1, 0, 0]);
  const z = u([0, 0, 1]);

  it('exact antipodes with a guide point: the semicircle THROUGH the guide, joining both endpoints in that plane', () => {
    for (const guide of [z, u([0, 0, -1]), u([0, 1, 1]), u([0.2, -1, 0.3])]) {
      const arc = unwrap(greatCircleArc(x, minusX, { kind: 'point', point: guide }));
      expect(Math.abs(arc.length - Math.PI)).toBeLessThanOrEqual(1e-15);
      expect(arc.startResidual).toBeLessThanOrEqual(1e-15);
      expect(arc.endResidual).toBeLessThanOrEqual(1e-15);
      expect(isOnArc(arc, guide)).toBe(true);
      checkSamples(arc);
    }
  });

  it('exact antipodes with a plane normal: counter-clockwise about the normal', () => {
    const arc = unwrap(greatCircleArc(x, minusX, { kind: 'normal', normal: z }));
    expect(arc.length).toBeCloseTo(Math.PI, 15);
    const mid = pointAt(arc, Math.PI / 2);
    expect(mid[1]).toBeCloseTo(1, 15); // x rotated +90° about z is +y
    const opposite = unwrap(greatCircleArc(x, minusX, { kind: 'normal', normal: u([0, 0, -1]) }));
    expect(pointAt(opposite, Math.PI / 2)[1]).toBeCloseTo(-1, 15);
  });

  it('near-antipodal endpoints with a guide: accepted only if the chosen plane contains both endpoints within 1e-9 rad', () => {
    const endInPlane = u([-1, 0, 3e-10]); // in the x–z plane, 3e-10 rad from the antipode
    const arc = unwrap(greatCircleArc(x, endInPlane, { kind: 'point', point: z }));
    expect(arc.endResidual).toBeLessThanOrEqual(1e-15);
    expect(Math.abs(dot(arc.normal, endInPlane))).toBeLessThanOrEqual(1e-15);
    checkSamples(arc);

    const slightlyOff = u([-1, 5e-10, 0]); // 5e-10 rad out of the x–z plane: within tolerance, residual reported
    const accepted = unwrap(greatCircleArc(x, slightlyOff, { kind: 'point', point: z }));
    expect(accepted.endResidual).toBeGreaterThan(4e-10);
    expect(accepted.endResidual).toBeLessThanOrEqual(GUIDE_PLANE_TOLERANCE);

    const off = greatCircleArc(x, u([-1, 1e-6, 0]), { kind: 'point', point: z }); // 1e-6 rad out of the plane
    expect(errorCode(off)).toBe('guide-inconsistent');
    if (!off.ok) expect(off.error.details?.['endPlaneDistance']).toBeGreaterThan(9e-7);
  });

  it('a guide can select the MAJOR arc for ordinary endpoints', () => {
    const y = u([0, 1, 0]);
    const major = unwrap(greatCircleArc(x, y, { kind: 'point', point: u([-1, -1, 0]) }));
    expect(major.isMinor).toBe(false);
    expect(major.length).toBeCloseTo((3 * Math.PI) / 2, 14);
    expect(major.endResidual).toBeLessThanOrEqual(1e-15);
    const minor = unwrap(greatCircleArc(x, y, { kind: 'point', point: u([1, 1, 0]) }));
    expect(minor.length).toBeCloseTo(Math.PI / 2, 14);
    checkSamples(major);
  });

  it('invalid guides are rejected', () => {
    expect(errorCode(greatCircleArc(x, minusX, { kind: 'point', point: x }))).toBe('guide-invalid');
    expect(errorCode(greatCircleArc(x, minusX, { kind: 'point', point: minusX }))).toBe('guide-invalid');
    expect(errorCode(greatCircleArc(x, minusX, { kind: 'normal', normal: x }))).toBe('guide-inconsistent');
  });
});

describe('arc membership and parameters', () => {
  it('distinguishes points on the full circle from points on the finite arc', () => {
    const arc = unwrap(greatCircleArc(u([1, 0, 0]), u([0, 1, 0])));
    expect(isOnArc(arc, u([1, 1, 0]))).toBe(true);
    expect(isOnArc(arc, u([-1, 1, 0]))).toBe(false); // on the circle, beyond the end
    expect(isOnArc(arc, u([1, -1, 0]))).toBe(false); // on the circle, before the start
    expect(isOnArc(arc, u([1, 1, 1e-6]))).toBe(false); // off the plane
    expect(isOnArc(arc, u([0, 1, 0]))).toBe(true);
    expect(arcParameter(arc, u([0, 1, 0]))).toBeCloseTo(Math.PI / 2, 15);
  });

  it('rejects invalid sampling parameters', () => {
    const arc = unwrap(greatCircleArc(u([1, 0, 0]), u([0, 1, 0])));
    expect(errorCode(sampleArc(arc, { maxStep: 0 }))).toBe('invalid-parameter');
    expect(errorCode(sampleArc(arc, { maxStep: NaN }))).toBe('invalid-parameter');
    expect(errorCode(sampleArc(arc, { minSegments: 0 }))).toBe('invalid-parameter');
    expect(errorCode(sampleArc(arc, { maxStep: 1e-12 }))).toBe('invalid-parameter');
  });
});
