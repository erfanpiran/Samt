import { beforeEach, describe, expect, it } from 'vitest';
import { eqjToFrame, frameToEqj, anglesToVector, vectorToAngles } from '../../src/core/coordinates/frames';
import { getPoint } from '../../src/core/construction';
import { currentConstruction, useConstructionStore } from '../../src/state/constructionStore';
import { DEFAULT_SITE, OBSERVER_PRESETS, mergePersistedObserver, useObserverStore } from '../../src/state/observerStore';

const T0 = Date.UTC(2025, 2, 20, 18, 30);

beforeEach(() => {
  useObserverStore.getState().setSite(DEFAULT_SITE);
  useObserverStore.getState().setUtcMs(T0);
  useObserverStore.getState().setTimeZone('Asia/Tehran');
  useConstructionStore.setState(useConstructionStore.getInitialState());
});

describe('observer store', () => {
  it('starts at the documented example site (Tehran, not surveyed) in Asia/Tehran', () => {
    expect(DEFAULT_SITE).toEqual({ latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 });
    expect(OBSERVER_PRESETS[0]?.id).toBe('tehran');
    expect(useObserverStore.getState().timeZone).toBe('Asia/Tehran');
  });

  it('rejects invalid sites and instants without changing state', () => {
    const before = useObserverStore.getState().frames;
    expect(useObserverStore.getState().setSite({ latitudeDeg: 95, longitudeDeg: 0, heightM: 0 })).toBe('latitude');
    expect(useObserverStore.getState().setUtcMs(Number.NaN)).toBe(false);
    expect(useObserverStore.getState().setTimeZone('Nowhere/Land')).toBe(false);
    expect(useObserverStore.getState().frames).toBe(before);
  });

  it('recomputes frames and sidereal time on time/site change', () => {
    const lst0 = useObserverStore.getState().frames.sidereal.lastHours;
    useObserverStore.getState().setUtcMs(T0 + 3600_000);
    const lst1 = useObserverStore.getState().frames.sidereal.lastHours;
    expect((lst1 - lst0 + 24) % 24).toBeCloseTo(1.0027379, 4); // one solar hour = 1.0027379 sidereal hours
    useObserverStore.getState().applyPreset('greenwich');
    expect(useObserverStore.getState().site.latitudeDeg).toBe(51.4769);
  });

  it('validates persisted values', () => {
    const current = useObserverStore.getState();
    expect(mergePersistedObserver({ site: { latitudeDeg: 200, longitudeDeg: 0, heightM: 0 }, timeZone: 'bad/zone' }, current).site).toBe(current.site);
    const merged = mergePersistedObserver({ site: { latitudeDeg: -33.9, longitudeDeg: 18.4, heightM: 5 }, timeZone: 'UTC' }, current);
    expect(merged.site).toEqual({ latitudeDeg: -33.9, longitudeDeg: 18.4, heightM: 5 });
    expect(merged.timeZone).toBe('UTC');
    expect(merged.frames.site).toEqual(merged.site);
  });
});

describe('construction follows the observer through the stores', () => {
  it('re-evaluates on time change: horizon point keeps Az/Alt, inertial point keeps RA/Dec', () => {
    const frames0 = useObserverStore.getState().frames;
    const store = useConstructionStore.getState();
    store.addPointAt(anglesToVector('equatorial', 83.82, -5.39)); // p1 inertial
    store.setNewBinding('horizon');
    store.addPointAt(frameToEqj(frames0, 'horizontal', anglesToVector('horizontal', 135, 25))); // p2 horizon
    expect(getPoint(currentConstruction(useConstructionStore.getState()), 'p2')?.binding).toBe('horizon');

    useObserverStore.getState().setUtcMs(T0 + 2 * 3600_000);
    const { evaluation } = useConstructionStore.getState();
    const frames1 = useObserverStore.getState().frames;
    const p1 = evaluation.p1;
    const p2 = evaluation.p2;
    if (p1?.status !== 'ok' || p1.kind !== 'point' || p2?.status !== 'ok' || p2.kind !== 'point') throw new Error('not evaluated');
    const radec = vectorToAngles('equatorial', p1.direction);
    expect(radec.lonDeg).toBeCloseTo(83.82, 10);
    const azalt = vectorToAngles('horizontal', eqjToFrame(frames1, 'horizontal', p2.direction));
    expect(azalt.lonDeg).toBeCloseTo(135, 9);
    expect(azalt.latDeg).toBeCloseTo(25, 9);
  });

  it('rebind through the store is one undoable step and does not move the point', () => {
    const store = useConstructionStore.getState();
    store.addPointAt(anglesToVector('equatorial', 10, 20));
    const before = useConstructionStore.getState().evaluation.p1;
    useConstructionStore.getState().rebind('p1', 'horizon');
    const after = useConstructionStore.getState().evaluation.p1;
    if (before?.status !== 'ok' || before.kind !== 'point' || after?.status !== 'ok' || after.kind !== 'point') throw new Error('not evaluated');
    expect(Math.hypot(...before.direction.map((v, i) => v - after.direction[i]!))).toBeLessThan(1e-14);
    expect(getPoint(currentConstruction(useConstructionStore.getState()), 'p1')?.binding).toBe('horizon');
    useConstructionStore.getState().undo();
    expect(getPoint(currentConstruction(useConstructionStore.getState()), 'p1')?.binding).toBe('inertial');
  });
});
