import { Horizon, MakeTime, Observer } from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import {
  NWU_TO_ENU,
  createObserverFrames,
  eqjToEnuMatrix,
  eqjToEqdMatrix,
  nwuToEnu,
  siderealTimes,
  validateSite,
  type ObserverSite,
} from '../../../src/adapters/astronomyEngine';
import { anglesToVector, applyMatrix, orthonormalityError, transpose, vectorToAngles } from '../../../src/core/coordinates/frames';

/**
 * Horizontal coordinates through the adapter. Matched assumptions throughout: the analytic formulas use the provider's
 * TRUE equator and equinox of date (EQD) and its APPARENT sidereal time — never J2000 RA with an of-date sidereal time.
 * Geometric directions only: no refraction, no aberration.
 */

const DEG = Math.PI / 180;
const UTC = Date.UTC(2025, 2, 20, 18, 30, 0);
const TEHRAN: ObserverSite = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const CAPE_TOWN: ObserverSite = { latitudeDeg: -33.9249, longitudeDeg: 18.4241, heightM: 0 };

/** EQJ direction of an of-date (hour angle H west-positive, declination δ) for the site's local apparent sidereal time. */
function eqjFromHourAngle(utcMs: number, site: ObserverSite, hourAngleDeg: number, decDeg: number) {
  const { lastHours } = siderealTimes(utcMs, site.longitudeDeg);
  const raOfDateDeg = lastHours * 15 - hourAngleDeg;
  const eqd = anglesToVector('equatorial', raOfDateDeg, decDeg);
  return applyMatrix(transpose(eqjToEqdMatrix(utcMs)), eqd);
}

function horizontalOf(utcMs: number, site: ObserverSite, eqj: readonly [number, number, number]) {
  return vectorToAngles('horizontal', applyMatrix(eqjToEnuMatrix(utcMs, site), eqj));
}

const azDiff = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
};

describe('provider horizontal basis audit (North, West, Up → East, North, Up)', () => {
  it('maps the provider axes explicitly: N → (0,1,0), W → (−1,0,0), Up → (0,0,1)', () => {
    expect(nwuToEnu([1, 0, 0])).toEqual([0, 1, 0]);
    expect(nwuToEnu([0, 1, 0])).toEqual([-1, 0, 0]);
    expect(nwuToEnu([0, 0, 1])).toEqual([0, 0, 1]);
    expect(orthonormalityError(NWU_TO_ENU).determinant).toBe(1);
  });

  it('rejects invalid sites', () => {
    expect(validateSite({ latitudeDeg: 91, longitudeDeg: 0, heightM: 0 })).toBe('latitude');
    expect(validateSite({ latitudeDeg: 0, longitudeDeg: 181, heightM: 0 })).toBe('longitude');
    expect(validateSite({ latitudeDeg: 0, longitudeDeg: 0, heightM: 20000 })).toBe('height');
    expect(validateSite({ latitudeDeg: 0, longitudeDeg: 0, heightM: Number.NaN })).toBe('height');
    expect(validateSite(TEHRAN)).toBeNull();
  });
});

