import { describe, expect, it } from 'vitest';
import {
  fourPartCotangentChecks,
  polarTriangleMeasures,
  solveSphericalTriangle,
} from '../../src/core/geometry/triangleSolver';
import {
  MAX_PITCH_DEG,
  anglesToQuaternion,
  applyDrag,
  clampPitchDeg,
  quaternionToCameraState,
  rotateQuaternionTrackball,
  snapAngleDeg,
} from '../../src/render/cameraMath';

const DEG = Math.PI / 180;

describe('Stage 5A camera math & modifiers', () => {
  it('unifies standard orbit pitch clamp at ±89.5°', () => {
    expect(MAX_PITCH_DEG).toBe(89.5);
    expect(clampPitchDeg(90)).toBe(89.5);
    expect(clampPitchDeg(-95)).toBe(-89.5);
    expect(clampPitchDeg(89.5)).toBe(89.5);
  });

  it('supports Ctrl fine orbit (0.2x) and Shift 15° snapping', () => {
    const base = { yawDeg: 0, pitchDeg: 0 };
    const normal = applyDrag(base, 40, -20, 800, 600, 1);
    const fine = applyDrag(base, 40, -20, 800, 600, 1, { fine: true });
    expect(Math.abs(fine.yawDeg / normal.yawDeg - 0.2)).toBeLessThan(1e-9);
    expect(Math.abs(fine.pitchDeg / normal.pitchDeg - 0.2)).toBeLessThan(1e-9);

    expect(snapAngleDeg(7)).toBe(0);
    expect(snapAngleDeg(8)).toBe(15);
    expect(snapAngleDeg(-22)).toBe(-15);
    const snapped = applyDrag(base, 65, -37, 800, 600, 1, { snap: true });
    expect(Math.abs(snapped.yawDeg % 15)).toBeLessThan(1e-9);
    expect(Math.abs(snapped.pitchDeg % 15)).toBeLessThan(1e-9);
  });

  it('passes continuously over the North Pole in quaternion trackball mode with zero gimbal flip', () => {
    const start = anglesToQuaternion(20, 75);
    const rt = quaternionToCameraState(start);
    expect(rt.yawDeg).toBeCloseTo(20, 6);
    expect(rt.pitchDeg).toBeCloseTo(75, 6);

    // Drag upward strongly across the North Pole: camera up.y must smoothly cross negative without snapping NaN.
    let q = start;
    for (let i = 0; i < 6; i += 1) {
      q = rotateQuaternionTrackball(q, 0, 45, 800, 600, 1);
    }
    const end = quaternionToCameraState(q);
    expect(Number.isFinite(end.direction[0])).toBe(true);
    expect(Number.isFinite(end.up[1])).toBe(true);
    expect(end.up[1]).toBeLessThan(0); // inverted smoothly after passing over the pole
  });
});

describe('Stage 5A Four-Part Cotangent & Polar Triangle formulas', () => {
  it('octant triangle is self-dual with zero cotangent residuals', () => {
    const res = solveSphericalTriangle({ a: 90 * DEG, b: 90 * DEG, c: 90 * DEG });
    expect(res.status).toBe('solved');
    const tri = res.solutions[0]!;
    const polar = polarTriangleMeasures(tri);
    for (const s of polar.sides) expect(s).toBeCloseTo(Math.PI / 2, 10);
    for (const a of polar.angles) expect(a).toBeCloseTo(Math.PI / 2, 10);
    expect(polar.excess).toBeCloseTo(Math.PI / 2, 10);
    expect(polar.maxDualityResidual).toBeLessThan(1e-12);

    const checks = fourPartCotangentChecks(tri);
    expect(checks).toHaveLength(6);
    for (const c of checks) expect(c.passed).toBe(true);
  });

  it('verifies all 6 Four-Part Cotangent identities and exact polar duality on a general scalene triangle', () => {
    const res = solveSphericalTriangle({ a: 52 * DEG, b: 78 * DEG, C: 64 * DEG });
    expect(res.status).toBe('solved');
    const tri = res.solutions[0]!;
    const polar = polarTriangleMeasures(tri);
    expect(polar.sides[0]).toBeCloseTo(Math.PI - tri.angles[0], 12);
    expect(polar.sides[1]).toBeCloseTo(Math.PI - tri.angles[1], 12);
    expect(polar.sides[2]).toBeCloseTo(Math.PI - tri.angles[2], 12);
    expect(polar.angles[0]).toBeCloseTo(Math.PI - tri.sides[0], 12);
    expect(polar.angles[1]).toBeCloseTo(Math.PI - tri.sides[1], 12);
    expect(polar.angles[2]).toBeCloseTo(Math.PI - tri.sides[2], 12);
    expect(polar.maxDualityResidual).toBeLessThan(1e-11);

    const checks = fourPartCotangentChecks(tri, 1e-9);
    expect(checks).toHaveLength(6);
    for (const c of checks) {
      expect(c.passed).toBe(true);
      expect(c.residual).toBeLessThan(1e-9);
    }

    // Re-solving the polar triangle reproduces the original sides/angles as dual supplements.
    const dualSolved = solveSphericalTriangle({ a: polar.sides[0], b: polar.sides[1], c: polar.sides[2] });
    expect(dualSolved.status).toBe('solved');
    const dualTri = dualSolved.solutions[0]!;
    for (let i = 0; i < 3; i += 1) {
      expect(dualTri.angles[i]!).toBeCloseTo(Math.PI - tri.sides[i]!, 8);
    }
  });
});
