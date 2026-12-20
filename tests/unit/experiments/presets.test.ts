import { beforeEach, describe, expect, it } from 'vitest';
import { PRESETS, loadCatalogPreset, usePresetStore } from '../../../src/state/presetStore';
import { validatePreset, migratePreset } from '../../../src/core/experiments/schema';
import { currentConstruction, useConstructionStore } from '../../../src/state/constructionStore';
import { useObserverStore } from '../../../src/state/observerStore';
import { useLabStore } from '../../../src/state/labStore';
import { useGnomonStore } from '../../../src/state/gnomonStore';
import { useEphemerisStore } from '../../../src/state/ephemerisStore';
import { usePlaybackStore } from '../../../src/state/playbackStore';
import { anglesToVector, vectorToAngles, applyMatrix } from '../../../src/core/coordinates/frames';
import { eqjToEqdMatrix } from '../../../src/adapters/astronomyEngine';
import { astronomicalTriangle, dailyVisibility, triangleDistances } from '../../../src/core/experiments/astronomicalTriangle';
import { angularSeparation } from '../../../src/core/geometry/separation';
import { normalizeKnownNonZero } from '../../../src/core/geometry/vector';
import { buildExample } from '../../../src/core/construction/examples';

beforeEach(() => {
  usePresetStore.setState(usePresetStore.getInitialState()); useConstructionStore.setState(useConstructionStore.getInitialState());
  usePlaybackStore.getState().pause(); useLabStore.setState({ ...useLabStore.getInitialState(), stageView: 'sphere' });
});
describe('validated declarative preset transitions', () => {
  it.each(PRESETS.map(p => [p.id, p] as const))('%s loads and resets without leftovers, then recovers the original scene', (_id, preset) => {
    const old = useObserverStore.getState();
    useConstructionStore.getState().addPointAt(anglesToVector('equatorial', 101, -12));
    const construction = currentConstruction(useConstructionStore.getState()), history = useConstructionStore.getState().history;
    const camera = { yawDeg: 123, pitchDeg: -30, zoom: 2, centerRaDeg: 11, centerDecDeg: -30 }; useLabStore.getState().setCamera(camera);
    expect(usePresetStore.getState().load(preset)).toBe(true);
    expect(currentConstruction(useConstructionStore.getState()).order).toHaveLength(preset.objects.length);
    expect(Object.values(useConstructionStore.getState().evaluation).every(e => e.status === 'ok')).toBe(true);
    const initial = structuredClone(currentConstruction(useConstructionStore.getState())), utc = useObserverStore.getState().utcMs;
    useConstructionStore.getState().addPointAt(anglesToVector('equatorial', 200, 40));
    useObserverStore.getState().setUtcMs(utc + 3600000); useGnomonStore.getState().setHeightM(3);
    useEphemerisStore.getState().setRefraction(true);
    expect(usePresetStore.getState().reset()).toBe(true);
    expect(currentConstruction(useConstructionStore.getState())).toEqual(initial);
    expect(useObserverStore.getState().utcMs).toBe(utc);
    expect(useGnomonStore.getState().heightM).toBe(1); expect(useEphemerisStore.getState().refraction).toBe(false);
    usePresetStore.getState().restore();
    expect(currentConstruction(useConstructionStore.getState())).toBe(construction); expect(useConstructionStore.getState().history).toBe(history);
    expect(useObserverStore.getState().utcMs).toBe(old.utcMs); expect(useObserverStore.getState().location).toEqual(old.location);
    expect(useLabStore.getState().camera).toEqual(camera); expect(usePresetStore.getState().recovery).toBeNull();
  });
  it('rejects schema/geometry errors before mutation; future versions do not downgrade', () => {
    const original = PRESETS[0]!, old = useObserverStore.getState(), c = useConstructionStore.getState();
    for (const input of [null, { ...original, version: 2 }, { ...original, timeZone: 'bad/zone' }, { ...original, observer: { ...original.observer, heightM: 50000 } }, { ...original, execute: 'alert(1)' }, { ...original, objects: [{ kind: 'arc', id: 'x', points: ['missing', 'missing'] }] }]) {
      expect(usePresetStore.getState().load(input)).toBe(false); expect(useObserverStore.getState()).toBe(old); expect(useConstructionStore.getState()).toBe(c);
    }
    const degenerate = structuredClone(original); const a = degenerate.objects[0], b = degenerate.objects[1];
    if (a?.kind !== 'point' || b?.kind !== 'point') throw new Error('fixture');
    b.source = a.source;
    expect(usePresetStore.getState().load(degenerate)).toBe(false); expect(useObserverStore.getState()).toBe(old); expect(useConstructionStore.getState()).toBe(c);
    expect(migratePreset({ ...original, version: 999 })).toEqual({ ok: false, error: 'unsupported-version' });
    expect(validatePreset(JSON.parse(JSON.stringify(original))).ok).toBe(true);
  });
  it('keeps the original recovery through switches and creates independently editable copies', () => {
    loadCatalogPreset('octant'); const recovery = usePresetStore.getState().recovery;
    const copy = usePresetStore.getState().makeCopy()!; const edited = { ...copy, title: { en: 'My experiment', fa: 'آزمایش من' } };
    expect(usePresetStore.getState().load(edited)).toBe(true); expect(usePresetStore.getState().copies.at(-1)?.title.en).toBe('My experiment');
    loadCatalogPreset('great-vs-small'); expect(usePresetStore.getState().recovery).toBe(recovery); expect(PRESETS[0]?.title.en).toBe('Octant triangle');
  });
  it('migrates both P03 examples with identical object types and selected invariant', () => {
    for (const id of ['octant', 'great-vs-small'] as const) { const old = buildExample(id); loadCatalogPreset(id); expect(currentConstruction(useConstructionStore.getState())).toEqual(old.construction); expect(useConstructionStore.getState().selection).toEqual(old.select); }
    loadCatalogPreset('octant'); const t = useConstructionStore.getState().evaluation['t1'];
    if (t?.kind !== 'triangle' || t.status !== 'ok') throw new Error('triangle');
    for (const value of [...t.triangle.sides, ...t.triangle.angles]) expect(value).toBeCloseTo(Math.PI / 2, 14);
    expect(t.triangle.angleSum).toBeCloseTo(3 * Math.PI / 2, 14); expect(t.triangle.solidAngle).toBeCloseTo(Math.PI / 2, 14);
    loadCatalogPreset('great-vs-small'); const ev = useConstructionStore.getState().evaluation;
    const arc = ev['a1']; if (arc?.kind !== 'arc' || arc.status !== 'ok') throw new Error('arc');
    expect(arc.arc.length).toBeCloseTo(Math.PI / 3, 14);
    const midpoint = normalizeKnownNonZero([Math.SQRT1_2, Math.SQRT1_2, Math.SQRT2]);
    expect(vectorToAngles('equatorial', midpoint).latDeg).toBeGreaterThan(45);
  });
  it('same UTC/body at both locations preserves geocentric vectors but changes horizon and lunar parallax', () => {
    loadCatalogPreset('parallax-tehran'); const a = useObserverStore.getState();
    loadCatalogPreset('parallax-cape-town'); const b = useObserverStore.getState();
    expect(a.utcMs).toBe(b.utcMs); expect(a.bodies.moon.geocentric.vectorAu).toEqual(b.bodies.moon.geocentric.vectorAu);
    expect(angularSeparation(a.bodies.moon.topocentric.direction, b.bodies.moon.topocentric.direction) * 180 / Math.PI).toBeGreaterThan(.1);
    expect(vectorToAngles('horizontal', applyMatrix(a.frames.eqjToHorizontal, a.bodies.moon.topocentric.direction)).latDeg).not.toBeCloseTo(vectorToAngles('horizontal', applyMatrix(b.frames.eqjToHorizontal, b.bodies.moon.topocentric.direction)).latDeg, 1);
  });
});
describe('P–Z–S and hemispheric daily motion: independent closed forms', () => {
  it.each(['astronomical-north', 'astronomical-south'])('%s sides and polar angle agree with the actual evaluated directions', id => {
    loadCatalogPreset(id); const o = useObserverStore.getState(), e = useConstructionStore.getState().evaluation;
    const p = e['p1'], z = e['p2'], s = e['p3']; if (p?.status !== 'ok' || p.kind !== 'point' || z?.status !== 'ok' || z.kind !== 'point' || s?.status !== 'ok' || s.kind !== 'point') throw new Error('points');
    const a = vectorToAngles('equatorial', applyMatrix(eqjToEqdMatrix(o.utcMs), s.direction));
    const analytic = astronomicalTriangle(o.site.latitudeDeg, a.latDeg, 45), actual = triangleDistances(p.direction, z.direction, s.direction);
    expect(actual.coLatitudeRad).toBeCloseTo(analytic.coLatitudeRad, 12); expect(actual.zenithDistanceRad).toBeCloseTo(analytic.zenithDistanceRad, 12); expect(actual.polarDistanceRad).toBeCloseTo(analytic.polarDistanceRad, 12);
    if (!actual.triangle.ok) throw new Error('triangle'); expect(actual.triangle.value.angles[0]).toBeCloseTo(Math.PI / 4, 12);
  });
  it('unsigned HA folds either sign and explicitly rejects transit, pole and coincident cases', () => {
    for (const h of [45, -45, 315]) { const a = astronomicalTriangle(35, 20, h); expect(a.triangle.ok).toBe(true); if (a.triangle.ok) expect(a.triangle.value.angles[0]).toBeCloseTo(Math.PI / 4, 13); }
    for (const [phi, delta, h] of [[35, 20, 0], [35, 20, 180], [90, 20, 45], [35, 90, 45], [35, -90, 45], [35, 35, 0]]) expect(astronomicalTriangle(phi!, delta!, h!).triangle.ok).toBe(false);
  });
  it('pole-of-date follows the actual rotation pole after latitude edits; edits require an explicit rebind', () => {
    loadCatalogPreset('astronomical-north');
    const old = useObserverStore.getState(), first = useConstructionStore.getState().evaluation['p1'];
    if (first?.kind !== 'point' || first.status !== 'ok') throw new Error('pole');
    useObserverStore.getState().setSite({ ...old.site, latitudeDeg: -33 });
    const e = useConstructionStore.getState().evaluation, p = e['p1'], z = e['p2'];
    if (p?.kind !== 'point' || p.status !== 'ok' || z?.kind !== 'point' || z.status !== 'ok') throw new Error('points');
    expect(angularSeparation(first.direction, p.direction)).toBeLessThan(1e-14);
    expect(angularSeparation(p.direction, z.direction) * 180 / Math.PI).toBeCloseTo(123, 12);
    const before = currentConstruction(useConstructionStore.getState()); useConstructionStore.getState().movePointTo('p1', anglesToVector('equatorial', 0, 0));
    expect(currentConstruction(useConstructionStore.getState())).toBe(before);
    useConstructionStore.getState().rebind('p1', 'inertial'); expect(currentConstruction(useConstructionStore.getState()).objects['p1']).toMatchObject({ binding: 'inertial' });
  });
  it('circumpolar / never-rising reverses with hemisphere; equatorial directions cross and poles can be tangent', () => {
    expect(dailyVisibility(65, 60).kind).toBe('circumpolar'); expect(dailyVisibility(65, -60).kind).toBe('never-rising');
    expect(dailyVisibility(-65, -60).kind).toBe('circumpolar'); expect(dailyVisibility(-65, 60).kind).toBe('never-rising');
    for (const d of [-60, 0, 60]) expect(dailyVisibility(0, d).kind).toBe('crosses');
    expect(dailyVisibility(90, 0).kind).toBe('tangent'); expect(dailyVisibility(65, 25).kind).toBe('tangent');
  });
});