describe.each([
  ['Tehran (northern)', TEHRAN],
  ['Cape Town (southern)', CAPE_TOWN],
] as const)('cardinal points and zenith/nadir — %s', (_name, site) => {
  const phi = site.latitudeDeg;
  const north: [number, number] = phi >= 0 ? [180, 90 - phi] : [0, 90 + phi];
  const south: [number, number] = phi >= 0 ? [0, phi - 90] : [180, -90 - phi];
  const cases: [string, [number, number], number][] = [
    ['north', north, 0],
    ['east', [270, 0], 90],
    ['south', south, 180],
    ['west', [90, 0], 270],
  ];
  it.each(cases)('%s point (H, δ of date) → azimuth %s°, altitude 0°', (_label, [hourAngle, dec], azimuth) => {
    const h = horizontalOf(UTC, site, eqjFromHourAngle(UTC, site, hourAngle, dec));
    expect(azDiff(h.lonDeg!, azimuth)).toBeLessThan(1e-9);
    expect(Math.abs(h.latDeg)).toBeLessThan(1e-9);
  });

  it('zenith (H = 0, δ = φ) has altitude +90° and undefined azimuth; nadir −90°', () => {
    const zenith = horizontalOf(UTC, site, eqjFromHourAngle(UTC, site, 0, phi));
    expect(zenith.latDeg).toBeCloseTo(90, 7);
    const nadir = horizontalOf(UTC, site, eqjFromHourAngle(UTC, site, 180, -phi));
    expect(nadir.latDeg).toBeCloseTo(-90, 7);
  });

  it('the horizon-frame zenith/nadir are exactly undefined in azimuth', () => {
    expect(vectorToAngles('horizontal', [0, 0, 1]).lonDeg).toBeUndefined();
    expect(vectorToAngles('horizontal', [0, 0, -1]).lonDeg).toBeUndefined();
  });
});

describe('analytic relation sin h = sin φ sin δ + cos φ cos δ cos H (H west-positive, true equator of date, GAST)', () => {
  const sites: ObserverSite[] = [TEHRAN, CAPE_TOWN, { latitudeDeg: 69.6492, longitudeDeg: 18.9553, heightM: 0 }, { latitudeDeg: 0, longitudeDeg: -75, heightM: 0 }];
  const instants = [Date.UTC(2000, 0, 1, 12), UTC, Date.UTC(2026, 9, 3, 20, 15, 30)];
  const directions: [number, number][] = [
    [0, 0],
    [83.82, -5.39],
    [279.23, 38.78],
    [101.287, -16.716],
    [350, 75],
    [200, -60],
  ];
  it('matches the adapter for altitude and azimuth to < 1e-9°', () => {
    let worstAlt = 0;
    let worstAz = 0;
    for (const site of sites) {
      for (const utc of instants) {
        const eqd = eqjToEqdMatrix(utc);
        const { lastHours } = siderealTimes(utc, site.longitudeDeg);
        for (const [ra, dec] of directions) {
          const eqj = anglesToVector('equatorial', ra, dec);
          const ofDate = vectorToAngles('equatorial', applyMatrix(eqd, eqj));
          const delta = ofDate.latDeg * DEG;
          const H = (lastHours * 15 - ofDate.lonDeg!) * DEG;
          const phi = site.latitudeDeg * DEG;
          const sinH = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H);
          const azimuth = Math.atan2(-Math.cos(delta) * Math.sin(H), Math.sin(delta) * Math.cos(phi) - Math.cos(delta) * Math.cos(H) * Math.sin(phi)) / DEG;
          const h = horizontalOf(utc, site, eqj);
          worstAlt = Math.max(worstAlt, Math.abs(h.latDeg - Math.asin(sinH) / DEG));
          worstAz = Math.max(worstAz, azDiff(h.lonDeg!, ((azimuth % 360) + 360) % 360));
        }
      }
    }
    expect(worstAlt).toBeLessThan(1e-9);
    expect(worstAz).toBeLessThan(1e-9);
  });

  it('agrees with the provider’s own Horizon() (azimuth North → East) to < 1e-9°', () => {
    const time = MakeTime(new Date(UTC));
    const observer = new Observer(TEHRAN.latitudeDeg, TEHRAN.longitudeDeg, TEHRAN.heightM);
    for (const [ra, dec] of directions) {
      const eqj = anglesToVector('equatorial', ra, dec);
      const ofDate = vectorToAngles('equatorial', applyMatrix(eqjToEqdMatrix(UTC), eqj));
      const provider = Horizon(time, observer, ofDate.lonDeg! / 15, ofDate.latDeg);
      const ours = horizontalOf(UTC, TEHRAN, eqj);
      expect(azDiff(ours.lonDeg!, provider.azimuth)).toBeLessThan(1e-9);
      expect(Math.abs(ours.latDeg - provider.altitude)).toBeLessThan(1e-9);
    }
  });
});

