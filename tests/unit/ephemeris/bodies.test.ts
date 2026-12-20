import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BODY_PRODUCTS,
  bodyState,
  bodyStates,
  eqjToEnuMatrix,
  moonIllumination,
  refractionLiftDeg,
  sampleBodyDirections,
} from '../../../src/adapters/astronomyEngine';
import { applyMatrix, vectorToAngles } from '../../../src/core/coordinates/frames';

const DEG = 180 / Math.PI;
const sepDeg = (a: readonly number[], b: readonly number[]): number => {
  const c = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  return Math.atan2(Math.hypot(c[0]!, c[1]!, c[2]!), a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) * DEG;
};
const TEHRAN = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const CAPE_TOWN = { latitudeDeg: -33.9249, longitudeDeg: 18.4241, heightM: 10 };
const T = Date.UTC(2025, 2, 20, 18, 30);

describe('Sun and Moon states from the provider', () => {
  it('keep physical distance separate from the unit display direction', () => {
    const s = bodyStates(T, TEHRAN);
    for (const body of ['sun', 'moon'] as const) {
      for (const origin of ['geocentric', 'topocentric'] as const) {
        const st = s[body][origin];
        expect(Math.hypot(...st.direction)).toBeCloseTo(1, 14);
        expect(Math.hypot(...st.vectorAu)).toBeCloseTo(st.distanceAu, 14);
        expect(st.distanceKm).toBeCloseTo(st.distanceAu * 149597870.69098932, 3);
      }
    }
    expect(s.sun.geocentric.distanceKm).toBeGreaterThan(1.47e8);
    expect(s.sun.geocentric.distanceKm).toBeLessThan(1.53e8);
    expect(s.moon.geocentric.distanceKm).toBeGreaterThan(356_000);
    expect(s.moon.geocentric.distanceKm).toBeLessThan(407_000);
  });

  it('label their origin and the corrections actually applied', () => {
    const s = bodyStates(T, TEHRAN);
    expect(s.moon.topocentric.origin).toBe('topocentric');
    expect(s.moon.topocentric.site).toEqual(TEHRAN);
    expect(s.moon.geocentric.site).toBeNull();
    expect(BODY_PRODUCTS.sun.lightTime).toBe(true);
    expect(BODY_PRODUCTS.moon.lightTime).toBe(false);
    expect(BODY_PRODUCTS.sun.aberration || BODY_PRODUCTS.sun.refraction || BODY_PRODUCTS.moon.aberration).toBe(false);
  });

  it('true angular radii: Sun ≈ 0.27°, Moon 0.24°–0.28°', () => {
    const s = bodyStates(T, TEHRAN);
    expect(s.sun.geocentric.angularRadiusRad * DEG).toBeGreaterThan(0.26);
    expect(s.sun.geocentric.angularRadiusRad * DEG).toBeLessThan(0.273);
    expect(s.moon.topocentric.angularRadiusRad * DEG).toBeGreaterThan(0.24);
    expect(s.moon.topocentric.angularRadiusRad * DEG).toBeLessThan(0.285);
  });
});

