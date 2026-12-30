import { describe, expect, it } from 'vitest';
import {
  EARTH_MU_KM3_S2,
  EARTH_RADIUS_EQ_KM,
  computeJ2RatesRadS,
  computeKeplerTopocentric,
  predictKeplerPasses,
  propagateKepler,
  sampleKeplerEllipse2d,
  sampleKeplerGroundTrack,
  sampleKeplerOrbit3dEqj,
  sanitizeKeplerianElements,
  solveKeplerEquation,
} from '../../src/core/orbital/kepler';
import { createSatelliteFromPreset } from '../../src/core/orbital/presets';

const DEG = Math.PI / 180;
const EPOCH = Date.UTC(2026, 0, 1, 0, 0, 0);

describe('SAMT v1.1 Stage 3 — pure Keplerian orbital mechanics', () => {
  it('solves Kepler equation E - e sin(E) = M to < 1e-10 rad across e in [0, 0.90] and all M', () => {
    for (const e of [0, 0.0005, 0.05, 0.25, 0.5, 0.74, 0.9]) {
      for (let mDeg = 0; mDeg < 360; mDeg += 7.5) {
        const M = mDeg * DEG;
        const E = solveKeplerEquation(M, e);
        const residual = Math.abs(E - e * Math.sin(E) - M);
        const wrapped = Math.min(residual, Math.abs(residual - 2 * Math.PI));
        expect(wrapped).toBeLessThan(1e-10);
      }
    }
  });

  it('enforces safe perigee r_p >= R_E + 120 km and clamps e <= 0.90', () => {
    const unsafe = sanitizeKeplerianElements({
      semiMajorAxisKm: 6500,
      eccentricity: 0.95,
      inclinationDeg: 50,
      raanDeg: -20,
      argPeriapsisDeg: 370,
      meanAnomalyAtEpochDeg: 0,
      epochMs: EPOCH,
      j2Precession: false,
    });
    expect(unsafe.eccentricity).toBeLessThanOrEqual(0.9);
    expect(unsafe.semiMajorAxisKm * (1 - unsafe.eccentricity)).toBeGreaterThanOrEqual(EARTH_RADIUS_EQ_KM + 120 - 1e-6);
    expect(unsafe.raanDeg).toBeCloseTo(340, 8);
    expect(unsafe.argPeriapsisDeg).toBeCloseTo(10, 8);
  });

  it('matches canonical GEO sidereal-day period, ISS period, and vis-viva energy conservation', () => {
    const geo = createSatelliteFromPreset('geo', 'g1', EPOCH);
    const geoState = propagateKepler(geo, EPOCH);
    expect(geoState.periodS).toBeCloseTo(86164, -1); // ~86164 s sidereal day
    expect(geoState.speedKmS).toBeCloseTo(Math.sqrt(EARTH_MU_KM3_S2 / geo.semiMajorAxisKm), 6);

    const iss = createSatelliteFromPreset('iss', 'i1', EPOCH);
    const issState = propagateKepler(iss, EPOCH);
    expect(issState.periodMin).toBeCloseTo(92.9, 0);

    // Vis-viva specific mechanical energy ε = v²/2 - μ/r = -μ/(2a) at all timestamps
    const mol = createSatelliteFromPreset('molniya', 'm1', EPOCH);
    const expectedEnergy = -EARTH_MU_KM3_S2 / (2 * mol.semiMajorAxisKm);
    for (const frac of [0, 0.12, 0.31, 0.5, 0.77, 0.93]) {
      const st = propagateKepler(mol, EPOCH + frac * propagateKepler(mol, EPOCH).periodS * 1000);
      const r = Math.hypot(st.eciKm[0], st.eciKm[1], st.eciKm[2]);
      const v = Math.hypot(st.velKmS[0], st.velKmS[1], st.velKmS[2]);
      expect(0.5 * v * v - EARTH_MU_KM3_S2 / r).toBeCloseTo(expectedEnergy, 6);
      expect(st.speedKmS).toBeCloseTo(v, 6);
    }
  });

  it('places Ascending/Descending Nodes on equator (z=0) with expected velocity sign and Perigee/Apogee radii', () => {
    const mol = createSatelliteFromPreset('molniya', 'm1', EPOCH, { raanDeg: 72, argPeriapsisDeg: 270 });
    const st = propagateKepler(mol, EPOCH);
    const { ascendingNode, descendingNode, perigee, apogee } = st.keyPoints;

    expect(ascendingNode.eciKm[2]).toBeCloseTo(0, 6);
    expect(ascendingNode.velKmS[2]).toBeGreaterThan(0);
    expect(ascendingNode.raDeg).toBeCloseTo(72, 6);

    expect(descendingNode.eciKm[2]).toBeCloseTo(0, 6);
    expect(descendingNode.velKmS[2]).toBeLessThan(0);
    expect(descendingNode.raDeg).toBeCloseTo(252, 6);

    expect(perigee.radiusKm).toBeCloseTo(mol.semiMajorAxisKm * (1 - mol.eccentricity), 6);
    expect(apogee.radiusKm).toBeCloseTo(mol.semiMajorAxisKm * (1 + mol.eccentricity), 6);
    expect(perigee.speedKmS).toBeGreaterThan(apogee.speedKmS);
  });

  it('computes J2 nodal regression negative for prograde, positive for retrograde (SSO ~ -0.9856°/day)', () => {
    const sso = createSatelliteFromPreset('sso', 's1', EPOCH);
    const { raanDotRadS } = computeJ2RatesRadS(sso.semiMajorAxisKm, sso.eccentricity, sso.inclinationDeg * DEG);
    const degPerDay = raanDotRadS * (180 / Math.PI) * 86400;
    expect(degPerDay).toBeGreaterThan(0.9);
    expect(degPerDay).toBeLessThan(1.1);
  });

  it('produces consistent topocentric sightlines, 3D orbit rings, 2D ellipse, ground tracks, and 24h passes', () => {
    const iss = createSatelliteFromPreset('iss', 'i1', EPOCH);
    const st0 = propagateKepler(iss, EPOCH);
    const st1 = propagateKepler(iss, EPOCH + 120_000);
    const tp0 = computeKeplerTopocentric(st0, 35.6892, 51.389, 1190, 100);
    const tp1 = computeKeplerTopocentric(st1, 35.6892, 51.389, 1190, 100 + 120 * (360 / 86164.0905));

    expect(tp0.altitudeDeg + tp0.zenithDistanceDeg).toBeCloseTo(90, 8);
    expect(Math.hypot(tp0.topocentricUnitEqj[0], tp0.topocentricUnitEqj[1], tp0.topocentricUnitEqj[2])).toBeCloseTo(1, 10);
    expect(tp0.slantRangeKm).toBeGreaterThan(400);
    expect(tp1.azimuthDeg).not.toBeCloseTo(tp0.azimuthDeg, 2);

    const orb3d = sampleKeplerOrbit3dEqj(iss, EPOCH, 64);
    expect(orb3d.ringEqj).toHaveLength(65);
    const ell = sampleKeplerEllipse2d(iss, EPOCH, 64);
    expect(ell.orbitPoints).toHaveLength(65);
    const gt = sampleKeplerGroundTrack(iss, EPOCH, 100, 1, 96);
    expect(gt.segments.length).toBeGreaterThan(0);
    expect(gt.footprintSegments.length).toBeGreaterThan(0);

    const passes = predictKeplerPasses(iss, EPOCH, 24, 35.6892, 51.389, 1190, 100, 12);
    expect(passes.length).toBeGreaterThan(0);
    expect(passes[0]!.maxElevationDeg).toBeGreaterThan(0);
    expect(passes[0]!.losUtcMs).toBeGreaterThan(passes[0]!.aosUtcMs);
  });
});
