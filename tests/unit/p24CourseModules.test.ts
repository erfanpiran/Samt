import { describe, expect, it } from 'vitest';
import { almucantarCrossings, sampleAlmucantarEnu } from '../../src/core/coordinates/almucantar';
import { diurnalArc } from '../../src/core/coordinates/diurnal';
import { precessedNorthPoleEqj, PRECESSION_PERIOD_YEARS, samplePrecessionConeEqj } from '../../src/core/coordinates/precession';
import { horizontalRates, SIDEREAL_OMEGA_RAD_PER_SEC } from '../../src/core/coordinates/rates';
import { computeGreatCirclePath, DEFAULT_ROUTE_FROM, DEFAULT_ROUTE_TO, sampleGreatCirclePath } from '../../src/core/geodesy/greatCirclePath';
import {
  luneArea,
  sphericalCapArea,
  sphericalExcessFromSidesRad,
  sphericalExcessRad,
  sphericalTriangleArea,
  steradiansToSqDeg,
} from '../../src/core/geometry/sphericalArea';

describe('Stage P24 syllabus core modules (Sessions 16–20)', () => {
  it('Session 16: sphericalArea excess, L’Huilier, lune, and hemisphere cap match exact values', () => {
    const octantE = sphericalExcessRad(Math.PI / 2, Math.PI / 2, Math.PI / 2);
    expect(octantE).toBeCloseTo(Math.PI / 2, 12);
    expect(sphericalExcessFromSidesRad(Math.PI / 2, Math.PI / 2, Math.PI / 2)).toBeCloseTo(octantE, 12);
    expect(sphericalTriangleArea(octantE, 1)).toBeCloseTo(Math.PI / 2, 12);
    expect(sphericalTriangleArea(octantE, 2)).toBeCloseTo(2 * Math.PI, 12);
    expect(steradiansToSqDeg(4 * Math.PI)).toBeCloseTo(41252.96125, 4);
    expect(luneArea(Math.PI / 2, 1)).toBeCloseTo(Math.PI, 12);
    expect(sphericalCapArea(Math.PI / 2, 1)).toBeCloseTo(2 * Math.PI, 12);

    expect(() => sphericalExcessRad(Math.PI / 3, Math.PI / 3, Math.PI / 3)).toThrow(RangeError);
  });

  it('Session 17: horizontalRates signs match North/N→E Azimuth and West-positive H', () => {
    const east = horizontalRates({ phiDeg: 35.69, hDeg: 20, azDeg: 90 });
    expect(east.dhDtRadPerSec).toBeGreaterThan(0);
    expect(east.dhDtRadPerSec).toBeCloseTo(Math.cos((35.69 * Math.PI) / 180) * SIDEREAL_OMEGA_RAD_PER_SEC, 12);

    const west = horizontalRates({ phiDeg: 35.69, hDeg: 20, azDeg: 270 });
    expect(west.dhDtRadPerSec).toBeLessThan(0);
    expect(west.dhDtRadPerSec).toBeCloseTo(-east.dhDtRadPerSec, 12);

    expect(horizontalRates({ phiDeg: 35.69, hDeg: 40, azDeg: 0 }).dhDtRadPerSec).toBeCloseTo(0, 14);
    expect(horizontalRates({ phiDeg: 35.69, hDeg: 40, azDeg: 180 }).dhDtRadPerSec).toBeCloseTo(0, 14);

    // Southern upper culmination moves East → South → West, so clockwise azimuth increases (dA/dt > 0).
    expect(horizontalRates({ phiDeg: 35.69, hDeg: 60, azDeg: 180 }).dAzDtRadPerSec!).toBeGreaterThan(0);
    // Zenith singularity returns null cleanly.
    expect(horizontalRates({ phiDeg: 35.69, hDeg: 90, azDeg: 120 }).dAzDtRadPerSec).toBeNull();
  });

  it('Session 18: almucantar samples lie at constant altitude and match diurnalArc', () => {
    const pts = sampleAlmucantarEnu(30, 64);
    expect(pts.length).toBe(65);
    const sin30 = Math.sin((30 * Math.PI) / 180);
    for (const p of pts) {
      expect(Math.hypot(p[0], p[1], p[2])).toBeCloseTo(1, 12);
      expect(p[2]).toBeCloseTo(sin30, 12);
    }

    const cross = almucantarCrossings({ phiDeg: 35.69, deltaDeg: 23.44, altDeg: 30 });
    const d = diurnalArc(35.69, 23.44, 30);
    expect(cross.regime).toBe(d.regime);
    expect(cross.hourAngleDeg).toBeCloseTo(d.h0Deg, 12);
    expect(cross.eastAzimuthDeg).toBeCloseTo(d.riseAzimuthDeg!, 12);
    expect(cross.westAzimuthDeg).toBeCloseTo(d.setAzimuthDeg!, 12);
  });

  it('Session 19: precession cone reproduces J2000 NCP, full 25,772 yr period, and Vega near +13700', () => {
    const p2000 = precessedNorthPoleEqj(2000);
    expect(p2000.eqjVec[0]).toBeCloseTo(0, 12);
    expect(p2000.eqjVec[1]).toBeCloseTo(0, 12);
    expect(p2000.eqjVec[2]).toBeCloseTo(1, 12);
    expect(p2000.nearestPoleStar).toBe('Polaris');

    const pFull = precessedNorthPoleEqj(2000 + PRECESSION_PERIOD_YEARS);
    // Clamped to +15000 by design; verify un-clamped rotation matches on the cone at full 360° via samplePrecessionConeEqj.
    const cone = samplePrecessionConeEqj(128);
    expect(cone.length).toBe(129);
    expect(cone[0]![2]).toBeCloseTo(1, 12);
    expect(cone[128]![0]).toBeCloseTo(0, 12);
    expect(cone[128]![1]).toBeCloseTo(0, 12);
    expect(cone[128]![2]).toBeCloseTo(1, 12);
    expect(pFull.epochYear).toBe(15000);

    expect(precessedNorthPoleEqj(13700).nearestPoleStar).toBe('Vega');
    expect(precessedNorthPoleEqj(-2800).nearestPoleStar).toBe('Thuban');
  });

  it('Session 20: greatCirclePath computes Tehran↔Tokyo shorter than parallel and splits antimeridian safely', () => {
    const path = computeGreatCirclePath(DEFAULT_ROUTE_FROM, DEFAULT_ROUTE_TO);
    expect(path.parallelKm).not.toBeNull();
    expect(path.greatCircleKm).toBeLessThan(path.parallelKm!);
    expect(path.savedKm!).toBeGreaterThan(200);
    expect(path.vertexLatDeg).toBeGreaterThan(35.69);
    expect(path.vertexBetweenEndpoints).toBe(true);

    const antimeridian = sampleGreatCirclePath({ latDeg: 35, lonDeg: 140 }, { latDeg: 37, lonDeg: -122 }, 96);
    expect(antimeridian.length).toBe(2);
    for (const seg of antimeridian) {
      for (let i = 1; i < seg.length; i += 1) {
        expect(Math.abs(seg[i]!.lonDeg - seg[i - 1]!.lonDeg)).toBeLessThanOrEqual(180);
      }
    }

    const antipodal = sampleGreatCirclePath({ latDeg: 0, lonDeg: 0 }, { latDeg: 0, lonDeg: 180 }, 64);
    expect(antipodal.flat().every((pt) => Number.isFinite(pt.latDeg) && Number.isFinite(pt.lonDeg))).toBe(true);
  });
});
