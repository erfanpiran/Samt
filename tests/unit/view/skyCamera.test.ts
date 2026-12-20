import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createObserverFrames } from '../../../src/adapters/astronomyEngine';
import { anglesToVector, applyMatrix, vectorToAngles } from '../../../src/core/coordinates/frames';
import { buildReferenceSet } from '../../../src/core/coordinates/referenceGuides';
import type { Vec3 } from '../../../src/core/geometry/vector';
import {
  CONE_LIMITS_DEG,
  FOV_LIMITS_DEG,
  aboveHorizon,
  angleBetween,
  cameraBasis,
  classifyDirection,
  coneBoundary,
  coneTest,
  dragPointing,
  fieldOfView,
  frustumBoundary,
  frustumCorners,
  frustumTest,
  normalizeAzimuth,
  pointingFromEnu,
  pointingToEnu,
  projectToViewport,
  skyCamera,
  toCamera,
  viewportToEnu,
  type SkyPointing,
} from '../../../src/core/view/skyCamera';
import { configurePerspective } from '../../../src/render/firstPersonCamera';

const DEG = Math.PI / 180;
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const close = (a: Vec3, b: Vec3, tol = 1e-12): void => {
  for (let i = 0; i < 3; i += 1) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(tol);
};
const E: Vec3 = [1, 0, 0];
const N: Vec3 = [0, 1, 0];
const U: Vec3 = [0, 0, 1];

const POINTINGS: SkyPointing[] = [];
for (const alt of [-90, -89.9999, -45, -10, 0, 0.5, 30, 60, 89.9999, 90]) for (const az of [0, 37, 90, 180, 270, 359.5]) POINTINGS.push({ azimuthDeg: az, altitudeDeg: alt });

describe('camera basis on the observer ENU frame', () => {
  it('is orthonormal and a proper rotation (r, u, −f) for every pointing, including the exact zenith and nadir', () => {
    for (const p of POINTINGS) {
      const { forward: f, right: r, up: u } = cameraBasis(p);
      for (const v of [f, r, u]) {
        expect(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2])).toBe(true);
        expect(Math.abs(Math.hypot(...v) - 1)).toBeLessThan(1e-15);
      }
      expect(Math.abs(dot(f, r))).toBeLessThan(1e-15);
      expect(Math.abs(dot(f, u))).toBeLessThan(1e-15);
      expect(Math.abs(dot(r, u))).toBeLessThan(1e-15);
      close(cross(r, u), [-f[0], -f[1], -f[2]], 1e-15); // right-handed camera frame, no mirroring
      close(f, pointingToEnu(p), 1e-15);
    }
  });

  it('agrees with the P04 horizon convention: facing N the right hand is E; facing E it is S; facing S, W; facing W, N', () => {
    const cases: [number, Vec3, Vec3][] = [
      [0, N, E],
      [90, E, [0, -1, 0]],
      [180, [0, -1, 0], [-1, 0, 0]],
      [270, [-1, 0, 0], N],
    ];
    for (const [az, forward, right] of cases) {
      const b = cameraBasis({ azimuthDeg: az, altitudeDeg: 0 });
      close(b.forward, forward);
      close(b.right, right);
      close(b.up, U);
      // the same direction from the P04 angle convention (azimuth N→E, altitude)
      close(anglesToVector('horizontal', az, 0), forward, 1e-15);
    }
  });

  it('is deterministic at the zenith/nadir: forward = ±Up, the heading orients the image, and it is continuous', () => {
    for (const az of [0, 90, 213]) {
      const z = cameraBasis({ azimuthDeg: az, altitudeDeg: 90 });
      close(z.forward, U, 1e-15);
      // facing azimuth A and tilting up past the zenith, the top of the image is the opposite horizon direction
      close(z.up, anglesToVector('horizontal', az + 180, 0), 1e-15);
      const n = cameraBasis({ azimuthDeg: az, altitudeDeg: -90 });
      close(n.forward, [0, 0, -1], 1e-15);
      close(n.up, anglesToVector('horizontal', az, 0), 1e-15);
      const near = cameraBasis({ azimuthDeg: az, altitudeDeg: 90 - 1e-7 });
      close(near.up, z.up, 1e-8);
      close(near.right, z.right, 1e-15);
    }
  });

  it('derives pointings from vectors and keeps the heading where azimuth is undefined', () => {
    for (const p of POINTINGS.filter((q) => Math.abs(q.altitudeDeg) < 89)) {
      const back = pointingFromEnu(pointingToEnu(p), 999);
      expect(Math.abs(back.altitudeDeg - p.altitudeDeg)).toBeLessThan(1e-10);
      const dAz = Math.abs(((back.azimuthDeg - p.azimuthDeg + 540) % 360) - 180);
      expect(dAz).toBeLessThan(1e-9);
    }
    expect(pointingFromEnu([0, 0, 1], 123)).toEqual({ azimuthDeg: 123, altitudeDeg: 90 });
    expect(pointingFromEnu([0, 0, -5], -30)).toEqual({ azimuthDeg: 330, altitudeDeg: -90 });
    expect(pointingFromEnu([0, 0, 0], 45)).toEqual({ azimuthDeg: 45, altitudeDeg: 0 });
    expect(normalizeAzimuth(-0)).toBe(0);
    expect(normalizeAzimuth(360)).toBe(0);
    expect(normalizeAzimuth(-90)).toBe(270);
    expect(skyCamera({ azimuthDeg: 10, altitudeDeg: 130 }, { axis: 'vertical', degrees: 60 }, 1).pointing.altitudeDeg).toBe(90);
  });
});

