import { describe, expect, it } from 'vitest';
import { EQJ_TO_SCENE, eqjToScene, eqjVectorToRaDec, sceneToEqj, type Vec3 } from '../../src/core/coordinates/displayAxes';
import { applyMatrix, orthonormalityError } from '../../src/core/coordinates/frames';
import { axisGuide, equatorGuide, hourCircleGuide, parallelGuide } from '../../src/core/coordinates/guides';

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);

describe('EQJ -> scene axis contract', () => {
  it('maps the EQJ basis to the documented scene axes', () => {
    expect(eqjToScene([1, 0, 0])).toEqual([1, 0, 0]); // RA 0h -> +X
    expect(eqjToScene([0, 0, 1])).toEqual([0, 1, 0]); // north pole -> +Y (up)
    expect(eqjToScene([0, 1, 0])).toEqual([0, 0, -1]); // RA 6h -> -Z (away from the default camera)
  });

  it('is a proper rotation: preserves handedness and lengths (no mirroring)', () => {
    const ex = eqjToScene([1, 0, 0]);
    const ey = eqjToScene([0, 1, 0]);
    const ez = eqjToScene([0, 0, 1]);
    // right-handed: ex x ey = ez
    const c = cross(ex, ey);
    expect(c[0]).toBeCloseTo(ez[0], 15);
    expect(c[1]).toBeCloseTo(ez[1], 15);
    expect(c[2]).toBeCloseTo(ez[2], 15);
    expect(norm(eqjToScene([0.36, -0.48, 0.8]))).toBeCloseTo(1, 15);
  });

  it('round-trips arbitrary vectors exactly', () => {
    const v: Vec3 = [0.12, -0.9, 0.3];
    expect(sceneToEqj(eqjToScene(v))).toEqual(v);
    expect(eqjToScene(sceneToEqj(v))).toEqual(v);
  });

  it('puts increasing RA toward screen-right for a camera on +Z looking at the origin', () => {
    // At the point facing the camera (RA 270 deg), moving to RA 0 (east) must move toward +X (right).
    const facing = eqjToScene([0, -1, 0]);
    expect(facing).toEqual([0, 0, 1]);
    const east = eqjToScene([1, 0, 0]);
    expect(dot(east, [1, 0, 0])).toBeGreaterThan(0);
  });
});

describe('eqjVectorToRaDec', () => {
  it('returns RA/Dec of the basis vectors', () => {
    expect(eqjVectorToRaDec([1, 0, 0])).toEqual({ raDeg: 0, decDeg: 0 });
    const six = eqjVectorToRaDec([0, 1, 0]);
    expect(six.raDeg).toBeCloseTo(90, 12);
    expect(six.decDeg).toBe(0);
    expect(eqjVectorToRaDec([-1, 0, 0]).raDeg).toBeCloseTo(180, 12);
    expect(eqjVectorToRaDec([0, -1, 0]).raDeg).toBeCloseTo(270, 12);
  });

  it('keeps RA in [0, 360) and Dec signed', () => {
    const { raDeg, decDeg } = eqjVectorToRaDec([Math.cos(0.1) * Math.cos(-0.5), Math.cos(0.1) * Math.sin(-0.5), -Math.sin(0.1)]);
    expect(raDeg).toBeGreaterThanOrEqual(0);
    expect(raDeg).toBeLessThan(360);
    expect(decDeg).toBeCloseTo(-(0.1 * 180) / Math.PI, 10);
  });

  it('reports RA as undefined at the poles instead of inventing a value', () => {
    expect(eqjVectorToRaDec([0, 0, 1])).toEqual({ raDeg: undefined, decDeg: 90 });
    expect(eqjVectorToRaDec([0, 0, -1])).toEqual({ raDeg: undefined, decDeg: -90 });
  });
});

describe('reference guides (display aids defined in EQJ)', () => {
  const onUnitSphere = (points: readonly Vec3[]): boolean => points.every((p) => Math.abs(norm(p) - 1) < 1e-12);

  it('equator, parallels and hour circles lie on the unit sphere and close', () => {
    for (const guide of [equatorGuide(), parallelGuide(30), parallelGuide(-60), hourCircleGuide(0), hourCircleGuide(150)]) {
      expect(onUnitSphere(guide)).toBe(true);
      const first = guide[0];
      const last = guide[guide.length - 1];
      expect(first && last && norm([first[0] - last[0], first[1] - last[1], first[2] - last[2]])).toBeLessThan(1e-12);
    }
  });

  it('equator is Dec = 0 (scene Y = 0) and parallels have constant declination', () => {
    expect(equatorGuide().every((p) => Math.abs(p[1]) < 1e-12)).toBe(true);
    const parallel = parallelGuide(30);
    for (const p of parallel) {
      expect(eqjVectorToRaDec(sceneToEqj(p)).decDeg).toBeCloseTo(30, 9);
    }
  });

  it('hour circles pass through both poles', () => {
    const circle = hourCircleGuide(40, 360);
    expect(circle.some((p) => Math.abs(p[1] - 1) < 1e-9)).toBe(true);
    expect(circle.some((p) => Math.abs(p[1] + 1) < 1e-9)).toBe(true);
  });

  it('axis guides run along the mapped EQJ axes', () => {
    const [start, end] = axisGuide('z', 1.2);
    expect(start).toEqual([0, -1.2, 0]);
    expect(end).toEqual([0, 1.2, 0]);
  });
});

describe('EQJ_TO_SCENE matrix', () => {
  it('is the same proper rotation as eqjToScene', () => {
    for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.3, -0.5, 0.81]] as Vec3[]) {
      const a = applyMatrix(EQJ_TO_SCENE, v);
      const b = eqjToScene(v);
      for (let i = 0; i < 3; i += 1) expect(a[i]).toBeCloseTo(b[i]!, 15);
    }
    expect(orthonormalityError(EQJ_TO_SCENE).determinant).toBe(1);
  });
});

