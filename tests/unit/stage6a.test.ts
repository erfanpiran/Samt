import { describe, expect, it } from 'vitest';
import { buildClosedMoonOrbitCircle, closeLoopPoints, moonWaxingSign } from '../../src/core/coordinates/moonOrbit';
import { WORLD_CAPITALS } from '../../src/core/data/worldCapitals';
import { sampleGreatCirclePoints } from '../../src/core/geodesy/greatCirclePath';
import { isInsideSphericalFootprint, projectPolylineSegments } from '../../src/core/projections/geometry';
import { sampleKeplerGroundTrack } from '../../src/core/orbital/kepler';
import type { Vec3 } from '../../src/core/geometry/vector';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

describe('SAMT v1.1 Stage 6A pure core invariants', () => {
  describe('Closed 360° Moon orbit path & waxing sign', () => {
    it('closes seamlessly (0° seam gap), stays unit-length, and lies in exact orbital plane', () => {
      const inc = (28.5 * Math.PI) / 180;
      const rNow: Vec3 = [1, 0, 0];
      const dTheta = (3.3 * Math.PI) / 180; // ~6h lunar motion
      const rLater: Vec3 = [Math.cos(dTheta), Math.sin(dTheta) * Math.cos(inc), Math.sin(dTheta) * Math.sin(inc)];

      const pts = buildClosedMoonOrbitCircle(rNow, rLater, 180);
      expect(pts.length).toBe(181);
      const first = pts[0]!;
      const last = pts[pts.length - 1]!;
      expect(Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2])).toBeCloseTo(0, 12);

      // Orbit plane normal from rNow × rLater
      const rawN = cross(rNow, rLater);
      const nLen = norm(rawN);
      const normal: Vec3 = [rawN[0] / nLen, rawN[1] / nLen, rawN[2] / nLen];

      for (const p of pts) {
        expect(norm(p)).toBeCloseTo(1, 9);
        expect(Math.abs(dot(p, normal))).toBeLessThan(1e-9);
      }
      // Live Moon sits exactly at pts[0]
      expect(Math.hypot(first[0] - rNow[0], first[1] - rNow[1], first[2] - rNow[2])).toBeLessThan(1e-9);
    });

    it('handles collinear degenerate fallback cleanly without NaN', () => {
      const pts = buildClosedMoonOrbitCircle([0, 0, 1], [0, 0, 1], 72);
      expect(pts.length).toBe(73);
      for (const p of pts) {
        expect(Number.isFinite(norm(p))).toBe(true);
        expect(norm(p)).toBeCloseTo(1, 9);
      }
      expect(pts[0]).toEqual(pts[pts.length - 1]);
    });

    it('closeLoopPoints closes open loops and preserves already-closed loops', () => {
      const open: Vec3[] = [
        [1, 0, 0],
        [0, 1, 0],
        [-1, 0, 0],
      ];
      const closed = closeLoopPoints(open);
      expect(closed.length).toBe(4);
      expect(closed[3]).toEqual(closed[0]);
      expect(closeLoopPoints(closed).length).toBe(4);
    });

    it('moonWaxingSign distinguishes waxing (+1) from waning (-1)', () => {
      const sun: Vec3 = [1, 0, 0];
      const firstQuarter: Vec3 = [0, 1, 0];
      const lastQuarter: Vec3 = [0, -1, 0];
      expect(moonWaxingSign(sun, firstQuarter)).toBe(1);
      expect(moonWaxingSign(sun, lastQuarter)).toBe(-1);
    });
  });

  describe('Spherical footprint mask & Great Circle SLERP boundary splitting', () => {
    it('evaluates exact spherical angular distance across antimeridian and poles', () => {
      const DEG = Math.PI / 180;
      // Satellite directly over antimeridian (+178°E, 0°N), half-angle 15°
      expect(isInsideSphericalFootprint(0, -178 * DEG, 0, 178 * DEG, 15 * DEG)).toBe(true);
      expect(isInsideSphericalFootprint(0, -160 * DEG, 0, 178 * DEG, 15 * DEG)).toBe(false);
      // Polar satellite at +88°N, 0°E
      expect(isInsideSphericalFootprint(86 * DEG, 180 * DEG, 88 * DEG, 0, 10 * DEG)).toBe(true);
      expect(isInsideSphericalFootprint(60 * DEG, 0, 88 * DEG, 0, 10 * DEG)).toBe(false);
    });

    it('samples dense 200-pt SLERP great circle and splits antimeridian jumps cleanly', () => {
      // Tokyo -> Los Angeles across ±180° antimeridian
      const pts = sampleGreatCirclePoints({ latDeg: 35.68, lonDeg: 139.69 }, { latDeg: 34.05, lonDeg: -118.24 }, 200);
      expect(pts.length).toBe(201);
      const segs = projectPolylineSegments('equirectangular', pts, { centerLatRad: 0, centerLonRad: 0 });
      expect(segs.length).toBeGreaterThanOrEqual(2);
      for (const seg of segs) {
        for (let i = 1; i < seg.length; i += 1) {
          expect(Math.abs(seg[i]!.x - seg[i - 1]!.x)).toBeLessThan(80); // never spans 360° width
        }
      }
    });

    it('propagates Kepler ground track over >= 1.75 orbits densely by default', () => {
      const track = sampleKeplerGroundTrack(
        {
          semiMajorAxisKm: 6771,
          eccentricity: 0.0005,
          inclinationDeg: 51.64,
          raanDeg: 20,
          argPeriapsisDeg: 0,
          meanAnomalyAtEpochDeg: 0,
          epochMs: Date.UTC(2026, 0, 1),
          j2Precession: false,
        },
        Date.UTC(2026, 0, 1),
        0,
      );
      const trackPts = track.segments.reduce((acc, seg) => acc + seg.length, 0);
      const footprintPts = track.footprintSegments.reduce((acc, seg) => acc + seg.length, 0);
      expect(trackPts).toBeGreaterThanOrEqual(300);
      expect(footprintPts).toBeGreaterThanOrEqual(96);
    });
  });

  describe('World Capitals dataset integrity', () => {
    it('contains >= 60 unique capitals with valid WGS-84 coordinates and bilingual names', () => {
      expect(WORLD_CAPITALS.length).toBeGreaterThanOrEqual(60);
      const ids = new Set<string>();
      for (const cap of WORLD_CAPITALS) {
        expect(ids.has(cap.id), `duplicate id ${cap.id}`).toBe(false);
        ids.add(cap.id);
        expect(cap.nameEn.trim().length).toBeGreaterThan(0);
        expect(cap.nameFa.trim().length).toBeGreaterThan(0);
        expect(cap.countryEn.trim().length).toBeGreaterThan(0);
        expect(Number.isFinite(cap.latDeg) && cap.latDeg >= -90 && cap.latDeg <= 90).toBe(true);
        expect(Number.isFinite(cap.lonDeg) && cap.lonDeg >= -180 && cap.lonDeg <= 180).toBe(true);
        expect(Number.isFinite(cap.elevationM) && cap.elevationM >= -500 && cap.elevationM <= 6000).toBe(true);
      }
      expect(ids.has('tehran')).toBe(true);
      expect(ids.has('tokyo')).toBe(true);
      expect(ids.has('london')).toBe(true);
    });
  });
});
