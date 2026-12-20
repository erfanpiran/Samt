import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { applyProject, blankProject, makeProject, captureScene, prepareScene } from '../../../src/state/projectScene';
import { parseProject, validateProject } from '../../../src/core/projects/schema';
import { exportExperiment, csvCell } from '../../../src/state/projectExport';
import { usePresetStore, loadCatalogPreset } from '../../../src/state/presetStore';
import { useConstructionStore } from '../../../src/state/constructionStore';
import { useObserverStore } from '../../../src/state/observerStore';
import { useGnomonStore } from '../../../src/state/gnomonStore';
import { usePlaybackStore } from '../../../src/state/playbackStore';
import { firstEclipse } from '../../../src/adapters/astronomyEngine';
import { createHistory } from '../../../src/core/construction/history';
import { normalizeKnownNonZero } from '../../../src/core/geometry/vector';
import type { ProjectDocument } from '../../../src/core/projects/model';
beforeEach(() => {
  vi.useFakeTimers(); usePlaybackStore.getState().pause();
  usePresetStore.setState(usePresetStore.getInitialState()); useConstructionStore.setState(useConstructionStore.getInitialState());
  loadCatalogPreset('octant'); useGnomonStore.setState({ date: '2026-03-20' });
});
afterEach(() => { usePlaybackStore.getState().pause(); vi.useRealTimers(); });
const project = () => makeProject('0.1.3', 'p11-fixture', '2026-10-04T00:00:00.000Z');
it('New can discard unsavable credential-like labels without saving or serializing the previous scene', () => {
  const c = structuredClone(useConstructionStore.getState().history.present);
  Object.assign(c.objects.p1!, { label: 'token=privateValue' }); useConstructionStore.setState({ history: createHistory(c) });
  expect(() => project()).toThrow('credential-text');
  const blank = blankProject('0.1.3', 'new-project'); expect(blank.scene.construction.order).toEqual([]); expect(blank.recovery).toBeNull();
  applyProject(blank); expect(captureScene().construction.order).toEqual([]);
});
it('open -> recompute -> save -> open preserves all inputs and analytic octant values', () => {
  const doc = project(), s = doc.scene;
  s.observer.location = { latitudeDeg: 35, longitudeDeg: 51, elevationM: 1190, heightDatum: 'msl', geoidUndulationM: 17 };
  s.ephemeris.refraction = true; s.sky.fovDeg = 41; s.sky.pointing = { azimuthDeg: 123, altitudeDeg: -15 }; s.sky.coneDeg = 180;
  s.gnomon = { heightM: 2, radiusM: 7, unit: 'cm', demo: 'west', date: '2026-03-20' }; s.camera = { yawDeg: 31, pitchDeg: 21, zoom: 2 }; s.lab.stageView = 'gnomon'; s.lab.panels.inspector = false;
  const original = structuredClone(s);
  applyProject(JSON.parse(JSON.stringify(doc)));
  expect(captureScene()).toEqual(original); expect(useObserverStore.getState().site.heightM).toBe(1207); expect(usePlaybackStore.getState().playing).toBe(false);
  const before = useConstructionStore.getState().evaluation;
  const saved = project(); applyProject(saved); expect(captureScene()).toEqual(original); expect(useConstructionStore.getState().evaluation).toEqual(before);
  const triangle = Object.values(before).find(o => o.kind === 'triangle');
  expect(triangle?.status).toBe('ok'); if (triangle?.status === 'ok' && triangle.kind === 'triangle') { expect(triangle.triangle.solidAngle).toBeCloseTo(Math.PI / 2, 14); expect(triangle.triangle.angleSum).toBeCloseTo(3 * Math.PI / 2, 14); }
  expect(usePresetStore.getState().recovery).not.toBeNull(); usePresetStore.getState().restore();
  expect(captureScene().construction).toEqual(doc.recovery?.construction);
});
it('live Sun/Moon, fixed snapshots, horizon and of-date bindings recompute without stale cached values', () => {
  const doc = project(), c = doc.scene.construction, site = prepareScene(doc.scene).site;
  const snapshot = { body: 'moon' as const, origin: 'topocentric' as const, utcMs: doc.scene.observer.utcMs, site, distanceKm: 380000 };
  const objects = { ...c.objects, p4: { kind: 'point' as const, id: 'p4', label: 'خورشید', binding: 'body' as const, vector: normalizeKnownNonZero([1, 0, 0]), link: { body: 'sun' as const, origin: 'topocentric' as const } }, p5: { kind: 'point' as const, id: 'p5', label: 'ماه ثابت', binding: 'inertial' as const, vector: normalizeKnownNonZero([0, 1, 0]), snapshot }, p6: { kind: 'point' as const, id: 'p6', label: 'zenith', binding: 'horizon' as const, vector: normalizeKnownNonZero([0, 0, 1]) }, p7: { kind: 'point' as const, id: 'p7', label: 'pole', binding: 'pole-of-date' as const, vector: normalizeKnownNonZero([0, 0, 1]) } };
  doc.scene.construction = { ...c, objects, order: [...c.order, 'p4', 'p5', 'p6', 'p7'], counters: { ...c.counters, point: 7 } };
  applyProject(doc); const a = useConstructionStore.getState().evaluation;
  doc.scene.observer.utcMs += 12 * 3600000; applyProject(doc); const b = useConstructionStore.getState().evaluation;
  expect(b.p4).not.toEqual(a.p4); expect(b.p5).toEqual(a.p5); expect(b.p6).not.toEqual(a.p6);
  expect(captureScene().construction.objects.p5).toEqual(objects.p5);
});
it('invalid import never changes any published scene or history', () => {
  const original = captureScene(), history = useConstructionStore.getState().history;
  const mutations: ((d: Record<string, unknown>) => void)[] = [d => { d.version = 999; }, d => { d.execute = 'fetch()'; }, d => { (d.scene as ProjectDocument['scene']).observer.utcMs = NaN; }, d => { (d.scene as ProjectDocument['scene']).sky.fovDeg = Infinity; }, d => { (d.scene as ProjectDocument['scene']).construction = { ...project().scene.construction, order: ['missing'] }; }, d => { (d.scene as ProjectDocument['scene']).selection = ['missing']; }, d => { (d.scene as ProjectDocument['scene']).gnomon.date = '2026-02-30'; }];
  for (const mutate of mutations) { const d = project() as unknown as Record<string, unknown>; mutate(d); expect(validateProject(d).ok).toBe(false); expect(() => applyProject(d)).toThrow(); expect(captureScene()).toEqual(original); expect(useConstructionStore.getState().history).toBe(history); }
  const missing = project(); const o = Object.values(missing.scene.construction.objects).find(o => o.kind === 'triangle'); if (o?.kind === 'triangle') (o as unknown as { vertices: string[] }).vertices = ['p1', 'p2', 'p999']; expect(validateProject(missing).ok).toBe(false);
  expect(parseProject('{"format":').ok).toBe(false); expect(parseProject(' '.repeat(2 * 1024 * 1024 + 1))).toEqual({ ok: false, error: 'too-large' });
});
it('rejects unsafe IDs/counters, unknown nested fields, cached measurements and credential text', () => {
  const mutations: ((d: ProjectDocument) => void)[] = [d => { d.scene.construction = { ...d.scene.construction, counters: { ...d.scene.construction.counters, point: 0 } }; }, d => { Object.assign(d.scene.camera, { gpu: {} }); }, d => { Object.assign(d.scene, { evaluation: {} }); }, d => { Object.assign(d.scene.construction.objects.p1!, { id: '../escape' }); }, d => { Object.assign(d.scene.construction.objects.p1!, { label: 'api_key=secretTokenValue' }); }, d => { Object.assign(d.scene.construction.objects.p1!, { vector: [10, 0, 0] }); }];
  for (const mutate of mutations) { const d = project(); mutate(d); expect(validateProject(d).ok).toBe(false); }
  expect(validateProject({ ...project(), version: 0 })).toEqual({ ok: false, error: 'unsupported-version' }); // v1 is the first format: no invented v0 migration.
});
it('recomputes selected eclipse contacts and classification from identity', () => {
  const doc = project(), selected = firstEclipse('solar', Date.UTC(2024, 3, 1));
  doc.scene.eclipse.selected = { type: selected.type, peakUtcMs: selected.peakUtcMs };
  const prepared = prepareScene(doc.scene);
  // Search start changes sub-centimetre solver convergence in peakLocation; persisted identity is UTC/type.
  expect(prepared.selected).toMatchObject({ type: selected.type, kind: selected.kind, peakUtcMs: selected.peakUtcMs, contacts: selected.contacts });
  expect(prepared.local?.event).toEqual(prepared.selected);
  const rows = exportExperiment(doc, 'scientific-view').rows;
  expect(rows.filter(r => /Shadow\.transverse/.test(r.quantity)).every(r => r.unit === 'km')).toBe(true);
  doc.scene.eclipse.selected.peakUtcMs += 60000; expect(() => applyProject(doc)).toThrow('eclipse-identity-mismatch');
});
it('CSV is spreadsheet safe, UTF-8 and retains unrounded numerical values; immutable report agrees', () => {
  expect(csvCell(' =SUM(A1)')).toBe('"\' =SUM(A1)"'); expect(csvCell('-1.234')).toBe('"\'-1.234"'); expect(csvCell(-1.234)).toBe('-1.234'); expect(csvCell('نام,"الف"\nب')).toBe('"نام,""الف""\nب"');
  const doc = project(); const outputs = exportExperiment(doc, 'scientific-view');
  useObserverStore.getState().setUtcMs(doc.scene.observer.utcMs + 600000);
  expect(exportExperiment(doc, 'scientific-view').csv).toBe(outputs.csv);
  const row = outputs.rows.find(r => r.quantity === 'triangle.solidAngle'); expect(row?.value).toBeCloseTo(Math.PI / 2, 14); expect(row?.unit).toBe('sr'); expect(outputs.csv).toContain(String(row?.value)); expect(outputs.markdown).toContain(String(row?.value));
  expect(outputs.markdown).toContain('type: astronomy-experiment'); expect(outputs.markdown).toContain(new Date(doc.scene.observer.utcMs).toISOString()); expect(outputs.markdown).toContain('Linked output files'); expect(outputs.rows.some(r => r.record === 'gnomon-trace' && r.unit === 'm')).toBe(true);
});
it('preserves classified degenerate geometry as inputs, not fabricated valid measurements', () => {
  const doc = project(); const c = structuredClone(doc.scene.construction); Object.assign(c.objects.p2!, { vector: [1, 0, 0] }); doc.scene.construction = c;
  applyProject(doc); expect(Object.values(useConstructionStore.getState().evaluation).some(e => e.status === 'invalid')).toBe(true);
  expect(useConstructionStore.getState().history).toEqual(createHistory(c));
});
it('checked-in example reproduces its CSV and Markdown values', () => {
  const path = 'docs/examples/p11/';
  const parsed = parseProject(readFileSync(`${path}experiment.sal.json`, 'utf8')); expect(parsed.ok).toBe(true); if (!parsed.ok) return;
  const outputs = exportExperiment(parsed.value, 'scientific-view');
  // Git normalizes checked-in text to LF; runtime CSV intentionally uses CRLF.
  const saved = readFileSync(`${path}measurements.csv`, 'utf8').split(/\r?\n/), regenerated = outputs.csv.split('\r\n');
  expect(saved.length).toBe(regenerated.length);
  let maxRelative = 0;
  for (let i = 1; i < saved.length - 1; i++) {
    const row = outputs.rows[i - 1]!;
    if (typeof row.value !== 'number') { expect(regenerated[i]).toBe(saved[i]); continue; }
    // Every nonnumeric field remains byte-exact. Native Electron and Node use different V8 math libraries.
    const end = saved[i]!.lastIndexOf(','), start = saved[i]!.lastIndexOf(',', end - 1);
    const value = Number(saved[i]!.slice(start + 1, end));
    expect(saved[i]!.slice(0, start)).toBe(regenerated[i]!.slice(0, start)); expect(saved[i]!.slice(end)).toBe(regenerated[i]!.slice(regenerated[i]!.lastIndexOf(',')));
    const relative = Math.abs(value - row.value) / Math.max(1, Math.abs(value)); maxRelative = Math.max(maxRelative, relative);
    // 1e-12 relative roundoff contract, far below existing physical reference tolerances. Raw values stay unrounded.
    expect(relative, `${row.record}/${row.quantity}`).toBeLessThanOrEqual(1e-12);
  }
  console.info(`P11 cross-V8 maximum scaled difference: ${maxRelative}`);
  const normalizeShadow = (text: string) => text.replace(/Current shadow: \{[^\n]*\}\./, 'Current shadow: numerically checked in CSV.');
  expect(normalizeShadow(outputs.markdown)).toBe(normalizeShadow(readFileSync(`${path}report.md`, 'utf8')));
});
