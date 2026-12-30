import { create } from 'zustand';
import catalog from '../core/experiments/catalog.json';
import { validatePreset, type Preset } from '../core/experiments/schema';
import { buildPreset } from '../core/experiments/build';
import { evaluateConstruction } from '../core/construction/evaluate';
import { pushHistory } from '../core/construction/history';
import { initialToolState } from '../core/construction/tools';
import { DEFAULT_DISPLAY_OPTIONS, type CameraSnapshot } from '../shared/viewTypes';
import { eqjToEqdMatrix, seasonInstant } from '../adapters/astronomyEngine';
import { useConstructionStore, type ConstructionState } from './constructionStore';
import { deriveObserver, useObserverStore, type ObserverState } from './observerStore';
import { useLabStore, type LabState } from './labStore';
import { usePlaybackStore } from './playbackStore';
import { useSkyViewStore } from './skyViewStore';
import { useGnomonStore } from './gnomonStore';
import { useEphemerisStore } from './ephemerisStore';
import { useEclipseStore } from './eclipseStore';
import { useExperimentStore } from './experimentStore';

export const PRESETS: readonly Preset[] = catalog.map(input => { const parsed = validatePreset(input); if (!parsed.ok) throw new Error(`invalid bundled preset ${input.id}`); return parsed.value; });
/** Recover the previous complete experiment state; retain construction history/transient and selection.
 * Kept in memory until explicitly restored; P11 can serialize a recovery checkpoint/provenance. */