describe('rectangular perspective field of view', () => {
  it('derives the other axis from the aspect ratio: tan(h/2) = aspect · tan(v/2), the governing value fixed', () => {
    for (const aspect of [0.25, 0.5, 0.8557, 1, 1.6, 2.39, 4]) {
      for (const axis of ['horizontal', 'vertical'] as const) {
        for (const degrees of [1, 10, 60, 90, 120]) {
          const fov = fieldOfView({ axis, degrees }, aspect);
          expect(axis === 'horizontal' ? fov.horizontalDeg : fov.verticalDeg).toBe(degrees);
          const lhs = Math.tan((fov.horizontalDeg * DEG) / 2);
          const rhs = aspect * Math.tan((fov.verticalDeg * DEG) / 2);
          expect(Math.abs(lhs - rhs) / rhs).toBeLessThan(1e-12);
          expect(fov.diagonalDeg).toBeGreaterThanOrEqual(Math.max(fov.horizontalDeg, fov.verticalDeg));
          expect(fov.horizontalDeg).toBeLessThan(180);
          expect(fov.verticalDeg).toBeLessThan(180);
        }
      }
    }
    const square = fieldOfView({ axis: 'horizontal', degrees: 60 }, 1);
    expect(square.verticalDeg).toBeCloseTo(60, 12);
    // wide window, horizontal 90° → vertical 2·atan(tan45°/1.6) = 64.01°
    expect(fieldOfView({ axis: 'horizontal', degrees: 90 }, 1.6).verticalDeg).toBeCloseTo((2 * Math.atan(1 / 1.6)) / DEG, 12);
  });

  it('is bounded: governing angle clamped to [1°, 120°]; invalid aspect falls back to 1; extreme aspect stays < 180°', () => {
    expect(fieldOfView({ axis: 'vertical', degrees: 0 }, 1).verticalDeg).toBe(FOV_LIMITS_DEG.min);
    expect(fieldOfView({ axis: 'vertical', degrees: 500 }, 1).verticalDeg).toBe(FOV_LIMITS_DEG.max);
    expect(fieldOfView({ axis: 'vertical', degrees: Number.NaN }, 1).verticalDeg).toBe(60);
    expect(fieldOfView({ axis: 'vertical', degrees: 60 }, 0).aspect).toBe(1);
    expect(fieldOfView({ axis: 'vertical', degrees: 60 }, Number.NaN).aspect).toBe(1);
    const extreme = fieldOfView({ axis: 'vertical', degrees: 120 }, 100);
    expect(extreme.horizontalDeg).toBeLessThan(180);
    expect(Number.isFinite(extreme.tanHalfH)).toBe(true);
  });

  it('updates the derived axis on resize and leaves the pointing alone', () => {
    const p: SkyPointing = { azimuthDeg: 200, altitudeDeg: 15 };
    const wide = skyCamera(p, { axis: 'vertical', degrees: 50 }, 2);
    const tall = skyCamera(p, { axis: 'vertical', degrees: 50 }, 0.5);
    expect(wide.fov.verticalDeg).toBe(50);
    expect(tall.fov.verticalDeg).toBe(50);
    expect(wide.fov.horizontalDeg).toBeGreaterThan(tall.fov.horizontalDeg);
    expect(wide.pointing).toEqual(tall.pointing);
    expect(wide.basis).toEqual(tall.basis);
  });

  it('frustum inclusion uses the four side planes: edges inside, just beyond outside, behind the eye never inside', () => {
    const cam = skyCamera({ azimuthDeg: 135, altitudeDeg: 25 }, { axis: 'horizontal', degrees: 80 }, 1.5);
    const W = 1200;
    const H = 800;
    const centre = viewportToEnu(cam, W / 2, H / 2, W, H);
    close(centre, cam.basis.forward, 1e-15);
    for (const [px, py] of [
      [0, H / 2],
      [W, H / 2],
      [W / 2, 0],
      [W / 2, H],
      [0, 0],
      [W, H],
    ] as const) {
      const v = viewportToEnu(cam, px, py, W, H);
      expect(frustumTest(cam, v).inside).toBe(true);
      const p = projectToViewport(cam, v, W, H)!;
      expect(Math.abs(p.x - px)).toBeLessThan(1e-9);
      expect(Math.abs(p.y - py)).toBeLessThan(1e-9);
    }
    // a hair outside each edge (0.001 px) → outside
    for (const [px, py] of [
      [-0.001, H / 2],
      [W + 0.001, H / 2],
      [W / 2, -0.001],
      [W / 2, H + 0.001],
    ] as const) {
      expect(frustumTest(cam, viewportToEnu(cam, px, py, W, H)).inside).toBe(false);
    }
    // directly behind, and exactly sideways (z = 0): never inside, no image point
    const behind: Vec3 = [-cam.basis.forward[0], -cam.basis.forward[1], -cam.basis.forward[2]];
    expect(frustumTest(cam, behind).inside).toBe(false);
    expect(projectToViewport(cam, behind, W, H)).toBeNull();
    expect(frustumTest(cam, cam.basis.right).inside).toBe(false);
    expect(frustumTest(cam, cam.basis.up).inside).toBe(false);
  });

  it('the sky boundary of the rectangle is four great-circle arcs lying exactly on the side planes', () => {
    for (const [p, aspect, deg] of [
      [{ azimuthDeg: 0, altitudeDeg: 0 }, 1.6, 90],
      [{ azimuthDeg: 250, altitudeDeg: 70 }, 0.7, 40],
      [{ azimuthDeg: 30, altitudeDeg: 90 }, 1, 120],
      [{ azimuthDeg: 90, altitudeDeg: -90 }, 3, 10],
    ] as const) {
      const cam = skyCamera(p, { axis: 'horizontal', degrees: deg }, aspect);
      const boundary = frustumBoundary(cam, 16);
      expect(boundary.length).toBe(4 * 16 + 1);
      close(boundary[0]!, boundary[boundary.length - 1]!, 1e-15);
      for (const v of boundary) {
        expect(Math.abs(Math.hypot(...v) - 1)).toBeLessThan(1e-14);
        const [x, y, z] = toCamera(cam.basis, v);
        expect(z).toBeGreaterThan(0);
        const onVerticalSide = Math.abs(Math.abs(x / z) - cam.fov.tanHalfH) < 1e-10 * cam.fov.tanHalfH && Math.abs(y / z) <= cam.fov.tanHalfV * (1 + 1e-10);
        const onHorizontalSide = Math.abs(Math.abs(y / z) - cam.fov.tanHalfV) < 1e-10 * cam.fov.tanHalfV && Math.abs(x / z) <= cam.fov.tanHalfH * (1 + 1e-10);
        expect(onVerticalSide || onHorizontalSide).toBe(true);
        expect(frustumTest(cam, v).inside).toBe(true);
      }
      // corner angular distance from the centre = half the diagonal FOV
      for (const c of frustumCorners(cam)) expect(Math.abs(angleBetween(c, cam.basis.forward) / DEG - cam.fov.diagonalDeg / 2)).toBeLessThan(1e-10);
    }
  });
});

