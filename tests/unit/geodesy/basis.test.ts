import { describe, expect, it } from 'vitest';
import { eqjToEnuMatrix, eqjToEqdMatrix } from '../../../src/adapters/astronomyEngine';
import { applyMatrix, rotationAngleBetween, vectorToAngles } from '../../../src/core/coordinates/frames';
import { DEFAULT_SITE, useObserverStore } from '../../../src/state/observerStore';

const T = Date.UTC(2025, 2, 20, 18, 30);
const DEG = 180 / Math.PI;
const ofDate = (v: readonly number[]) => vectorToAngles('equatorial', applyMatrix(eqjToEqdMatrix(T), v as [number, number, number]));

describe('observer basis follows the location (no axis flips)', () => {
  it('the zenith has declination of date = geodetic latitude and moves in RA exactly with the longitude', () => {
    const a = eqjToEnuMatrix(T, { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 0 });
    const b = eqjToEnuMatrix(T, { latitudeDeg: 35.6892, longitudeDeg: 61.389, heightM: 0 });
    const za = ofDate(a[2]);
    const zb = ofDate(b[2]);
    expect(za.latDeg).toBeCloseTo(35.6892, 9);
    expect((((zb.lonDeg! - za.lonDeg! + 540) % 360) - 180)).toBeCloseTo(10, 9);
  });

  it('East, North, Up stay a right-handed orthonormal basis everywhere, including the poles', () => {
    for (const [lat, lon] of [
      [0, 0],
      [45, 179.999],
      [-45, -179.999],
      [89.9999, 30],
      [90, 0],
      [-90, 0],
    ] as const) {
      const m = eqjToEnuMatrix(T, { latitudeDeg: lat, longitudeDeg: lon, heightM: 0 });
      const [e, n, u] = m;
      const cross = [e[1] * n[2] - e[2] * n[1], e[2] * n[0] - e[0] * n[2], e[0] * n[1] - e[1] * n[0]];
      expect(Math.hypot(cross[0]! - u[0], cross[1]! - u[1], cross[2]! - u[2])).toBeLessThan(1e-12); // E × N = U
    }
  });

  it('crossing the ±180° meridian is continuous (179.9999°E vs 179.9999°W differ by 0.0002°)', () => {
    const east = eqjToEnuMatrix(T, { latitudeDeg: -16.5, longitudeDeg: 179.9999, heightM: 0 });
    const west = eqjToEnuMatrix(T, { latitudeDeg: -16.5, longitudeDeg: -179.9999, heightM: 0 });
    expect(rotationAngleBetween(east, west) * DEG).toBeLessThan(0.00021);
    const same = eqjToEnuMatrix(T, { latitudeDeg: -16.5, longitudeDeg: 180, heightM: 0 });
    const sameNeg = eqjToEnuMatrix(T, { latitudeDeg: -16.5, longitudeDeg: -180, heightM: 0 });
    // identical meridian: compare elements (acos-based angles cannot resolve below ~1e-8 rad)
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) expect(Math.abs(same[i]![j]! - sameNeg[i]![j]!)).toBeLessThan(1e-12);
  });

  it('at a geographic pole the zenith is the celestial pole of date; North is defined by the longitude meridian', () => {
    const m = eqjToEnuMatrix(T, { latitudeDeg: 90, longitudeDeg: 0, heightM: 0 });
    expect(ofDate(m[2]).latDeg).toBeCloseTo(90, 9);
    const m2 = eqjToEnuMatrix(T, { latitudeDeg: 90, longitudeDeg: 90, heightM: 0 });
    expect(rotationAngleBetween(m, m2) * DEG).toBeCloseTo(90, 6); // same zenith, North rotated with the meridian
  });

  it('the store: changing the location changes frames and bodies but never the UTC instant or the time zone', () => {
    useObserverStore.getState().setSite(DEFAULT_SITE);
    useObserverStore.getState().setUtcMs(T);
    useObserverStore.getState().setTimeZone('Asia/Tehran');
    const before = useObserverStore.getState();
    expect(useObserverStore.getState().setSite({ latitudeDeg: -33.9249, longitudeDeg: 198.4241, heightM: 10 })).toBeNull();
    const after = useObserverStore.getState();
    expect(after.location.longitudeDeg).toBeCloseTo(-161.5759, 9); // wrapped
    expect(after.utcMs).toBe(before.utcMs);
    expect(after.timeZone).toBe('Asia/Tehran');
    expect(after.frames).not.toBe(before.frames);
    expect(after.bodies.moon.topocentric.direction).not.toEqual(before.bodies.moon.topocentric.direction);
    expect(after.bodies.moon.geocentric.direction).toEqual(before.bodies.moon.geocentric.direction);
  });

  it('named locations: save, rename, update, apply and delete; built-in presets carry only a suggested zone', () => {
    const store = useObserverStore.getState();
    store.setSite({ latitudeDeg: 10, longitudeDeg: 20, heightM: 30 });
    const id = store.addNamedLocation('  Field site  ')!;
    expect(useObserverStore.getState().namedLocations.find((n) => n.id === id)?.name).toBe('Field site');
    expect(store.addNamedLocation('   ')).toBeNull();
    store.renameNamedLocation(id, 'Observatory');
    store.setSite({ latitudeDeg: -5, longitudeDeg: 7, heightM: 0 });
    store.applyNamedLocation(id);
    expect(useObserverStore.getState().location).toMatchObject({ latitudeDeg: 10, longitudeDeg: 20, elevationM: 30 });
    store.setSite({ latitudeDeg: 1, longitudeDeg: 2, heightM: 3 });
    store.updateNamedLocation(id);
    expect(useObserverStore.getState().namedLocations.find((n) => n.id === id)?.location.latitudeDeg).toBe(1);
    store.deleteNamedLocation(id);
    expect(useObserverStore.getState().namedLocations.some((n) => n.id === id)).toBe(false);
    store.applyPreset('greenwich');
    expect(useObserverStore.getState().timeZone).toBe('Asia/Tehran'); // never changed implicitly
  });

  it('height datum: MSL + geoid undulation becomes the ellipsoidal height given to the provider', () => {
    const store = useObserverStore.getState();
    store.applyPreset('tehran');
    expect(useObserverStore.getState().site.heightM).toBe(1190);
    expect(store.setLocation({ ...useObserverStore.getState().location, geoidUndulationM: -20 })).toBeNull();
    expect(useObserverStore.getState().site.heightM).toBe(1170);
    expect(store.setLocation({ ...useObserverStore.getState().location, heightDatum: 'ellipsoid' })).toBeNull();
    expect(useObserverStore.getState().site.heightM).toBe(1190);
    expect(store.setLocation({ ...useObserverStore.getState().location, geoidUndulationM: 300 })).toBe('undulation');
  });
});