interface SceneCheckpoint {
  observer: Pick<ObserverState, 'location' | 'site' | 'utcMs' | 'timeZone'>;
  construction: Pick<ConstructionState, 'history' | 'transient' | 'toolState' | 'selection' | 'radius' | 'farSide' | 'newBinding' | 'message'>;
  lab: Pick<LabState, 'display' | 'panels' | 'stageView'>;
  camera: CameraSnapshot;
  sky: Pick<ReturnType<typeof useSkyViewStore.getState>, 'pointing' | 'fovAxis' | 'fovDeg' | 'aspect' | 'coneEnabled' | 'coneDeg' | 'showFrustumOnSphere' | 'primary'>;
  gnomon: Pick<ReturnType<typeof useGnomonStore.getState>, 'heightM' | 'unit' | 'radiusM' | 'demo' | 'date'>;
  ephemeris: Pick<ReturnType<typeof useEphemerisStore.getState>, 'origin' | 'refraction' | 'traceSpan' | 'traceMode'>;
  playback: Pick<ReturnType<typeof usePlaybackStore.getState>, 'speed' | 'stepSize' | 'windowDuration' | 'window'>;
  active: Preset | null;
  ids: Readonly<Record<string, string>>;
  eclipse: Pick<ReturnType<typeof useEclipseStore.getState>, 'selected' | 'result' | 'request' | 'zoom'>;
}
export interface PresetState {
  revision: number;
  ids: Readonly<Record<string, string>>;
  active: Preset | null; copies: readonly Preset[]; recovery: SceneCheckpoint | null; error: string | null;
  load(input: unknown): boolean; reset(): boolean; restore(): void; makeCopy(): Preset | null;
}
function checkpoint(): SceneCheckpoint {
  const o = useObserverStore.getState(), c = useConstructionStore.getState(), l = useLabStore.getState(), s = useSkyViewStore.getState(), g = useGnomonStore.getState(), e = useEphemerisStore.getState(), p = usePlaybackStore.getState();
  return {
    observer: { location: o.location, site: o.site, utcMs: o.utcMs, timeZone: o.timeZone },
    construction: { history: c.history, transient: c.transient, selection: c.selection, toolState: c.toolState, radius: c.radius, farSide: c.farSide, newBinding: c.newBinding, message: c.message },
    lab: { display: l.display, panels: l.panels, stageView: l.stageView }, camera: l.camera,
    sky: { pointing: s.pointing, fovAxis: s.fovAxis, fovDeg: s.fovDeg, aspect: s.aspect, coneEnabled: s.coneEnabled, coneDeg: s.coneDeg, showFrustumOnSphere: s.showFrustumOnSphere, primary: s.primary },
    gnomon: { heightM: g.heightM, unit: g.unit, radiusM: g.radiusM, demo: g.demo, date: g.date },
    ephemeris: { origin: e.origin, refraction: e.refraction, traceSpan: e.traceSpan, traceMode: e.traceMode },
    playback: { speed: p.speed, stepSize: p.stepSize, windowDuration: p.windowDuration, window: p.window }, active: usePresetStore.getState().active, ids: usePresetStore.getState().ids,
    eclipse: { selected: useEclipseStore.getState().selected, result: useEclipseStore.getState().result, request: useEclipseStore.getState().request, zoom: useEclipseStore.getState().zoom },
  };
}
let copyCounter = 0;
export const usePresetStore = create<PresetState>()((set, get) => ({
  active: null, copies: [], recovery: null, error: null, revision: 0, ids: {},
  load: input => {
    const parsed = validatePreset(input);
    if (!parsed.ok) { set({ error: parsed.error }); return false; }
    // Own the source; editable JSON/caller mutations must never mutate the catalog or active reset definition.
    const preset = structuredClone(parsed.value);
    try {
      const utcMs = preset.time.kind === 'utc' ? preset.time.utcMs : seasonInstant(preset.time.year, preset.time.event);
      const derived = deriveObserver(utcMs, preset.observer);
      const built = buildPreset(preset, { binding: derived.context, eqjToEqd: eqjToEqdMatrix(utcMs), latitudeDeg: preset.observer.latitudeDeg, lastHours: derived.frames.sidereal.lastHours });
      const evaluation = evaluateConstruction(built.construction, derived.context);
      if (Object.values(evaluation).some(e => e.status === 'invalid')) throw new RangeError('invalid preset geometry');
      const recovery = get().recovery ?? checkpoint();
      // All fallible work above; synchronous publication prevents React painting a partially applied scene.
      usePlaybackStore.getState().pause();
      useExperimentStore.getState().cancel();
      useExperimentStore.setState({ input: null, status: 'idle' });
      useEclipseStore.getState().clear();
      useObserverStore.setState({ utcMs, timeZone: preset.timeZone, site: { ...preset.observer }, location: { latitudeDeg: preset.observer.latitudeDeg, longitudeDeg: preset.observer.longitudeDeg, elevationM: preset.observer.heightM, heightDatum: 'ellipsoid', geoidUndulationM: 0 }, ...derived });
      const c = useConstructionStore.getState();
      useConstructionStore.setState({ history: pushHistory(c.history, built.construction, `preset: ${preset.id}`), transient: null, evaluation, selection: built.select, toolState: initialToolState('select'), farSide: false, radius: { enabled: false, value: 1, unit: 'km' }, newBinding: 'inertial', message: null });
      const nextStageView = preset.view === 'eclipses' ? 'experiments' : preset.view;
      const pendingLab =
        preset.view === 'eclipses'
          ? 'eclipses'
          : preset.analemma
            ? 'analemma-events'
            : preset.experiment === 'triangle'
              ? 'sphere-geometry'
              : null;
      useLabStore.setState({ panels: { ...preset.panels }, stageView: nextStageView, pendingExperimentLab: pendingLab, display: { ...DEFAULT_DISPLAY_OPTIONS, showHorizon: preset.frames.includes('horizontal'), showHorizonGrid: preset.experiment === 'daily-motion', showEcliptic: preset.frames.includes('ecliptic'), showGalactic: preset.frames.includes('galactic'), showMeridian: preset.experiment === 'triangle', showBodyTraces: preset.experiment === 'season' || preset.experiment === 'parallax' } });
      useSkyViewStore.setState({ pointing: { azimuthDeg: preset.camera.azimuthDeg, altitudeDeg: preset.camera.altitudeDeg }, fovAxis: 'horizontal', fovDeg: preset.camera.fovDeg, coneEnabled: false, showFrustumOnSphere: true, primary: 'observer' });
      useGnomonStore.setState({ heightM: 1, unit: 'm', radiusM: 5, demo: null, date: null });
      useEphemerisStore.setState({ origin: 'topocentric', refraction: false, traceSpan: 'day', traceMode: 'horizon' });
      usePlaybackStore.getState().setSpeed(preset.playback.speed); usePlaybackStore.getState().setWindowDuration('day');
      useLabStore.getState().issueViewCommand('reset'); useLabStore.getState().issueViewCommand('lookAt', preset.camera.focusEqj);
      set({ active: preset, ids: Object.fromEntries(built.ids), recovery, error: null, revision: get().revision + 1, copies: get().copies.map(p => p.id === preset.id ? preset : p) });
      if (preset.playback.playing) usePlaybackStore.getState().play();
      return true;
    } catch (error) { set({ error: error instanceof Error ? error.message : String(error) }); return false; }
  },
  reset: () => get().active ? get().load(get().active) : false,
  restore: () => {
    const r = get().recovery; if (!r) return;
    usePlaybackStore.getState().pause();
    useEclipseStore.getState().clear();
    useObserverStore.setState({ ...r.observer, ...deriveObserver(r.observer.utcMs, r.observer.site) });
    useConstructionStore.setState({ ...r.construction, evaluation: evaluateConstruction(r.construction.transient ?? r.construction.history.present, useObserverStore.getState().context) });
    useLabStore.setState(
      r.lab.stageView === 'eclipses' || (r.lab.stageView === 'experiments' && r.eclipse.selected !== null)
        ? { ...r.lab, stageView: 'experiments', pendingExperimentLab: 'eclipses' }
        : { ...r.lab, pendingExperimentLab: null },
    );
    useSkyViewStore.setState(r.sky); useGnomonStore.setState(r.gnomon); useEphemerisStore.setState(r.ephemeris);
    usePlaybackStore.setState({ ...r.playback, playing: false, anchor: null });
    useLabStore.getState().restoreCamera(r.camera);
    useEclipseStore.setState({ ...r.eclipse, seedRevision: get().revision + 1 });
    if (r.eclipse.selected) useEclipseStore.getState().refreshLocal();
    set({ active: r.active, ids: r.ids, recovery: null, error: null, revision: get().revision + 1 });
  },
  makeCopy: () => {
    const active = get().active; if (!active) return null;
    let id: string;
    do { id = `copy-${++copyCounter}`; } while (get().copies.some(p => p.id === id) || active.id === id);
    const copy: Preset = { ...structuredClone(active), id, title: { en: `${active.title.en.slice(0, 1980)} · copy`, fa: `${active.title.fa.slice(0, 1980)} · نسخه` } };
    set({ copies: [...get().copies, copy] }); return copy;
  },
}));

/** Public recovery policy: the first pre-experiment scene is kept across switches and resets until restored.
 * The loaded construction is an editable clone; bundled definitions remain read-only. */
export function loadCatalogPreset(id: string): boolean {
  const preset = [...PRESETS, ...usePresetStore.getState().copies].find(p => p.id === id);
  return preset ? usePresetStore.getState().load(preset) : false;
}
