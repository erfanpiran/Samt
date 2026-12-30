import { createHistory } from '../core/construction/history';
import { evaluateConstruction } from '../core/construction/evaluate';
import { initialToolState } from '../core/construction/tools';
import { EMPTY_CONSTRUCTION } from '../core/construction/model';
import { PROJECT_CONVENTIONS, type ProjectDocument, type SceneInputs } from '../core/projects/model';
import { validateProject } from '../core/projects/schema';
import { firstEclipse, localEclipse } from '../adapters/astronomyEngine';
import { useObserverStore, deriveObserver, siteOf } from './observerStore';
import { useConstructionStore } from './constructionStore';
import { useLabStore } from './labStore';
import { useSkyViewStore } from './skyViewStore';
import { useGnomonStore } from './gnomonStore';
import { useEphemerisStore, refreshTraces } from './ephemerisStore';
import { usePlaybackStore } from './playbackStore';
import { usePresetStore } from './presetStore';
import { useExperimentStore } from './experimentStore';
import { useEclipseStore } from './eclipseStore';
import { useAnalyticalSatelliteStore } from './analyticalSatelliteStore';
import { executeExperiment } from './experimentJobs';

export function captureScene(): SceneInputs {
  const o = useObserverStore.getState(), c = useConstructionStore.getState(), l = useLabStore.getState(), s = useSkyViewStore.getState(), g = useGnomonStore.getState(), e = useEphemerisStore.getState(), p = usePlaybackStore.getState(), preset = usePresetStore.getState(), eclipse = useEclipseStore.getState(), kepler = useAnalyticalSatelliteStore.getState();
  const experiment = useExperimentStore.getState().input;
  const includeKepler = kepler.satellites.some((sat) => sat.visible) || kepler.satellites.length > 1 || c.history.present.order.some((id) => c.history.present.objects[id]?.kind === 'point' && (c.history.present.objects[id] as { binding?: string }).binding === 'satellite');
  return structuredClone({
    observer: { location: o.location, utcMs: o.utcMs, timeZone: o.timeZone }, construction: c.transient ?? c.history.present, selection: c.selection,
    constructionSettings: { farSide: c.farSide, newBinding: c.newBinding, radius: c.radius },
    lab: { display: l.display, panels: l.panels, stageView: l.stageView === 'satellites' ? 'sphere' : l.stageView }, camera: { yawDeg: l.camera.yawDeg, pitchDeg: l.camera.pitchDeg, zoom: l.camera.zoom },
    sky: { pointing: s.pointing, fovAxis: s.fovAxis, fovDeg: s.fovDeg, aspect: s.aspect, coneEnabled: s.coneEnabled, coneDeg: s.coneDeg, showFrustumOnSphere: s.showFrustumOnSphere, primary: s.primary },
    gnomon: { heightM: g.heightM, unit: g.unit, radiusM: g.radiusM, demo: g.demo, date: g.date },
    ephemeris: { origin: e.origin, refraction: e.refraction, traceSpan: e.traceSpan, traceMode: e.traceMode },
    playback: { speed: p.speed, stepSize: p.stepSize, windowDuration: p.windowDuration, window: p.window },
    preset: { active: preset.active, copies: preset.copies, ids: preset.ids }, experiment: experiment?.kind === 'events' || experiment?.kind === 'analemma' ? experiment : null,
    eclipse: { selected: eclipse.selected ? { type: eclipse.selected.type, peakUtcMs: eclipse.selected.peakUtcMs } : null, request: eclipse.request, zoom: eclipse.zoom },
    ...(includeKepler ? { keplerianSatellites: { items: kepler.satellites, activeId: kepler.activeId } } : {}),
  });
}
export function captureRecovery(): SceneInputs | null {
  const r = usePresetStore.getState().recovery;
  if (!r) return null;
  const s = captureScene();
  return structuredClone({ ...s, observer: { location: r.observer.location, utcMs: r.observer.utcMs, timeZone: r.observer.timeZone }, construction: r.construction.transient ?? r.construction.history.present, selection: r.construction.selection,
    constructionSettings: { farSide: r.construction.farSide, newBinding: r.construction.newBinding, radius: r.construction.radius }, lab: { ...r.lab, stageView: r.lab.stageView === 'satellites' ? 'sphere' : r.lab.stageView },
    camera: { yawDeg: r.camera.yawDeg, pitchDeg: r.camera.pitchDeg, zoom: r.camera.zoom }, sky: { ...s.sky, ...r.sky }, gnomon: r.gnomon, ephemeris: r.ephemeris, playback: r.playback,
    preset: { active: r.active, ids: r.ids, copies: s.preset.copies }, experiment: null, eclipse: { selected: r.eclipse.selected ? { type: r.eclipse.selected.type, peakUtcMs: r.eclipse.selected.peakUtcMs } : null, request: r.eclipse.request, zoom: r.eclipse.zoom } });
}
export function makeProject(softwareVersion: string, experimentId: string, timestampUtc = new Date().toISOString()): ProjectDocument {
  const input: ProjectDocument = { format: 'sal.project', version: 1, experimentId, softwareVersion, timestampUtc, conventions: PROJECT_CONVENTIONS, scene: captureScene(), recovery: captureRecovery() };
  const parsed = validateProject(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}
/** All fallible calculations happen before publication. Cached file values are never accepted. */
export function prepareScene(s: SceneInputs) {
  const site = siteOf(s.observer.location), derived = deriveObserver(s.observer.utcMs, site);
  const evaluation = evaluateConstruction(s.construction, derived.context);
  let selected = null;
  if (s.eclipse.selected) {
    selected = firstEclipse(s.eclipse.selected.type, s.eclipse.selected.peakUtcMs - 86400000);
    if (Math.abs(selected.peakUtcMs - s.eclipse.selected.peakUtcMs) > 1000) throw new Error('eclipse-identity-mismatch');
  }
  const local = selected ? localEclipse(selected, site) : null;
  const result = s.experiment ? executeExperiment(s.experiment, () => undefined) : null;
  const eclipseResult = s.eclipse.request ? executeExperiment({ kind: 'eclipses', request: s.eclipse.request }, () => undefined) : null;
  return { site, derived, evaluation, selected, local, result, eclipseResult };
}
export function applyProject(input: unknown): ProjectDocument {
  const parsed = validateProject(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const doc = parsed.value, s = doc.scene, ready = prepareScene(s), recovery = doc.recovery ? prepareScene(doc.recovery) : null;
  usePlaybackStore.getState().pause(); useExperimentStore.getState().cancel(); useEclipseStore.getState().clear();
  const revision = usePresetStore.getState().revision + 1;
  usePresetStore.setState({ active: s.preset.active, copies: s.preset.copies, ids: s.preset.ids, revision, error: null, recovery: doc.recovery && recovery ? {
    observer: { ...doc.recovery.observer, site: recovery.site },
    construction: { ...doc.recovery.constructionSettings, history: createHistory(doc.recovery.construction), transient: null, selection: doc.recovery.selection, toolState: initialToolState('select'), message: null },
    lab: doc.recovery.lab, camera: { ...doc.recovery.camera, centerRaDeg: undefined, centerDecDeg: 0 }, sky: doc.recovery.sky, gnomon: doc.recovery.gnomon, ephemeris: doc.recovery.ephemeris, playback: doc.recovery.playback,
    active: doc.recovery.preset.active, ids: doc.recovery.preset.ids, eclipse: { selected: recovery.selected, result: recovery.eclipseResult?.kind === 'eclipses' ? recovery.eclipseResult.result : null, request: doc.recovery.eclipse.request, zoom: doc.recovery.eclipse.zoom },
  } : null });
  useObserverStore.setState({ ...s.observer, site: ready.site, ...ready.derived });
  useConstructionStore.setState({ history: createHistory(s.construction), transient: null, selection: s.selection, evaluation: ready.evaluation, ...s.constructionSettings, toolState: initialToolState('select'), message: null });
  useLabStore.setState(s.lab); useLabStore.getState().restoreCamera({ ...s.camera, centerRaDeg: undefined, centerDecDeg: 0 });
  useSkyViewStore.setState(s.sky); useGnomonStore.setState(s.gnomon); useEphemerisStore.setState({ ...s.ephemeris, traces: {} });
  usePlaybackStore.setState({ ...s.playback, playing: false, anchor: null });
  useExperimentStore.setState({ input: s.experiment, result: ready.result, status: ready.result ? 'done' : 'idle', progress: ready.result ? 1 : 0, error: null });
  useEclipseStore.setState({ selected: ready.selected, local: ready.local, localStatus: ready.local ? 'done' : 'idle', request: s.eclipse.request, result: ready.eclipseResult?.kind === 'eclipses' ? ready.eclipseResult.result : null, status: ready.eclipseResult ? 'done' : 'idle', seedRevision: revision, zoom: s.eclipse.zoom });
  if (s.keplerianSatellites) {
    useAnalyticalSatelliteStore.getState().replaceAll(s.keplerianSatellites.items, s.keplerianSatellites.activeId);
    useConstructionStore.getState().reevaluate();
  } else {
    useAnalyticalSatelliteStore.getState().resetAll();
  }
  refreshTraces();
  return doc;
}
export function blankProject(version: string, id: string): ProjectDocument {
  // Discard must work even when the old labels/provenance cannot be saved (e.g. credential-like prose).
  const doc: ProjectDocument = { format: 'sal.project', version: 1, experimentId: id, softwareVersion: version, timestampUtc: new Date().toISOString(), conventions: PROJECT_CONVENTIONS, scene: captureScene(), recovery: null };
  doc.scene.construction = structuredClone(EMPTY_CONSTRUCTION); doc.scene.selection = []; doc.scene.preset = { active: null, copies: [], ids: {} }; doc.scene.experiment = null; doc.scene.eclipse = { selected: null, request: null, zoom: 1 }; doc.recovery = null;
  doc.scene.constructionSettings = { farSide: false, newBinding: 'inertial', radius: { enabled: false, value: 1, unit: 'km' } }; doc.scene.gnomon.date = null;
  const parsed = validateProject(doc); if (!parsed.ok) throw new Error(parsed.error);
  return parsed.value;
}
export const projectSources = [useObserverStore, useConstructionStore, useLabStore, useSkyViewStore, useGnomonStore, useEphemerisStore, usePlaybackStore, usePresetStore, useExperimentStore, useEclipseStore] as const;
