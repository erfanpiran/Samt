import { describe, expect, it } from 'vitest';
import { PROJECTION_SPECS, type ProjectionId } from '../../src/core/projections/catalog';
import {
  forwardProject,
  inverseProject,
  localDistortion,
  stereographicGreatCircleParams,
  stereographicSmallCircleParams,
  wrapRad,
} from '../../src/core/projections/math';
import {
  projectLandRingsToPath,
  sampleSmallCircleLatLon,
  sampleTissotGrid,
  svgViewBox,
} from '../../src/core/projections/geometry';

const DEG = Math.PI / 180;

describe('Stage 2 pure 11-projection math engine', () => {
  it('round-trips inverse(forward(lat, lon)) within < 1e-6 rad across all 11 projections (equatorial, oblique, polar)', () => {
    const centers = [
      { centerLatRad: 0, centerLonRad: 0 },
      { centerLatRad: 35.6892 * DEG, centerLonRad: 51.389 * DEG },
      { centerLatRad: Math.PI / 2, centerLonRad: 0 },
      { centerLatRad: -Math.PI / 2, centerLonRad: 20 * DEG },
    ];
    const samples = [
      [0, 0],
      [15, 20],
      [-20, -30],
      [35, 50],
      [40, 10],
      [-33, 18],
      [60, -100],
    ] as const;

    for (const spec of PROJECTION_SPECS) {
      for (const center of centers) {
        const opts = spec.supportsObliqueCenter ? center : { centerLonRad: center.centerLonRad };
        let tested = 0;
        for (const [latDeg, lonDeg] of samples) {
          const lat = latDeg * DEG;
          const lon = lonDeg * DEG;
          const fwd = forwardProject(spec.id, lat, lon, opts);
          if (!fwd.visible) continue;
          const inv = inverseProject(spec.id, fwd.x, fwd.y, opts);
          expect(inv, `${spec.id} (${latDeg},${lonDeg}) inverse null`).not.toBeNull();
          expect(Math.abs(inv!.latRad - lat), `${spec.id} lat err`).toBeLessThan(1e-6);
          expect(Math.abs(wrapRad(inv!.lonRad - lon)), `${spec.id} lon err`).toBeLessThan(1e-6);
          tested += 1;
        }
        expect(tested, `${spec.id} tested count`).toBeGreaterThan(0);
      }
    }
  });

  it('preserves local area (|det J| / cos φ = const) for all 5 equal-area projections', () => {
    const equalArea: ProjectionId[] = ['lambert-cylindrical', 'lambert-azimuthal', 'mollweide', 'hammer-aitoff', 'sinusoidal'];
    const pts = [
      [0, 0],
      [20, 40],
      [-35, -70],
      [55, 110],
      [-60, 15],
    ] as const;

    for (const id of equalArea) {
      for (const [latDeg, lonDeg] of pts) {
        const d = localDistortion(id, latDeg * DEG, lonDeg * DEG, {});
        expect(d, `${id} distortion null`).not.toBeNull();
        expect(d!.areaScale, `${id} (${latDeg},${lonDeg}) areaScale`).toBeCloseTo(1, 3);
      }
    }
  });

  it('preserves conformality (orthogonal tangents, equal local scale) for Mercator and Stereographic', () => {
    const testPts = [
      [0, 0],
      [30, 25],
      [-45, -60],
      [60, 40],
    ] as const;
    for (const cfg of [
      { id: 'mercator' as const, opts: {} },
      { id: 'stereographic' as const, opts: { planeOffsetD: 0 } },
      { id: 'stereographic' as const, opts: { planeOffsetD: -1 } },
    ]) {
      for (const [latDeg, lonDeg] of testPts) {
        const d = localDistortion(cfg.id, latDeg * DEG, lonDeg * DEG, cfg.opts);
        expect(d).not.toBeNull();
        expect(d!.angleErrorDeg, `${cfg.id} angle error`).toBeLessThan(0.05);
        expect(Math.abs(d!.scaleEast - d!.scaleNorth) / d!.scaleEast, `${cfg.id} scale ratio`).toBeLessThan(1e-3);
      }
    }
    // Mercator area grows as sec²φ (at φ = 60°, sec²(60°) = 4).
    const m60 = localDistortion('mercator', 60 * DEG, 0, {});
    expect(m60!.areaScale).toBeCloseTo(4, 2);
  });

  it('maps great circles to straight lines in Gnomonic and circles to PDF r₀/D circles in Stereographic', () => {
    // Gnomonic collinearity: oblique great circle (pole at 45°N, 10°E → passes ~35° from center 10°S, 15°E).
    const gc = sampleSmallCircleLatLon(45, 10, 90, 90);
    const gnomPts = gc
      .map((p) => forwardProject('gnomonic', p.latDeg * DEG, p.lonDeg * DEG, { centerLatRad: -10 * DEG, centerLonRad: 15 * DEG }))
      .filter((p) => p.visible);
    expect(gnomPts.length).toBeGreaterThan(8);
    const p0 = gnomPts[0]!;
    const pN = gnomPts[gnomPts.length - 1]!;
    const baseLen = Math.hypot(pN.x - p0.x, pN.y - p0.y);
    for (const p of gnomPts) {
      const dist = Math.abs((pN.x - p0.x) * (p.y - p0.y) - (pN.y - p0.y) * (p.x - p0.x)) / baseLen;
      expect(dist).toBeLessThan(1e-9);
    }

    // Stereographic circle-to-circle theorem (درسنامه تسطیح.pdf p. 19):
    // Center at North Pole (90°, 0°), small circle centered at colatitude α₀ = 40° (lat 50°), radius γ = 30°.
    for (const d of [0, -1]) {
      const { r0, D } = stereographicSmallCircleParams(40 * DEG, 30 * DEG, d);
      const circle = sampleSmallCircleLatLon(50, 0, 30, 48);
      for (const pt of circle) {
        const p = forwardProject('stereographic', pt.latDeg * DEG, pt.lonDeg * DEG, { centerLatRad: Math.PI / 2, centerLonRad: 0, planeOffsetD: d });
        expect(p.visible).toBe(true);
        // Center meridian λ = 0 points along −y in polar north projection, so center is (0, -r0).
        const rad = Math.hypot(p.x - 0, p.y + r0);
        expect(rad).toBeCloseTo(D, 6);
      }
      const gcParams = stereographicGreatCircleParams(40 * DEG, d);
      expect(gcParams.r0).toBeCloseTo((2 + d) * Math.tan(40 * DEG), 8);
      expect(gcParams.D).toBeCloseTo((2 + d) / Math.cos(40 * DEG), 8);
    }
  });

  it('keeps default equirectangular SVG viewBox at [-180,-90,360,180] and splits antimeridian/horizon seams cleanly', () => {
    expect(svgViewBox('equirectangular', { centerLatRad: 0, centerLonRad: 0 })).toEqual({ x: -180, y: -90, width: 360, height: 180 });
    expect(sampleTissotGrid(7.5, 30, 30).length).toBe(60);
    // Seam-crossing polygon must emit multiple 'M' subpaths rather than drawing a streak across the map.
    const seamRing = [175, 10, -175, 10, -175, 20, 175, 20];
    const d = projectLandRingsToPath('mollweide', [seamRing], {});
    expect((d.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});
