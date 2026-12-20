import { create } from 'zustand';
import { ExperimentService } from './experimentService';
import { useObserverStore } from './observerStore';
import { usePlaybackStore } from './playbackStore';
import { useLabStore } from './labStore';
import type { EclipseOccurrence, EclipseSearchRequest, EclipseSearchResult, LocalEclipse } from '../core/eclipses/model';
import type { Site } from '../core/experiments/schema';

export const siteKey = (site: Site): string => `${site.latitudeDeg}/${site.longitudeDeg}/${site.heightM}`;
interface EclipseState {
  status: 'idle' | 'running' | 'done' | 'cancelled' | 'error'; progress: number; error: string | null;
  request: EclipseSearchRequest | null; result: EclipseSearchResult | null;
  selected: EclipseOccurrence | null; local: LocalEclipse | null; localStatus: 'idle' | 'running' | 'done' | 'cancelled' | 'error'; localError: string | null;
  zoom: number;
  seedRevision: number; autoSelect: boolean;
  seed(request: EclipseSearchRequest, revision: number): void;
  search(request: EclipseSearchRequest, autoSelect?: boolean): void; select(event: EclipseOccurrence, goToPeak?: boolean): void;
  refreshLocal(): void; cancel(): void; clear(): void; seek(utcMs: number): void; setZoom(zoom: number): void;
}
let finderTimer: ReturnType<typeof setTimeout> | undefined, localTimer: ReturnType<typeof setTimeout> | undefined;
export const useEclipseStore = create<EclipseState>()((set, get) => ({
  status: 'idle', progress: 0, error: null, request: null, result: null, selected: null, local: null, localStatus: 'idle', localError: null, zoom: 1, seedRevision: -1, autoSelect: false,
  seed: (request, revision) => { get().cancel(); set({ seedRevision: revision, selected: null, local: null }); get().search(request, true); },
  search: (request, autoSelect = false) => {
    finder.cancel(); clearTimeout(finderTimer);
    set({ status: 'running', progress: 0, error: null, request: structuredClone(request), result: null, autoSelect });
    finderTimer = setTimeout(() => { finder.cancel(); set({ status: 'error', error: 'calculation-time-limit' }); }, 30000);
    finder.request({ kind: 'eclipses', request });
  },
  select: (event, goToPeak = true) => {
    set({ selected: structuredClone(event), local: null });
    if (goToPeak) get().seek(event.peakUtcMs);
    get().refreshLocal();
  },
  refreshLocal: () => {
    const event = get().selected; if (!event) return;
    localService.cancel(); clearTimeout(localTimer);
    set({ local: null, localStatus: 'running', localError: null });
    localTimer = setTimeout(() => { localService.cancel(); set({ localStatus: 'error', localError: 'calculation-time-limit' }); }, 30000);
    localService.request({ kind: 'eclipse-local', event, site: { ...useObserverStore.getState().site } });
  },
  cancel: () => { finder.cancel(); localService.cancel(); clearTimeout(finderTimer); clearTimeout(localTimer); set({ status: get().status === 'running' ? 'cancelled' : get().status, localStatus: get().localStatus === 'running' ? 'cancelled' : get().localStatus }); },
  clear: () => { get().cancel(); set({ status: 'idle', progress: 0, error: null, request: null, result: null, selected: null, local: null, localStatus: 'idle', localError: null, zoom: 1, seedRevision: -1, autoSelect: false }); },
  seek: utcMs => { usePlaybackStore.getState().pause(); useObserverStore.getState().setUtcMs(utcMs); usePlaybackStore.getState().setWindowDuration('day'); useLabStore.getState().setStageView('eclipses'); },
  setZoom: zoom => { if (Number.isFinite(zoom)) set({ zoom: Math.max(.25, Math.min(8, zoom)) }); },
}));
const worker = () => new Worker(new URL('./experiment.worker.ts', import.meta.url), { type: 'module' });
const finder = new ExperimentService(worker, message => {
  if (message.kind === 'progress') { useEclipseStore.setState({ progress: message.fraction }); return; }
  clearTimeout(finderTimer);
  if (message.kind === 'error') useEclipseStore.setState({ status: 'error', error: message.message });
  else if (message.value.kind === 'eclipses') {
    const result = message.value.result; useEclipseStore.setState({ status: 'done', progress: 1, result });
    if (useEclipseStore.getState().autoSelect && result.kind === 'found' && result.events[0]) useEclipseStore.getState().select(result.events[0], false);
  }
});
const localService = new ExperimentService(worker, message => {
  if (message.kind === 'progress') return;
  clearTimeout(localTimer);
  if (message.kind === 'error') useEclipseStore.setState({ localStatus: 'error', localError: message.message });
  else if (message.value.kind === 'eclipse-local') {
    const value = message.value.value, selected = useEclipseStore.getState().selected;
    if (selected?.peakUtcMs === value.event.peakUtcMs && siteKey(value.site) === siteKey(useObserverStore.getState().site)) useEclipseStore.setState({ localStatus: 'done', local: value });
  }
});
// The map, named sites and numeric observer editor all use this single store. Never show stale local annotations.
useObserverStore.subscribe((next, previous) => { if (siteKey(next.site) !== siteKey(previous.site)) useEclipseStore.getState().refreshLocal(); });