describe('circular cone (separate from the rectangle)', () => {
  const cam = skyCamera({ azimuthDeg: 300, altitudeDeg: 40 }, { axis: 'horizontal', degrees: 90 }, 1.6);
  const atAngle = (deg: number, phi = 0.7): Vec3 => {
    const { forward: f, right: r, up: u } = cam.basis;
    const c = Math.cos(deg * DEG);
    const s = Math.sin(deg * DEG);
    return [c * f[0] + s * (Math.cos(phi) * r[0] + Math.sin(phi) * u[0]), c * f[1] + s * (Math.cos(phi) * r[1] + Math.sin(phi) * u[1]), c * f[2] + s * (Math.cos(phi) * r[2] + Math.sin(phi) * u[2])];
  };

  it('includes a direction iff its angle from the centre is ≤ θ/2 (full angle θ)', () => {
    for (const theta of [1, 30, 60, 120, 179]) {
      expect(coneTest(cam, atAngle(theta / 2 - 1e-7), theta).inside).toBe(true);
      expect(coneTest(cam, atAngle(theta / 2), theta).inside).toBe(true);
      expect(coneTest(cam, atAngle(theta / 2 + 1e-6), theta).inside).toBe(false);
      expect(coneTest(cam, atAngle(theta / 2 + 1), theta).inside).toBe(false);
    }
    // θ = 180°: the whole hemisphere in front
    expect(coneTest(cam, atAngle(89.9999), 180).inside).toBe(true);
    expect(coneTest(cam, atAngle(90.0001), 180).inside).toBe(false);
    expect(coneTest(cam, cam.basis.forward, CONE_LIMITS_DEG.min).inside).toBe(true);
    expect(coneTest(cam, atAngle(0.4), 0).inside).toBe(true); // clamped to the 1° minimum
  });

  it('is not the rectangle: corners lie outside a cone of the horizontal FOV, and a cone of the diagonal FOV covers more', () => {
    const corner = frustumCorners(cam)[0];
    expect(frustumTest(cam, corner).inside).toBe(true);
    expect(coneTest(cam, corner, cam.fov.horizontalDeg).inside).toBe(false);
    // straight up the image just beyond vFOV/2 (outside the rectangle) but inside the circumscribed cone
    const aboveTop = atAngle(cam.fov.verticalDeg / 2 + 1, Math.PI / 2);
    expect(frustumTest(cam, aboveTop).inside).toBe(false);
    expect(coneTest(cam, aboveTop, cam.fov.diagonalDeg).inside).toBe(true);
    const c = classifyDirection(cam, aboveTop, cam.fov.diagonalDeg);
    expect(c).toMatchObject({ inView: false, inCone: true });
    expect(classifyDirection(cam, aboveTop, null).inCone).toBeUndefined();
  });

  it('its sky boundary is the small circle of radius θ/2', () => {
    for (const theta of [10, 60, 180]) {
      const ring = coneBoundary(cam, theta, 64);
      expect(ring.length).toBe(65);
      for (const v of ring) expect(Math.abs(angleBetween(v, cam.basis.forward) / DEG - theta / 2)).toBeLessThan(1e-10);
    }
  });
});

