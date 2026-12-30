import { create } from 'zustand';
import { bodyState, eqjToEnuMatrix, type BodyId, type BodyOrigin } from '../adapters/astronomyEngine';
import { applyMatrix } from '../core/coordinates/frames';
import { buildClosedMoonOrbitCircleFromCentral, closeLoopPoints } from '../core/coordinates/moonOrbit';
import type { Vec3 } from '../core/geometry/vector';
import { SIDEREAL_MONTH_MS, TROPICAL_YEAR_MS, traceGrid } from '../core/time/playback';
import { useLabStore } from './labStore';
import { useObserverStore } from './observerStore';
import { TraceService, type TraceRequest } from './traceService';

/**
 * Sun/Moon display settings and traces (P05, refined in v1.1).
 * - `origin`: which data product the body marker & readouts show (default topocentric = as seen by the observer).
 * - `refraction`: display-only apparent altitude (default OFF); geometric altitude is always kept and shown.
 * - Traces stay strictly frame-consistent and alias-free:
 *     'horizon' (day / week) = local ENU directions at dense steps (10 min / 20 min) drawn against the CURRENT horizon.
 *     'inertial' (all spans) & multi-week ('month' / 'year') = geocentric apparent EQJ directions (no diurnal
 *       parallax wobble and no 24 h aliasing chords). The Moon's orbital trace spans one true sidereal month
 *       (~27.32 d centered on utcMs at 2 h steps) so its ~5.14° inclination and nodal regression remain crisp.
 */

export type TraceSpan = 'off' | 'day' | 'week' | 'month' | 'year';
export type TraceMode = 'inertial' | 'horizon';

export const TRACE_SPANS: Readonly<Record<Exclude<TraceSpan, 'off'>, { halfMs: number; stepMs: number }>> = {
  day: { halfMs: 12 * 3_600_000, stepMs: 10 * 60_000 },
  week: { halfMs: 3.5 * 86_400_000, stepMs: 20 * 60_000 },
  month: { halfMs: 15 * 86_400_000, stepMs: 3 * 3_600_000 },
  year: { halfMs: TROPICAL_YEAR_MS / 2, stepMs: 86_400_000 },
};

const LUNAR_DAY_HALF_MS = 12.4206 * 3_600_000;

/** Exact closed 360° instantaneous diurnal circle through `rNowEnu` around the celestial pole `ncpEnu`. */
function buildClosedDiurnalCircle(rNowEnu: Vec3, ncpEnu: Vec3, segments = 180): Vec3[] {
  const kLen = Math.hypot(ncpEnu[0], ncpEnu[1], ncpEnu[2]) || 1;
  const kx = ncpEnu[0] / kLen;
  const ky = ncpEnu[1] / kLen;
  const kz = ncpEnu[2] / kLen;
  const rLen = Math.hypot(rNowEnu[0], rNowEnu[1], rNowEnu[2]) || 1;
  const rx = rNowEnu[0] / rLen;
  const ry = rNowEnu[1] / rLen;
  const rz = rNowEnu[2] / rLen;
  const kDotR = kx * rx + ky * ry + kz * rz;
  const cx = ky * rz - kz * ry;
  const cy = kz * rx - kx * rz;
  const cz = kx * ry - ky * rx;
  const pts: Vec3[] = [];
  for (let i = 0; i < segments; i += 1) {
    const theta = (2 * Math.PI * i) / segments;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    const oneMinusC = 1 - c;
    pts.push([
      rx * c + cx * s + kx * kDotR * oneMinusC,
      ry * c + cy * s + ky * kDotR * oneMinusC,
      rz * c + cz * s + kz * kDotR * oneMinusC,
    ]);
  }
  pts.push([pts[0]![0], pts[0]![1], pts[0]![2]]);
  return pts;
}

export interface TracePlan {
  readonly halfMs: number;
  readonly stepMs: number;
  readonly space: 'eqj' | 'enu';
  readonly sampleOrigin: BodyOrigin;
}

