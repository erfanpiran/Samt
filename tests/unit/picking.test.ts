import { OrthographicCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cameraDirection, frustumHalfExtents } from '../../src/render/cameraMath';
import { distanceToSegment, hitTest, limbPoint, projectToScreen, screenToSphere, viewBasis } from '../../src/render/picking';

function threeCamera(yaw: number, pitch: number, zoom: number, width: number, height: number): OrthographicCamera {
  const { halfWidth, halfHeight } = frustumHalfExtents(width, height);
  const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 8);
  const [x, y, z] = cameraDirection(yaw, pitch);
  camera.position.set(x * 4, y * 4, z * 4);
  camera.up.set(0, 1, 0);
  camera.lookAt(0, 0, 0);
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  return camera;
}

describe('picking math matches the Three.js camera used for rendering', () => {
  for (const [yaw, pitch, zoom, w, h] of [
    [28, 20, 1, 1000, 700],
    [-120, -60, 2.5, 800, 900],
    [179, 87, 0.6, 1300, 500],
  ] as const) {
    it(`projection agrees with Three at yaw ${yaw}, pitch ${pitch}, zoom ${zoom}, ${w}×${h}`, () => {
      const basis = viewBasis(yaw, pitch, zoom, w, h);
      const camera = threeCamera(yaw, pitch, zoom, w, h);
      for (const p of [
        [1, 0, 0],
        [0, 1, 0],
        [0.3, -0.5, 0.81],
        [-0.6, 0.6, -0.52],
      ] as const) {
        const ours = projectToScreen(basis, p);
        const ndc = new Vector3(...p).project(camera);
        expect(ours.x).toBeCloseTo((ndc.x * 0.5 + 0.5) * w, 6);
        expect(ours.y).toBeCloseTo((-ndc.y * 0.5 + 0.5) * h, 6);
      }
    });
  }

  it('screen → sphere → screen round-trips on both hemispheres; outside the silhouette is null', () => {
    const basis = viewBasis(40, 10, 1.3, 900, 700);
    for (const [x, y] of [
      [450, 350],
      [500, 300],
      [300, 500],
    ] as const) {
      for (const side of ['front', 'back'] as const) {
        const p = screenToSphere(basis, x, y, side)!;
        expect(Math.hypot(...p)).toBeCloseTo(1, 12);
        const s = projectToScreen(basis, p);
        expect(s.x).toBeCloseTo(x, 9);
        expect(s.y).toBeCloseTo(y, 9);
        expect(Math.sign(s.depth)).toBe(side === 'front' ? 1 : -1);
      }
    }
    expect(screenToSphere(basis, 2, 2)).toBeNull();
    const limb = limbPoint(basis, 2, 2);
    expect(Math.hypot(...limb)).toBeCloseTo(1, 12);
    expect(projectToScreen(basis, limb).depth).toBeCloseTo(0, 12);
  });
});

describe('hit testing', () => {
  const basis = viewBasis(0, 0, 1, 800, 800); // camera on +Z: scene (0,0,1) is the centre
  it('constant pixel tolerance; points win over lines; the far side needs explicit opt-in', () => {
    const front = { id: 'f', position: [0, 0, 1] as const };
    const back = { id: 'b', position: [0, 0, -1] as const };
    const line = { id: 'L', points: [[-0.2, 0, 0.98], [0.2, 0, 0.98]] as const };
    const c = projectToScreen(basis, [0, 0, 1]);
    expect(hitTest(basis, c.x + 3, c.y, [front], [line], false)).toEqual({ kind: 'point', id: 'f', side: 'front' });
    expect(hitTest(basis, c.x + 30, c.y + 2, [front], [line], false)).toEqual({ kind: 'object', id: 'L' });
    expect(hitTest(basis, c.x + 30, c.y + 20, [front], [line], false)).toBeNull();
    expect(hitTest(basis, c.x, c.y, [back], [], false)).toBeNull();
    expect(hitTest(basis, c.x, c.y, [back], [], true)).toEqual({ kind: 'point', id: 'b', side: 'back' });
    expect(hitTest(basis, c.x, c.y, [back, front], [], true)).toEqual({ kind: 'point', id: 'f', side: 'front' });
  });

  it('distance to segment', () => {
    expect(distanceToSegment(0, 1, -1, 0, 1, 0)).toBe(1);
    expect(distanceToSegment(3, 0, -1, 0, 1, 0)).toBe(2);
    expect(distanceToSegment(0, 0, 2, 2, 2, 2)).toBeCloseTo(Math.SQRT2 * 2, 12);
  });
});
