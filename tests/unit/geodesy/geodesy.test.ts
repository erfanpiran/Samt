import { describe, expect, it } from 'vitest';
import { bodyStates, eqjToEnuMatrix, observerPositionM } from '../../../src/adapters/astronomyEngine';
import { PROVIDER_ELLIPSOID, WGS84, ecefToGeodetic, geocentricLatitudeDeg, geocentricRadiusM, geodeticToEcef, normalizeLongitude } from '../../../src/core/geodesy/ellipsoid';
import { formatDms, parseGeoAngle } from '../../../src/core/geodesy/geoInput';
import { ellipsoidalHeightM, normalizeLocation } from '../../../src/core/geodesy/location';
import { fromMap, ringsToPath, seamDuplicates, toMap } from '../../../src/core/geodesy/mapProjection';

const DEG = Math.PI / 180;
const T = Date.UTC(2025, 2, 20, 18, 30);
const angleDeg = (a: readonly number[], b: readonly number[]): number => {
  const c = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  return Math.atan2(Math.hypot(c[0]!, c[1]!, c[2]!), a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / DEG;
};

describe('ellipsoid geometry', () => {
  it('geodetic ↔ ECEF round trip to < 1 mm and 1e-11° (incl. poles, seam, negative heights)', () => {
    for (const [lat, lon, h] of [
      [35.6892, 51.389, 1190],
      [-33.9249, 18.4241, -30],
      [89.9999, 179.99, 100],
      [0, -180, 0],
      [69.6492, 18.9553, 9000],
    ] as const) {
      for (const e of [WGS84, PROVIDER_ELLIPSOID]) {
        const g = ecefToGeodetic(e, geodeticToEcef(e, lat, lon, h));
        expect(Math.abs(g.latitudeDeg - lat)).toBeLessThan(1e-11);
        expect(Math.abs(normalizeLongitude(g.longitudeDeg - lon))).toBeLessThan(1e-11);
        expect(Math.abs(g.heightM - h)).toBeLessThan(1e-3);
      }
    }
    expect(ecefToGeodetic(WGS84, [0, 0, 6_356_752.314 + 5]).latitudeDeg).toBe(90);
  });

  it('geodetic and geocentric latitude differ (≈ 0.19° at 45°), and agree at the equator and poles', () => {
    expect(45 - geocentricLatitudeDeg(WGS84, 45, 0)).toBeCloseTo(0.1924, 3);
    expect(geocentricLatitudeDeg(WGS84, 0, 0)).toBe(0);
    expect(geocentricLatitudeDeg(WGS84, 90, 0)).toBe(90);
    expect(geocentricLatitudeDeg(WGS84, -90, 0)).toBe(-90);
    expect(35.6892 - geocentricLatitudeDeg(PROVIDER_ELLIPSOID, 35.6892, 1190)).toBeGreaterThan(0.17);
    expect(geocentricRadiusM(WGS84, 0, 0)).toBeCloseTo(6_378_137, 3);
    expect(geocentricRadiusM(WGS84, 90, 0)).toBeCloseTo(6_356_752.314, 2);
  });

  it('the provider ellipsoid is IERS 2003 and differs from WGS84 by < 1 m in position', () => {
    expect(1 / PROVIDER_ELLIPSOID.f).toBeCloseTo(298.25642, 3);
    for (const lat of [0, 30, 60, 90]) {
      const a = geodeticToEcef(WGS84, lat, 10, 0);
      const b = geodeticToEcef(PROVIDER_ELLIPSOID, lat, 10, 0);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(1);
    }
  });

  it('longitude normalization to (−180, 180]', () => {
    expect(normalizeLongitude(190)).toBe(-170);
    expect(normalizeLongitude(-180)).toBe(180);
    expect(normalizeLongitude(180)).toBe(180);
    expect(normalizeLongitude(540)).toBe(180);
    expect(normalizeLongitude(-190)).toBe(170);
    expect(Object.is(normalizeLongitude(-360), 0)).toBe(true);
  });
});

describe('provider observer model audit (height datum, geodetic latitude)', () => {
  it('the provider puts the observer on its ellipsoid with the height along the normal (ellipsoidal height), to < 1 mm', () => {
    for (const site of [
      { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 },
      { latitudeDeg: -77.846, longitudeDeg: 166.676, heightM: 10 },
      { latitudeDeg: 0, longitudeDeg: -78.4678, heightM: 2850 },
      { latitudeDeg: 69.6492, longitudeDeg: -179.9, heightM: -100 },
    ]) {
      const provider = observerPositionM(T, site, 'earth-fixed');
      const ours = geodeticToEcef(PROVIDER_ELLIPSOID, site.latitudeDeg, site.longitudeDeg, site.heightM);
      expect(Math.hypot(provider[0] - ours[0], provider[1] - ours[1], provider[2] - ours[2])).toBeLessThan(1e-3);
    }
  });

  it('the local zenith is the GEODETIC normal, not the direction of the observer position vector', () => {
    for (const site of [
      { latitudeDeg: 45, longitudeDeg: 10, heightM: 0 },
      { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 },
      { latitudeDeg: -33.9249, longitudeDeg: 18.4241, heightM: 10 },
    ]) {
      const up = eqjToEnuMatrix(T, site)[2]; // ENU row 3 = Up axis expressed in EQJ
      const position = observerPositionM(T, site, 'eqj');
      const expected = site.latitudeDeg - geocentricLatitudeDeg(PROVIDER_ELLIPSOID, site.latitudeDeg, site.heightM);
      expect(Math.abs(angleDeg(up, position) - Math.abs(expected))).toBeLessThan(1e-4);
    }
  });

  it('changing the height by 100 m (e.g. a geoid undulation) moves the topocentric Moon by < 0.1″', () => {
    const a = bodyStates(T, { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 }).moon.topocentric.direction;
    const b = bodyStates(T, { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1290 }).moon.topocentric.direction;
    expect(angleDeg(a, b) * 3600).toBeLessThan(0.1);
    expect(angleDeg(a, b) * 3600).toBeGreaterThan(0);
  });
});

describe('location model and height datum', () => {
  it('MSL elevation becomes ellipsoidal height with the geoid undulation; ellipsoid height passes unchanged', () => {
    expect(ellipsoidalHeightM({ latitudeDeg: 0, longitudeDeg: 0, elevationM: 1190, heightDatum: 'msl', geoidUndulationM: -14 })).toBe(1176);
    expect(ellipsoidalHeightM({ latitudeDeg: 0, longitudeDeg: 0, elevationM: 1190, heightDatum: 'ellipsoid', geoidUndulationM: -14 })).toBe(1190);
  });

  it('normalizes longitude and rejects invalid latitude/height/undulation', () => {
    const base = { latitudeDeg: 10, longitudeDeg: 190, elevationM: 0, heightDatum: 'msl' as const, geoidUndulationM: 0 };
    const ok = normalizeLocation(base);
    expect(ok.ok && ok.location.longitudeDeg).toBe(-170);
    expect(normalizeLocation({ ...base, latitudeDeg: 90.5 })).toEqual({ ok: false, error: 'latitude' });
    expect(normalizeLocation({ ...base, elevationM: 20_000 })).toEqual({ ok: false, error: 'height' });
    expect(normalizeLocation({ ...base, geoidUndulationM: 500 })).toEqual({ ok: false, error: 'undulation' });
    expect(normalizeLocation({ ...base, longitudeDeg: Number.NaN })).toEqual({ ok: false, error: 'longitude' });
  });
});

describe('geographic angle input', () => {
  it('decimal, signed and hemisphere forms', () => {
    expect(parseGeoAngle('35.6892', 'latitude')).toBe(35.6892);
    expect(parseGeoAngle('35.6892 N', 'latitude')).toBe(35.6892);
    expect(parseGeoAngle('S 33.9249', 'latitude')).toBe(-33.9249);
    expect(parseGeoAngle('106.4111W', 'longitude')).toBe(-106.4111);
    expect(parseGeoAngle('−0.0005', 'longitude')).toBe(-0.0005);
    expect(parseGeoAngle('۳۵٫۶۸۹۲ شمالی', 'latitude')).toBeCloseTo(35.6892, 12);
  });

  it('degrees-minutes-seconds forms', () => {
    expect(parseGeoAngle('35°41′21.12″ N', 'latitude')).toBeCloseTo(35 + 41 / 60 + 21.12 / 3600, 12);
    expect(parseGeoAngle('51 23 20 E', 'longitude')).toBeCloseTo(51 + 23 / 60 + 20 / 3600, 12);
    expect(parseGeoAngle(`0°0'1.8"W`, 'longitude')).toBeCloseTo(-0.0005, 12);
    expect(parseGeoAngle('35 41.5', 'latitude')).toBeCloseTo(35 + 41.5 / 60, 12);
  });

  it('rejects ambiguous or invalid input; wraps longitude, never latitude', () => {
    expect(parseGeoAngle('-35 S', 'latitude')).toBeNull();
    expect(parseGeoAngle('35 E', 'latitude')).toBeNull();
    expect(parseGeoAngle('35 61 0', 'latitude')).toBeNull();
    expect(parseGeoAngle('35.5 30', 'latitude')).toBeNull();
    expect(parseGeoAngle('91', 'latitude')).toBeNull();
    expect(parseGeoAngle('abc', 'longitude')).toBeNull();
    expect(parseGeoAngle('', 'longitude')).toBeNull();
    expect(parseGeoAngle('190', 'longitude')).toBe(-170);
    expect(parseGeoAngle('180 W', 'longitude')).toBe(180);
  });

  it('formats D°M′S″ with hemisphere and round-trips through the parser', () => {
    expect(formatDms(35.6892, 'latitude')).toBe('35°41′21.1″ N');
    expect(formatDms(-0.0005, 'longitude')).toBe('0°00′01.8″ W');
    for (const v of [35.6892, -33.9249, 0.000123]) expect(parseGeoAngle(formatDms(v, 'latitude', 3), 'latitude')).toBeCloseTo(v, 6);
  });
});

describe('plate carrée world map', () => {
  it('maps clicks to the same location that numeric entry gives, with seam and poles handled', () => {
    const p = toMap(35.6892, 51.389);
    expect(fromMap(p.x, p.y)).toEqual({ latitudeDeg: 35.6892, longitudeDeg: 51.389 });
    expect(fromMap(-180, 0).longitudeDeg).toBe(180);
    expect(fromMap(185, -95)).toEqual({ latitudeDeg: 90, longitudeDeg: 180 });
    expect(fromMap(0, 200).latitudeDeg).toBe(-90);
    expect(seamDuplicates(180)).toEqual([-180, 180]);
    expect(seamDuplicates(-179.5)).toEqual([-179.5]);
  });

  it('builds SVG paths with y = −latitude', () => {
    expect(ringsToPath([[0, 10, 20, -30, 40, 50]])).toBe('M0 -10L20 30L40 -50Z');
  });
});
