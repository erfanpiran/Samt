import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodyStates, eqjToEnuMatrix, type BodyId, type BodyOrigin } from '../../../src/adapters/astronomyEngine';
import { applyMatrix, vectorToAngles } from '../../../src/core/coordinates/frames';

/**
 * Sun/Moon vs independent references: JPL DE421 via Skyfield 1.55 with IERS finals2000A (tests/fixtures/
 * sun-moon-references.json, generated OUTSIDE the app by tools/validation/generate_sun_moon_fixtures.py; never by the
 * provider). Products are matched: Sun astrometric (light-time, no aberration/deflection), Moon geometric, mean J2000
 * axes (frame bias removed in the generator), same origins. Real UT1 is used by the reference, so the provider's
 * UT1 = UTC assumption and its ΔT model are part of the measured error. Budget (SCIENCE_CONVENTIONS §9): 60″.
 * Test tolerances are set from the measured values with margin; measured values are recorded in docs/PROGRESS.md.
 */

type V = [number, number, number];
interface BodyRef {
  eqj: V;
  distanceKm: number;
  apparentMinusThisArcsec: number;
  altitudeDeg?: number;
  azimuthDeg?: number;
}
interface Sample {
  name: string;
  timeScale: 'UTC' | 'UT1';
  timestampMs: number;
  latitudeDeg: number;
  longitudeEastDeg: number;
  heightM: number;
  ttMinusUt1Seconds: number;
  ut1MinusUtcSeconds: number | null;
  sunAltitudeState: 'day' | 'night';
  bodies: Record<BodyId, Record<BodyOrigin, BodyRef>>;
}
const fixture = JSON.parse(readFileSync(new URL('../../fixtures/sun-moon-references.json', import.meta.url), 'utf8')) as {
  provenance: Record<string, unknown> & { ephemeris: { sha256: string } };
  samples: Sample[];
};

const ARCSEC = 180 * 3600 / Math.PI;
const separationArcsec = (a: readonly number[], b: readonly number[]): number => {
  const c = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  return Math.atan2(Math.hypot(c[0]!, c[1]!, c[2]!), a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) * ARCSEC;
};
/** 2049 lies beyond the IERS predictions: future ΔT and UT1 − UTC are models on both sides. */
const late = (s: Sample): boolean => new Date(s.timestampMs).getUTCFullYear() > 2030;

describe('Sun/Moon reference fixture', () => {
  it('comes from JPL DE421 + IERS data through Skyfield (independent of the provider) with provenance', () => {
    expect(fixture.provenance.generator).toBe('tools/validation/generate_sun_moon_fixtures.py');
    expect(fixture.provenance.skyfield).toBe('1.55');
    expect(fixture.provenance.astropyIersData).toBe('0.2026.9.28.0.59.37'); // IERS UT1 measured until 2026-09-17
    expect(fixture.provenance.ephemeris.sha256).toBe('a20a7139da04cbc462454634918e9a9ca69127044e2cc9d4f9c16e238d2deedc');
    expect(String(fixture.provenance.independentOf)).toContain('astronomy-engine');
  });

  it('covers several dates, latitudes and day/night and Moon above/below horizon states', () => {
    const years = new Set(fixture.samples.map((s) => new Date(s.timestampMs).getUTCFullYear()));
    expect(years.size).toBeGreaterThanOrEqual(10);
    const latitudes = fixture.samples.map((s) => s.latitudeDeg);
    expect(Math.min(...latitudes)).toBeLessThan(-60);
    expect(Math.max(...latitudes)).toBeGreaterThan(60);
    expect(fixture.samples.some((s) => s.sunAltitudeState === 'day')).toBe(true);
    expect(fixture.samples.some((s) => s.sunAltitudeState === 'night')).toBe(true);
    expect(fixture.samples.some((s) => (s.bodies.moon.topocentric.altitudeDeg ?? 0) > 0)).toBe(true);
    expect(fixture.samples.some((s) => (s.bodies.moon.topocentric.altitudeDeg ?? 0) < 0)).toBe(true);
  });
});

describe.each(fixture.samples.map((s) => [s.name, s] as const))('%s', (_name, s) => {
  const site = { latitudeDeg: s.latitudeDeg, longitudeDeg: s.longitudeEastDeg, heightM: s.heightM };
  const states = bodyStates(s.timestampMs, site);
  const enu = eqjToEnuMatrix(s.timestampMs, site);

  it.each([
    ['sun', 'geocentric'],
    ['sun', 'topocentric'],
    ['moon', 'geocentric'],
    ['moon', 'topocentric'],
  ] as const)('%s %s: direction within tolerance (≤ 3″ / ≤ 15″ late range; budget 60″) and distance', (body, origin) => {
    const ref = s.bodies[body][origin];
    const ours = states[body][origin];
    // measured ≤ 1.6″ (Sun) and ≤ 2.1″ (Moon) for 1901–2026; 8.7″ for the Moon in 2049 (ΔT models differ by 18 s)
    expect(separationArcsec(ours.direction, ref.eqj)).toBeLessThan(late(s) ? 15 : 3);
    // distance: Sun ≤ 2100 km (1.4e-5 relative), Moon ≤ 13 km (provider ≈ 10 km short of DE421)
    expect(Math.abs(ours.distanceKm - ref.distanceKm)).toBeLessThan(body === 'sun' ? 2500 : 15);
    // the products are matched: Skyfield's apparent direction differs by ≈ 20″ for the Sun (aberration), so a
    // mismatched comparison would not pass the Sun tolerance above
    if (body === 'sun') expect(ref.apparentMinusThisArcsec).toBeGreaterThan(15);
  });

  it.each(['sun', 'moon'] as const)('%s topocentric altitude/azimuth (geometric; app uses UT1 = UTC) ≤ 12″ (≤ 40″ late range)', (body) => {
    const ref = s.bodies[body].topocentric;
    const h = vectorToAngles('horizontal', applyMatrix(enu, states[body].topocentric.direction));
    const dAlt = Math.abs(h.latDeg - ref.altitudeDeg!) * 3600;
    const dAz = Math.abs(((h.lonDeg! - ref.azimuthDeg! + 540) % 360) - 180) * 3600 * Math.cos((ref.altitudeDeg! * Math.PI) / 180);
    // measured ≤ 9.2″ (includes |DUT1| up to 0.58 s ≈ 8.7″ of Earth rotation, IERS measured); 2049 given in UT1
    expect(Math.max(dAlt, dAz)).toBeLessThan(late(s) ? 40 : 12);
  });
});
