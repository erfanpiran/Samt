import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PITCH_DEG,
  DEFAULT_YAW_DEG,
  FIT_HALF_EXTENT,
  MAX_PIXEL_RATIO,
  MAX_PITCH_DEG,
  MAX_ZOOM,
  MIN_ZOOM,
  applyDrag,
  applyWheel,
  cameraDirection,
  cappedPixelRatio,
  clampZoom,
  frustumHalfExtents,
  pixelsPerUnit,
  sphereRadiusPixels,
  wrapDegrees,
} from '../../src/render/cameraMath';

describe('frustum and aspect', () => {
  it('has square pixels for every window shape, so the sphere stays round', () => {
    for (const [w, h] of [
      [1000, 700],
      [1600, 500],
      [500, 1600],
      [640, 640],
      [1, 1],
    ] as const) {
      const { halfWidth, halfHeight } = frustumHalfExtents(w, h);
      // world units per pixel horizontally == vertically
      expect(halfWidth / w).toBeCloseTo(halfHeight / h, 12);
    }
  });

  it('always fits the sphere with margin into the smaller dimension', () => {
    const wide = frustumHalfExtents(1600, 800);
    expect(wide.halfHeight).toBeCloseTo(FIT_HALF_EXTENT, 12);
    const tall = frustumHalfExtents(800, 1600);
    expect(tall.halfWidth).toBeCloseTo(FIT_HALF_EXTENT, 12);
    expect(sphereRadiusPixels(1600, 800, 1)).toBeLessThan(400);
    expect(sphereRadiusPixels(1600, 800, 1)).toBeGreaterThan(300);
  });

  it('survives degenerate sizes', () => {
    expect(Number.isFinite(frustumHalfExtents(0, 0).halfWidth)).toBe(true);
    expect(pixelsPerUnit(0, 0, 1)).toBeGreaterThan(0);
  });
});

describe('zoom', () => {
  it('is bounded', () => {
    expect(clampZoom(1000)).toBe(MAX_ZOOM);
    expect(clampZoom(0)).toBe(MIN_ZOOM);
    expect(clampZoom(Number.NaN)).toBe(1);
    let zoom = 1;
    for (let i = 0; i < 500; i += 1) zoom = applyWheel(zoom, -120);
    expect(zoom).toBe(MAX_ZOOM);
    for (let i = 0; i < 500; i += 1) zoom = applyWheel(zoom, 120);
    expect(zoom).toBe(MIN_ZOOM);
  });

  it('zooms in for negative wheel delta and out for positive', () => {
    expect(applyWheel(1, -100)).toBeGreaterThan(1);
    expect(applyWheel(1, 100)).toBeLessThan(1);
  });
});

describe('orbit', () => {
  it('has the camera on +Z at yaw=0, pitch=0 and on +Y at the clamped pole', () => {
    const [x0, y0, z0] = cameraDirection(0, 0);
    expect([x0, y0, z0]).toEqual([0, 0, 1]);
    const [, y1] = cameraDirection(0, 1000);
    expect(y1).toBeCloseTo(Math.sin((MAX_PITCH_DEG * Math.PI) / 180), 12);
  });

  it('returns unit directions', () => {
    for (const yaw of [-170, -45, 0, 33, 179]) {
      for (const pitch of [-88, -10, 0, 25, 88]) {
        const [x, y, z] = cameraDirection(yaw, pitch);
        expect(Math.hypot(x, y, z)).toBeCloseTo(1, 12);
      }
    }
  });

  it('drag is grab-like and bounded', () => {
    const start = { yawDeg: DEFAULT_YAW_DEG, pitchDeg: DEFAULT_PITCH_DEG };
    const right = applyDrag(start, 50, 0, 1000, 700, 1);
    expect(right.yawDeg).toBeLessThan(start.yawDeg); // dragging right moves the camera left, the surface right
    const down = applyDrag(start, 0, 50, 1000, 700, 1);
    expect(down.pitchDeg).toBeGreaterThan(start.pitchDeg);
    const far = applyDrag(start, 0, 100000, 1000, 700, 1);
    expect(far.pitchDeg).toBe(MAX_PITCH_DEG);
    const wrapped = applyDrag({ yawDeg: 179, pitchDeg: 0 }, -100, 0, 1000, 700, 1);
    expect(wrapped.yawDeg).toBeGreaterThan(-180);
    expect(wrapped.yawDeg).toBeLessThanOrEqual(180);
  });

  it('1 px of drag moves the surface about 1 px: rotation slows when zoomed in', () => {
    const slow = applyDrag({ yawDeg: 0, pitchDeg: 0 }, 10, 0, 1000, 700, 4);
    const fast = applyDrag({ yawDeg: 0, pitchDeg: 0 }, 10, 0, 1000, 700, 1);
    expect(Math.abs(slow.yawDeg)).toBeLessThan(Math.abs(fast.yawDeg));
    // radians per pixel = 1 / radius in pixels
    const radius = sphereRadiusPixels(1000, 700, 1);
    expect(Math.abs(fast.yawDeg)).toBeCloseTo(((10 / radius) * 180) / Math.PI, 9);
  });

  it('wraps angles into (-180, 180]', () => {
    expect(wrapDegrees(190)).toBe(-170);
    expect(wrapDegrees(-190)).toBe(170);
    expect(wrapDegrees(180)).toBe(180);
    expect(wrapDegrees(-180)).toBe(180);
    expect(wrapDegrees(720)).toBe(0);
  });
});

describe('pixel ratio cap', () => {
  it('caps HiDPI and survives bad values', () => {
    expect(cappedPixelRatio(1)).toBe(1);
    expect(cappedPixelRatio(1.25)).toBe(1.25);
    expect(cappedPixelRatio(1.5)).toBe(1.5);
    expect(cappedPixelRatio(3)).toBe(MAX_PIXEL_RATIO);
    expect(cappedPixelRatio(0)).toBe(1);
    expect(cappedPixelRatio(Number.NaN)).toBe(1);
  });
});