describe('transit, diurnal motion and the geographic poles', () => {
  it('upper transit (H = 0): altitude 90° − |φ − δ|, azimuth 180° when δ < φ and 0° when δ > φ', () => {
    for (const dec of [-40, 0, 20, 60, 80]) {
      const h = horizontalOf(UTC, TEHRAN, eqjFromHourAngle(UTC, TEHRAN, 0, dec));
      expect(h.latDeg).toBeCloseTo(90 - Math.abs(TEHRAN.latitudeDeg - dec), 8);
      expect(azDiff(h.lonDeg!, dec < TEHRAN.latitudeDeg ? 180 : 0)).toBeLessThan(1e-8);
    }
  });

  it('a star on the equator rises in the east and climbs; one sidereal day later it is back in the same place', () => {
    const star = eqjFromHourAngle(UTC, TEHRAN, -80, 0); // 80° east of the meridian
    const now = horizontalOf(UTC, TEHRAN, star);
    const later = horizontalOf(UTC + 10 * 60_000, TEHRAN, star);
    expect(now.lonDeg!).toBeGreaterThan(0);
    expect(now.lonDeg!).toBeLessThan(180);
    expect(later.latDeg).toBeGreaterThan(now.latDeg);
    const siderealDay = horizontalOf(UTC + 86_164_090.5, TEHRAN, star);
    expect(Math.abs(siderealDay.latDeg - now.latDeg)).toBeLessThan(0.002);
    expect(azDiff(siderealDay.lonDeg!, now.lonDeg!)).toBeLessThan(0.002);
  });

  it('at the geographic north pole altitude = declination of date; at the south pole altitude = −declination', () => {
    for (const [lat, sign] of [
      [90, 1],
      [-90, -1],
    ] as const) {
      const site = { latitudeDeg: lat, longitudeDeg: 0, heightM: 0 };
      const eqd = eqjToEqdMatrix(UTC);
      for (const [ra, dec] of [
        [10, 20],
        [200, -35],
        [300, 70],
      ] as const) {
        const eqj = anglesToVector('equatorial', ra, dec);
        const ofDate = vectorToAngles('equatorial', applyMatrix(eqd, eqj));
        expect(horizontalOf(UTC, site, eqj).latDeg).toBeCloseTo(sign * ofDate.latDeg, 9);
      }
    }
  });

  it('the true celestial pole of date lies on the meridian at altitude φ (north) and differs from the J2000 pole', () => {
    const poleOfDate = applyMatrix(transpose(eqjToEqdMatrix(UTC)), [0, 0, 1]);
    const h = horizontalOf(UTC, TEHRAN, poleOfDate);
    expect(h.latDeg).toBeCloseTo(TEHRAN.latitudeDeg, 9);
    expect(azDiff(h.lonDeg!, 0)).toBeLessThan(1e-8);
    const j2000Pole = horizontalOf(UTC, TEHRAN, [0, 0, 1]);
    expect(Math.abs(j2000Pole.latDeg - TEHRAN.latitudeDeg)).toBeGreaterThan(0.05); // ≈ 0.35° of precession by 2025
  });

  it('the observer height does not change directions (infinitely distant points)', () => {
    const a = eqjToEnuMatrix(UTC, TEHRAN);
    const b = eqjToEnuMatrix(UTC, { ...TEHRAN, heightM: 0 });
    expect(a).toEqual(b);
  });

  it('createObserverFrames bundles the same matrices and sidereal times', () => {
    const frames = createObserverFrames(UTC, TEHRAN);
    expect(frames.eqjToHorizontal).toEqual(eqjToEnuMatrix(UTC, TEHRAN));
    expect(frames.sidereal.lastHours).toBeCloseTo(((frames.sidereal.gastHours * 15 + TEHRAN.longitudeDeg) % 360) / 15, 12);
  });
});