describe('horizon visibility is independent of the field of view', () => {
  it('a direction below the horizon can be inside the frustum, and one above it outside', () => {
    const cam = skyCamera({ azimuthDeg: 180, altitudeDeg: 0 }, { axis: 'vertical', degrees: 60 }, 1.5);
    const below = anglesToVector('horizontal', 180, -10);
    expect(frustumTest(cam, below).inside).toBe(true);
    expect(aboveHorizon(below)).toBe(false);
    const above = anglesToVector('horizontal', 0, 10);
    expect(frustumTest(cam, above).inside).toBe(false);
    expect(aboveHorizon(above)).toBe(true);
    expect(aboveHorizon(anglesToVector('horizontal', 33, 0))).toBe(true); // on the horizon counts as visible
  });
});

describe('drag', () => {
  it('follows the pointer (drag right → view turns left/west of south; drag down → looks higher) and never flips', () => {
    const cam = skyCamera({ azimuthDeg: 180, altitudeDeg: 10 }, { axis: 'vertical', degrees: 60 }, 1.5);
    expect(dragPointing(cam, 50, 0, 600).azimuthDeg).toBeLessThan(180);
    expect(dragPointing(cam, 0, 50, 600).altitudeDeg).toBeGreaterThan(10);
    expect(dragPointing(cam, 0, 100000, 600).altitudeDeg).toBe(90);
    expect(dragPointing(cam, 0, -100000, 600).altitudeDeg).toBe(-90);
    const turned = dragPointing(skyCamera({ azimuthDeg: 1, altitudeDeg: 0 }, { axis: 'vertical', degrees: 60 }, 1), 100, 0, 600);
    expect(turned.azimuthDeg).toBeGreaterThan(300); // wraps through North
    // at the image centre one pixel is 2·tan(vFOV/2)/height radians
    const d = dragPointing(cam, 0, 1, 600);
    expect(d.altitudeDeg - 10).toBeCloseTo((2 * Math.tan(30 * DEG)) / 600 / DEG, 12);
  });
});