/** Pure trace configuration preventing diurnal-parallax wobble and multi-day horizon aliasing. */
export function resolveTracePlan(body: BodyId, span: Exclude<TraceSpan, 'off'>, mode: TraceMode, origin: BodyOrigin): TracePlan {
  const useOrbital = mode === 'inertial' || span === 'month' || span === 'year';
  if (!useOrbital) {
    return {
      halfMs: body === 'moon' && span === 'day' ? LUNAR_DAY_HALF_MS : TRACE_SPANS[span].halfMs,
      stepMs: span === 'day' ? 10 * 60_000 : 20 * 60_000,
      space: 'enu',
      sampleOrigin: origin,
    };
  }
  if (body === 'moon') {
    // Always produce a complete closed 360° instantaneous lunar orbital great circle (0° seam gap).
    return { halfMs: SIDEREAL_MONTH_MS / 2, stepMs: 2 * 3_600_000, space: 'eqj', sampleOrigin: 'geocentric' };
  }
  if (span === 'day') return { halfMs: 12 * 3_600_000, stepMs: 10 * 60_000, space: 'eqj', sampleOrigin: 'geocentric' };
  if (span === 'week') return { halfMs: 3.5 * 86_400_000, stepMs: 3_600_000, space: 'eqj', sampleOrigin: 'geocentric' };
  if (span === 'month') return { halfMs: 15 * 86_400_000, stepMs: 3 * 3_600_000, space: 'eqj', sampleOrigin: 'geocentric' };
  return { halfMs: TROPICAL_YEAR_MS / 2, stepMs: 86_400_000, space: 'eqj', sampleOrigin: 'geocentric' };
}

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
let syncMoonKey = '';

export const traceService = new TraceService({
  schedule: (task) => setTimeout(task, 0),
  onResult: (results, generation) => {
    if (generation !== traceService.currentGeneration) return;
    const currentTraces = useEphemerisStore.getState().traces;
    const traces: Partial<Record<BodyId, BodyTrace>> = currentTraces.moon?.key === syncMoonKey && syncMoonKey ? { moon: currentTraces.moon } : {};
    for (const [key, points] of results) {
      const meta = requestMeta.get(key);
      if (meta) {
        const closed = meta.space === 'eqj' && meta.body === 'moon' ? closeLoopPoints(points) : points;
        traces[meta.body] = { space: meta.space, points: closed, times: meta.times, key };
      }
    }
    useEphemerisStore.setState({ traces, tracePending: false });
  },
});