describe('lunar parallax (geocentric vs topocentric are different data products)', () => {
  it('the Moon differs by a meaningful angle between origins, growing toward the horizon (sin p ≈ (R/d)·sin z)', () => {
    let worst = 0;
    for (let hour = 0; hour < 24; hour += 1) {
      const t = T + hour * 3600_000;
      const s = bodyStates(t, TEHRAN);
      const p = sepDeg(s.moon.geocentric.direction, s.moon.topocentric.direction);
      const geoAlt = vectorToAngles('horizontal', applyMatrix(eqjToEnuMatrix(t, TEHRAN), s.moon.geocentric.direction)).latDeg;
      const expected = Math.asin((6371 / s.moon.geocentric.distanceKm) * Math.sin((90 - geoAlt) / DEG)) * DEG;
      expect(p).toBeLessThan(1.05);
      if (Math.abs(geoAlt) < 60) expect(p).toBeGreaterThan(0.4); // |sin z| ≥ 0.5 (small near zenith and nadir)
      worst = Math.max(worst, Math.abs(p - expected));
    }
    expect(worst).toBeLessThan(0.01); // degrees: spherical-Earth estimate vs the provider's ellipsoid (geodetic vs geocentric zenith)
  });

  it('two observers see the Moon in different directions; the Sun only by arcseconds', () => {
    const a = bodyStates(T, TEHRAN);
    const b = bodyStates(T, CAPE_TOWN);
    expect(sepDeg(a.moon.topocentric.direction, b.moon.topocentric.direction)).toBeGreaterThan(0.5);
    expect(sepDeg(a.sun.topocentric.direction, b.sun.topocentric.direction) * 3600).toBeLessThan(18);
    expect(sepDeg(a.sun.geocentric.direction, a.sun.topocentric.direction) * 3600).toBeLessThan(8.9);
    expect(a.moon.geocentric.direction).toEqual(b.moon.geocentric.direction); // geocentric does not depend on the site
  });

  it('the parallax agrees with the independent DE421 references (geocentric − topocentric) to < 1″', () => {
    const fixture = JSON.parse(readFileSync(new URL('../../fixtures/sun-moon-references.json', import.meta.url), 'utf8')) as {
      samples: { timestampMs: number; latitudeDeg: number; longitudeEastDeg: number; heightM: number; bodies: { moon: Record<'geocentric' | 'topocentric', { eqj: number[] }> } }[];
    };
    for (const s of fixture.samples) {
      const site = { latitudeDeg: s.latitudeDeg, longitudeDeg: s.longitudeEastDeg, heightM: s.heightM };
      const st = bodyStates(s.timestampMs, site);
      const ours = sepDeg(st.moon.geocentric.direction, st.moon.topocentric.direction);
      const ref = sepDeg(s.bodies.moon.geocentric.eqj, s.bodies.moon.topocentric.eqj);
      expect(Math.abs(ours - ref) * 3600).toBeLessThan(1);
    }
  });
});

describe('coherent motion with time', () => {
  it('the Moon moves ≈ 0.5°/h eastward among the stars; the Sun ≈ 1°/day', () => {
    const [m0, m1] = sampleBodyDirections('moon', 'geocentric', TEHRAN, [T, T + 3600_000]);
    expect(sepDeg(m0!, m1!)).toBeGreaterThan(0.4);
    expect(sepDeg(m0!, m1!)).toBeLessThan(0.7);
    const ra0 = vectorToAngles('equatorial', m0!).lonDeg!;
    const ra1 = vectorToAngles('equatorial', m1!).lonDeg!;
    expect(((ra1 - ra0 + 540) % 360) - 180).toBeGreaterThan(0);
    const s0 = bodyState('sun', 'geocentric', T, TEHRAN).direction;
    const s1 = bodyState('sun', 'geocentric', T + 86_400_000, TEHRAN).direction;
    expect(sepDeg(s0, s1)).toBeGreaterThan(0.9);
    expect(sepDeg(s0, s1)).toBeLessThan(1.1);
  });

  it('the Sun is near declination +23.44° at the June solstice and near 0 at the March equinox', () => {
    const june = vectorToAngles('equatorial', bodyState('sun', 'geocentric', Date.UTC(2025, 5, 21, 2, 42), TEHRAN).direction);
    expect(june.latDeg).toBeGreaterThan(23.43);
    const march = vectorToAngles('equatorial', bodyState('sun', 'geocentric', Date.UTC(2025, 2, 20, 9, 1), TEHRAN).direction);
    expect(Math.abs(march.latDeg)).toBeLessThan(0.3); // J2000 axes: of-date equinox differs by precession
  });
});

describe('refraction (display only, default off)', () => {
  it('Saemundsson lift: ≈ 0.48° at the horizon, ≈ 1′ at 45°, never negative, 0 toward the nadir', () => {
    expect(refractionLiftDeg(0)).toBeGreaterThan(0.47);
    expect(refractionLiftDeg(0)).toBeLessThan(0.49);
    expect(refractionLiftDeg(45) * 60).toBeGreaterThan(0.9);
    expect(refractionLiftDeg(45) * 60).toBeLessThan(1.1);
    expect(refractionLiftDeg(90)).toBe(0);
    expect(refractionLiftDeg(-90)).toBe(0);
    for (let h = -1; h < 89; h += 1) expect(refractionLiftDeg(h + 1)).toBeLessThanOrEqual(refractionLiftDeg(h));
  });
});

describe('Moon illumination', () => {
  it('is ≈ 1 at the 2025-03-14 total lunar eclipse and ≈ 0 at the 2024-04-08 total solar eclipse', () => {
    expect(moonIllumination(Date.UTC(2025, 2, 14, 6, 58)).fraction).toBeGreaterThan(0.99);
    expect(moonIllumination(Date.UTC(2024, 3, 8, 18, 18)).fraction).toBeLessThan(0.01);
  });
});