describe('Three.js first-person camera = core projection', () => {
  it('projects every direction to the same viewport position as core/view/skyCamera', () => {
    const W = 900;
    const H = 560;
    for (const p of POINTINGS) {
      for (const axis of ['horizontal', 'vertical'] as const) {
        const sky = skyCamera(p, { axis, degrees: 75 }, W / H);
        const camera = new PerspectiveCamera();
        configurePerspective(camera, sky);
        expect(camera.fov).toBe(sky.fov.verticalDeg);
        for (const [px, py] of [
          [W / 2, H / 2],
          [0, 0],
          [W, H],
          [123.4, 456.7],
          [W, 0],
        ] as const) {
          const v = viewportToEnu(sky, px, py, W, H);
          const ndc = new Vector3(v[0], v[1], v[2]).project(camera);
          expect(Math.abs((ndc.x * 0.5 + 0.5) * W - px)).toBeLessThan(1e-6);
          expect(Math.abs((-ndc.y * 0.5 + 0.5) * H - py)).toBeLessThan(1e-6);
        }
      }
    }
  });
});

describe('agreement with P04 frames', () => {
  it('cardinal points and horizon markers from the P04 reference set land at the image centre when pointed at', () => {
    const site = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
    const frames = createObserverFrames(Date.UTC(2026, 9, 3, 14, 16, 55), site);
    const markers = buildReferenceSet(frames, site.latitudeDeg).markers;
    const W = 800;
    const H = 600;
    for (const [id, az] of [
      ['north', 0],
      ['east', 90],
      ['south', 180],
      ['west', 270],
    ] as const) {
      const eqj = markers.find((m) => m.id === id)!.eqj;
      const enu = applyMatrix(frames.eqjToHorizontal, eqj);
      const cam = skyCamera({ azimuthDeg: az, altitudeDeg: 0 }, { axis: 'horizontal', degrees: 90 }, W / H);
      const p = projectToViewport(cam, enu, W, H)!;
      expect(Math.abs(p.x - W / 2)).toBeLessThan(1e-9);
      expect(Math.abs(p.y - H / 2)).toBeLessThan(1e-9);
      // horizon through the vertical centre: azimuth ±30° on the horizon sits on the centre row, East of N to the right
      const right = projectToViewport(cam, anglesToVector('horizontal', az + 30, 0), W, H)!;
      expect(Math.abs(right.y - H / 2)).toBeLessThan(1e-9);
      expect(right.x).toBeGreaterThan(W / 2);
    }
    const zenith = applyMatrix(frames.eqjToHorizontal, markers.find((m) => m.id === 'zenith')!.eqj);
    close(zenith, U, 1e-12);
  });

  it('a pointing derived from an EQJ direction equals its P04 horizontal angles', () => {
    const frames = createObserverFrames(Date.UTC(2024, 3, 8, 18, 18), { latitudeDeg: 23.2, longitudeDeg: -106.4, heightM: 0 });
    for (const [ra, dec] of [
      [10, 20],
      [200, -45],
      [77.7, 66.6],
    ] as const) {
      const eqj = anglesToVector('equatorial', ra, dec);
      const enu = applyMatrix(frames.eqjToHorizontal, eqj);
      const hor = vectorToAngles('horizontal', enu);
      const pointing = pointingFromEnu(enu);
      expect(Math.abs(pointing.altitudeDeg - hor.latDeg)).toBeLessThan(1e-10);
      expect(Math.abs(pointing.azimuthDeg - hor.lonDeg!)).toBeLessThan(1e-9);
    }
  });
});