/** Builds the trace requests for the current state; updates the fast geocentric Moon circle synchronously. */
function traceRequests(): TraceRequest[] | null {
  const { origin, traceSpan, traceMode, traces, tracePending } = useEphemerisStore.getState();
  const { display } = useLabStore.getState();
  const { utcMs, site } = useObserverStore.getState();
  const bodies: BodyId[] = display.showBodyTraces && traceSpan !== 'off' ? (['sun', 'moon'] as const).filter((b) => (b === 'sun' ? display.showSun : display.showMoon)) : [];
  if (bodies.length === 0) {
    pendingKeys.clear();
    requestMeta.clear();
    syncMoonKey = '';
    traceService.cancel();
    // Cancellation before the first result has no trace objects to clear, but still
    // must release the pending flag used by coherent project export/checkpoints.
    if (Object.keys(traces).length > 0 || useEphemerisStore.getState().tracePending) useEphemerisStore.setState({ traces: {}, tracePending: false });
    return null;
  }
  const siteKey = `${site.latitudeDeg},${site.longitudeDeg},${site.heightM}`;
  const span = traceSpan as Exclude<TraceSpan, 'off'>;
  const asyncRequests: TraceRequest[] = [];
  const asyncBodies: BodyId[] = [];
  let nextMoonTrace: BodyTrace | null = null;
  let nextSyncMoonKey = '';

  for (const body of bodies) {
    const plan = resolveTracePlan(body, span, traceMode, origin);
    if (body === 'moon' && plan.space === 'eqj') {
      // Closed 360° instantaneous lunar orbital great circle from strictly GEOCENTRIC central difference (±1 h).
      // Computed synchronously (< 0.1 ms) so 1-day/s playback never cancels/stutters or introduces parallax wave wobble.
      const key = `moon|orbit-circle-c1h|${Math.round(utcMs / 60_000)}`;
      nextSyncMoonKey = key;
      if (traces.moon?.key === key) {
        nextMoonTrace = traces.moon;
      } else {
        const rNow = bodyState('moon', 'geocentric', utcMs, site).direction;
        const rMinus = bodyState('moon', 'geocentric', utcMs - 3_600_000, site).direction;
        const rPlus = bodyState('moon', 'geocentric', utcMs + 3_600_000, site).direction;
        const circle = buildClosedMoonOrbitCircleFromCentral(rNow, rMinus, rPlus, 180);
        const times = circle.map((_, idx) => utcMs + Math.round((idx / 180) * SIDEREAL_MONTH_MS));
        nextMoonTrace = { space: 'eqj', points: circle, times, key };
      }
      continue;
    }
    if (body === 'moon' && plan.space === 'enu' && span === 'day') {
      // Closed 360° instantaneous lunar diurnal circle in ENU (zero chord kink across 24.84h declination drift).
      const enuMat = eqjToEnuMatrix(utcMs, site);
      const rNowEnu = applyMatrix(enuMat, bodyState('moon', plan.sampleOrigin, utcMs, site).direction);
      const ncpEnu = applyMatrix(enuMat, [0, 0, 1]);
      const circle = buildClosedDiurnalCircle(rNowEnu, ncpEnu, 180);
      const times = circle.map((_, idx) => utcMs + Math.round((idx / 180) * (2 * LUNAR_DAY_HALF_MS)));
      const key = `moon|diurnal-circle|${plan.sampleOrigin}|${siteKey}|${Math.round(utcMs / 60_000)}`;
      asyncBodies.push(body);
      asyncRequests.push({
        key,
        times,
        samplePrefix: key,
        compute: (t) => {
          const idx = Math.max(0, Math.min(circle.length - 1, Math.round(((t - utcMs) / (2 * LUNAR_DAY_HALF_MS)) * 180)));
          return circle[idx]!;
        },
      });
      continue;
    }
    const times = traceGrid(utcMs, plan.halfMs, plan.stepMs);
    const sampleSiteKey = plan.sampleOrigin === 'geocentric' && plan.space === 'eqj' ? 'geo' : siteKey;
    asyncBodies.push(body);
    asyncRequests.push({
      key: `${body}|${plan.space}|${plan.sampleOrigin}|${sampleSiteKey}|${span}|${times[0]}|${times.length}`,
      times,
      samplePrefix: `${body}|${plan.sampleOrigin}|${sampleSiteKey}|${plan.space}`,
      compute: (t) => {
        const direction = bodyState(body, plan.sampleOrigin, t, site).direction;
        return plan.space === 'eqj' ? direction : applyMatrix(eqjToEnuMatrix(t, site), direction);
      },
    });
  }

  const moonUpdated = nextMoonTrace !== null && traces.moon?.key !== nextMoonTrace.key;
  syncMoonKey = nextSyncMoonKey;
  if (moonUpdated && nextMoonTrace) {
    useEphemerisStore.setState({
      traces: asyncRequests.length === 0 ? { moon: nextMoonTrace } : { ...traces, moon: nextMoonTrace },
      ...(asyncRequests.length === 0 ? { tracePending: false } : {}),
    });
  }

  if (asyncRequests.length === 0) {
    pendingKeys.clear();
    requestMeta.clear();
    traceService.cancel();
    if (!moonUpdated && (tracePending || (traces.sun !== undefined))) {
      useEphemerisStore.setState({ traces: nextMoonTrace ? { moon: nextMoonTrace } : {}, tracePending: false });
    }
    return null;
  }

  const unchanged = asyncRequests.length === pendingKeys.size && asyncRequests.every((r, i) => pendingKeys.get(asyncBodies[i]!) === r.key);
  const latestTraces = useEphemerisStore.getState().traces;
  if (unchanged && (tracePending || asyncRequests.every((r, i) => latestTraces[asyncBodies[i]!]?.key === r.key))) return null;
  pendingKeys.clear();
  requestMeta.clear();
  asyncRequests.forEach((r, i) => {
    const body = asyncBodies[i]!;
    const plan = resolveTracePlan(body, span, traceMode, origin);
    pendingKeys.set(body, r.key);
    requestMeta.set(r.key, { body, space: plan.space, times: r.times });
  });
  return asyncRequests;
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
