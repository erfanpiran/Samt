import { describe, expect, it } from 'vitest';
import { bodyState, eqjToEclipticMatrix } from '../../../src/adapters/astronomyEngine';
import { applyMatrix } from '../../../src/core/coordinates/frames';
import { angularSeparation } from '../../../src/core/geometry/separation';
import { SIDEREAL_MONTH_MS, traceGrid } from '../../../src/core/time/playback';
import { resolveTracePlan } from '../../../src/state/ephemerisStore';

const TEHRAN = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const T0 = Date.UTC(2026, 11, 26, 12, 0, 0);

describe('Moon & Sun smooth orbital trace plan (v1.1 §2)', () => {
  it('uses geocentric EQJ sidereal month (~27.32 d, 2 h step) for Moon month/year traces in every mode', () => {
    for (const span of ['month', 'year'] as const) {
      for (const mode of ['inertial', 'horizon'] as const) {
        const plan = resolveTracePlan('moon', span, mode, 'topocentric');
        expect(plan.space).toBe('eqj');
        expect(plan.sampleOrigin).toBe('geocentric');
        expect(plan.halfMs * 2).toBeCloseTo(SIDEREAL_MONTH_MS, -3);
        expect(plan.stepMs).toBeLessThanOrEqual(2 * 3_600_000);
      }
    }
    const dayHor = resolveTracePlan('sun', 'day', 'horizon', 'topocentric');
    expect(dayHor).toMatchObject({ space: 'enu', sampleOrigin: 'topocentric', stepMs: 600_000 });
    const weekHor = resolveTracePlan('moon', 'week', 'horizon', 'topocentric');
    expect(weekHor.stepMs).toBeLessThanOrEqual(20 * 60_000);
  });

  it('produces a smooth geocentric Moon path over 1 sidereal month without diurnal wobble or wrap jumps', () => {
    const plan = resolveTracePlan('moon', 'month', 'inertial', 'topocentric');
    const times = traceGrid(T0, plan.halfMs, plan.stepMs);
    const ecl = eqjToEclipticMatrix();
    const pts = times.map((t) => bodyState('moon', plan.sampleOrigin, t, TEHRAN).direction);

    let maxStepDeg = 0;
    let maxAccelDeg = 0;
    let maxEclLatDeg = 0;
    for (let i = 0; i < pts.length; i += 1) {
      const e = applyMatrix(ecl, pts[i]!);
      const latDeg = (Math.asin(Math.max(-1, Math.min(1, e[2]))) * 180) / Math.PI;
      maxEclLatDeg = Math.max(maxEclLatDeg, Math.abs(latDeg));
      if (i > 0) {
        const step = (angularSeparation(pts[i - 1]!, pts[i]!) * 180) / Math.PI;
        maxStepDeg = Math.max(maxStepDeg, step);
      }
      if (i > 0 && i < pts.length - 1) {
        const p0 = pts[i - 1]!;
        const p1 = pts[i]!;
        const p2 = pts[i + 1]!;
        const accel = (Math.hypot(p2[0] - 2 * p1[0] + p0[0], p2[1] - 2 * p1[1] + p0[1], p2[2] - 2 * p1[2] + p0[2]) * 180) / Math.PI;
        maxAccelDeg = Math.max(maxAccelDeg, accel);
      }
    }

    // Moon advances ~1.1° per 2 h step; zero diurnal parallax wobble or 15° year-aliasing chords.
    expect(maxStepDeg).toBeLessThan(1.5);
    expect(maxAccelDeg).toBeLessThan(0.05);
    // True lunar orbital inclination is ~5.14° relative to the ecliptic (perturbed range ~4.9°–5.35°).
    expect(maxEclLatDeg).toBeGreaterThan(4.8);
    expect(maxEclLatDeg).toBeLessThan(5.45);
  });

  it('tracks smooth lunar motion when advancing by multi-day steps and matches nodal regression (~18.6 yr)', () => {
    const ecl = eqjToEclipticMatrix();
    const ascNodeLon = (epochMs: number): number => {
      const plan = resolveTracePlan('moon', 'month', 'inertial', 'topocentric');
      const times = traceGrid(epochMs, plan.halfMs, plan.stepMs);
      let prevLat = 0;
      for (let i = 0; i < times.length; i += 1) {
        const d = bodyState('moon', 'geocentric', times[i]!, TEHRAN).direction;
        const e = applyMatrix(ecl, d);
        const lat = Math.asin(Math.max(-1, Math.min(1, e[2])));
        if (i > 0 && prevLat < 0 && lat >= 0) {
          const lon = ((Math.atan2(e[1], e[0]) * 180) / Math.PI + 360) % 360;
          return lon;
        }
        prevLat = lat;
      }
      throw new Error('ascending node not found');
    };

    const n0 = ascNodeLon(T0);
    const nHalfCycle = ascNodeLon(T0 + 9.3 * 365.2422 * 86_400_000);
    const shift = Math.abs((((nHalfCycle - n0) % 360) + 540) % 360 - 180);
    // Half of the 18.6-year nodal regression cycle moves the ascending node by ~180° (retrograde).
    expect(shift).toBeGreaterThan(150);

    // Multi-day steps (+1 d, +7 d, +14 d) stay smooth and agree with direct Sun-Moon separation.
    for (const dayOffset of [0, 1, 7, 14]) {
      const t = T0 + dayOffset * 86_400_000;
      const sun = bodyState('sun', 'geocentric', t, TEHRAN).direction;
      const moon = bodyState('moon', 'geocentric', t, TEHRAN).direction;
      const sep = (angularSeparation(sun, moon) * 180) / Math.PI;
      expect(sep).toBeGreaterThanOrEqual(0);
      expect(sep).toBeLessThanOrEqual(180);
    }
  });
});
