import { create } from 'zustand';
import { bodyState, eqjToEnuMatrix, type BodyId, type BodyOrigin } from '../adapters/astronomyEngine';
import { applyMatrix } from '../core/coordinates/frames';
import type { Vec3 } from '../core/geometry/vector';
import { traceGrid } from '../core/time/playback';
import { useLabStore } from './labStore';
import { useObserverStore } from './observerStore';
import { TraceService, type TraceRequest } from './traceService';

/**
 * Sun/Moon display settings and traces (P05).
 * - `origin`: which data product the sphere shows (default topocentric = as seen by the observer). Readouts always
 *   show both origins with their labels.
 * - `refraction`: display-only apparent altitude (default OFF); geometric altitude is always kept and shown.
 * - Traces sample the selected origin on a grid aligned to its step, centred on the current instant:
 *     'inertial' = EQJ directions at each sample (path among the stars),
 *     'horizon'  = local ENU directions at each sample (path in the observer's sky), drawn against the CURRENT horizon.
 */

export type TraceSpan = 'off' | 'day' | 'week' | 'month' | 'year';
export type TraceMode = 'inertial' | 'horizon';

export const TRACE_SPANS: Readonly<Record<Exclude<TraceSpan, 'off'>, { halfMs: number; stepMs: number }>> = {
  day: { halfMs: 12 * 3_600_000, stepMs: 10 * 60_000 },
  week: { halfMs: 3.5 * 86_400_000, stepMs: 3_600_000 },
  month: { halfMs: 15 * 86_400_000, stepMs: 3 * 3_600_000 },
  year: { halfMs: 182.5 * 86_400_000, stepMs: 86_400_000 },
};

export interface BodyTrace {
  /** 'eqj': EQJ directions; 'enu': local East/North/Up directions (to be drawn with the current horizon rotation). */
  readonly space: 'eqj' | 'enu';
  readonly points: readonly Vec3[];
  readonly times: readonly number[];
  readonly key: string;
}

export interface EphemerisState {
  origin: BodyOrigin;
  refraction: boolean;
  traceSpan: TraceSpan;
  traceMode: TraceMode;
  traces: Partial<Record<BodyId, BodyTrace>>;
  tracePending: boolean;
  setOrigin(origin: BodyOrigin): void;
  setRefraction(enabled: boolean): void;
  setTraceSpan(span: TraceSpan): void;
  setTraceMode(mode: TraceMode): void;
}

export const useEphemerisStore = create<EphemerisState>()((set) => ({
  origin: 'topocentric',
  refraction: false,
  traceSpan: 'day',
  traceMode: 'horizon',
  traces: {},
  tracePending: false,
  setOrigin: (origin) => set({ origin }),
  setRefraction: (refraction) => set({ refraction }),
  setTraceSpan: (traceSpan) => set({ traceSpan }),
  setTraceMode: (traceMode) => set({ traceMode }),
}));

// ---- trace scheduling ---------------------------------------------------------------------------------------------

const pendingKeys = new Map<BodyId, string>();
const requestMeta = new Map<string, { body: BodyId; space: 'eqj' | 'enu'; times: readonly number[] }>();

export const traceService = new TraceService({
  schedule: (task) => setTimeout(task, 0),
  onResult: (results, generation) => {
    if (generation !== traceService.currentGeneration) return;
    const traces: Partial<Record<BodyId, BodyTrace>> = {};
    for (const [key, points] of results) {
      const meta = requestMeta.get(key);
      if (meta) traces[meta.body] = { space: meta.space, points, times: meta.times, key };
    }
    useEphemerisStore.setState({ traces, tracePending: false });
  },
});

/** Builds the trace requests for the current state; returns null when nothing needs to change. */
function traceRequests(): TraceRequest[] | null {
  const { origin, traceSpan, traceMode, traces, tracePending } = useEphemerisStore.getState();
  const { display } = useLabStore.getState();
  const { utcMs, site } = useObserverStore.getState();
  const bodies: BodyId[] = display.showBodyTraces && traceSpan !== 'off' ? (['sun', 'moon'] as const).filter((b) => (b === 'sun' ? display.showSun : display.showMoon)) : [];
  if (bodies.length === 0) {
    pendingKeys.clear();
    requestMeta.clear();
    traceService.cancel();
    // Cancellation before the first result has no trace objects to clear, but still
    // must release the pending flag used by coherent project export/checkpoints.
    if (Object.keys(traces).length > 0 || useEphemerisStore.getState().tracePending) useEphemerisStore.setState({ traces: {}, tracePending: false });
    return null;
  }
  const { halfMs, stepMs } = TRACE_SPANS[traceSpan as Exclude<TraceSpan, 'off'>];
  const times = traceGrid(utcMs, halfMs, stepMs);
  const siteKey = `${site.latitudeDeg},${site.longitudeDeg},${site.heightM}`;
  const space = traceMode === 'horizon' ? 'enu' : 'eqj';
  const requests = bodies.map<TraceRequest>((body) => ({
    key: `${body}|${space}|${origin}|${siteKey}|${traceSpan}|${times[0]}|${times.length}`,
    times,
    samplePrefix: `${body}|${origin}|${siteKey}|${space}`,
    compute: (t) => {
      const direction = bodyState(body, origin, t, site).direction;
      return space === 'eqj' ? direction : applyMatrix(eqjToEnuMatrix(t, site), direction);
    },
  }));
  const unchanged = requests.length === pendingKeys.size && requests.every((r, i) => pendingKeys.get(bodies[i]!) === r.key);
  // A project restore clears derived traces. Matching previous request keys alone
  // do not mean the result is still present (or a job is still producing it).
  if (unchanged && (tracePending || requests.every((r, i) => traces[bodies[i]!]?.key === r.key))) return null;
  pendingKeys.clear();
  requestMeta.clear();
  requests.forEach((r, i) => {
    pendingKeys.set(bodies[i]!, r.key);
    requestMeta.set(r.key, { body: bodies[i]!, space, times });
  });
  return requests;
}

export function refreshTraces(): void {
  const requests = traceRequests();
  if (!requests) return;
  useEphemerisStore.setState({ tracePending: true });
  traceService.request(requests);
}

useObserverStore.subscribe((next, previous) => {
  if (next.utcMs !== previous.utcMs || next.site !== previous.site) refreshTraces();
});
useLabStore.subscribe((next, previous) => {
  if (next.display !== previous.display) refreshTraces();
});
useEphemerisStore.subscribe((next, previous) => {
  if (next.origin !== previous.origin || next.traceSpan !== previous.traceSpan || next.traceMode !== previous.traceMode) refreshTraces();
});

// Initial traces for the start-up state.
refreshTraces();
