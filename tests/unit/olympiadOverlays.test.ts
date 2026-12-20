import { describe, expect, it } from 'vitest';
import { createObserverFrames, eqjToEqdMatrix, bodyState } from '../../src/adapters/astronomyEngine';
import { buildPzxTriangleModel, frameLatitudeCircle, sampleMinorGreatArc, solarDarkBandRects, solarTerminatorPaths } from '../../src/core/coordinates/olympiadOverlays';
import { dot, normalizeKnownNonZero } from '../../src/core/geometry/vector';

describe('Stage P18 — pure Olympiad overlay geometry', () => {
  it('samples frame latitude circles on the unit sphere at exact z = sin(lat)', () => {
    const circle = frameLatitudeCircle(23.439291, 64);
    expect(circle).toHaveLength(65);
    const expectedZ = Math.sin((23.439291 * Math.PI) / 180);
    for (const p of circle) {
      expect(Math.hypot(p[0], p[1], p[2])).toBeCloseTo(1, 12);
      expect(p[2]).toBeCloseTo(expectedZ, 12);
    }
  });

  it('samples minor great-circle arcs and returns empty for coincident/antipodal pairs', () => {
    const arc = sampleMinorGreatArc(normalizeKnownNonZero([1, 0, 0]), normalizeKnownNonZero([0, 0, 1]), 24);
    expect(arc).toHaveLength(25);
    for (const p of arc) {
      expect(Math.hypot(p[0], p[1], p[2])).toBeCloseTo(1, 12);
      expect(p[1]).toBeCloseTo(0, 12);
    }
    expect(sampleMinorGreatArc(normalizeKnownNonZero([1, 0, 0]), normalizeKnownNonZero([1, 0, 0]))).toEqual([]);
    expect(sampleMinorGreatArc(normalizeKnownNonZero([1, 0, 0]), normalizeKnownNonZero([-1, 0, 0]))).toEqual([]);
  });

  it('builds consistent P–Z–X triangle obeying spherical cosine and sine rules', () => {
    const site = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
    const utcMs = Date.UTC(2026, 5, 21, 9, 0, 0);
    const frames = createObserverFrames(utcMs, site);
    const eqjToEqd = eqjToEqdMatrix(utcMs);
    const sunEqj = bodyState('sun', 'topocentric', utcMs, site).direction;

    const pzx = buildPzxTriangleModel(frames, eqjToEqd, sunEqj, site.latitudeDeg, site.heightM, 0);
    expect(pzx.pzArc.length).toBeGreaterThan(2);
    expect(pzx.pxArc.length).toBeGreaterThan(2);
    expect(pzx.zxArc.length).toBeGreaterThan(2);

    const rad = Math.PI / 180;
    const phi = pzx.phiDeg * rad;
    const dec = pzx.decDeg * rad;
    const H = pzx.hourAngleDeg * rad;
    const alt = pzx.altitudeDeg * rad;
    const sinH = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H);
    expect(Math.sin(alt)).toBeCloseTo(sinH, 6);

    if (pzx.azimuthDeg !== undefined) {
      const A = pzx.azimuthDeg * rad;
      expect(Math.sin(A) * Math.cos(alt) + Math.sin(H) * Math.cos(dec)).toBeCloseTo(0, 6);
    }

    // Arc separation PZ equals colatitude 90° - φ
    expect(Math.acos(Math.max(-1, Math.min(1, dot(pzx.pEqj, pzx.zEqj)))) / rad).toBeCloseTo(90 - site.latitudeDeg, 5);
  });

  it('computes solar terminator paths and night-side bands across equinox and solstices', () => {
    const eq = solarTerminatorPaths(0, 0, 0, 5);
    expect(eq.linePaths.length).toBeGreaterThanOrEqual(2);
    expect(eq.fillPaths.length).toBeGreaterThanOrEqual(1);

    const june = solarTerminatorPaths(23.439291, 45, 0, 4);
    expect(june.linePaths.length).toBeGreaterThanOrEqual(1);
    expect(june.fillPaths.length).toBe(1);

    const bandsNight = solarDarkBandRects(23.439291, 45, 0, 6);
    const bandsCivil = solarDarkBandRects(23.439291, 45, -6, 6);
    const bandsAstro = solarDarkBandRects(23.439291, 45, -18, 6);
    expect(bandsNight.length).toBeGreaterThan(0);
    expect(bandsCivil.length).toBeGreaterThan(0);
    expect(bandsAstro.length).toBeGreaterThan(0);
    // Strict astronomical darkness covers less area than geometric night
    expect(bandsAstro.length).toBeLessThanOrEqual(bandsNight.length);
  });
});
