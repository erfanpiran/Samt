import { moonIllumination } from '../adapters/astronomyEngine';
import { moonWaxingSign } from '../core/coordinates/moonOrbit';
import type { BodyRenderItem, BodyRenderModel, BodyTraceItem } from '../render/BodyLayer';
import { buildConstructionRenderModel, type ConstructionRenderModel } from '../render/constructionRenderModel';
import { summarizeBody } from '../state/bodySummary';
import { currentConstruction, useConstructionStore } from '../state/constructionStore';
import { useEphemerisStore } from '../state/ephemerisStore';
import { useLabStore } from '../state/labStore';
import { useObserverStore } from '../state/observerStore';
import type { Translate } from './i18n/useI18n';

/**
 * Display models shared by the external sphere and the first-person view (P07): both views are fed from exactly the
 * same evaluated state — the selected origin's adapter body directions, the same horizon flags and the same evaluated
 * construction. Nothing is recomputed per view.
 */
export function bodyRenderModel(t: Translate): BodyRenderModel {
  const observer = useObserverStore.getState();
  const ephemeris = useEphemerisStore.getState();
  const { display, stageView } = useLabStore.getState();
  // Local eclipse disks and the simultaneous sphere use one topocentric geometric product.
  // Other views retain the user's origin/refraction preferences; do not mutate those settings.
  const origin = stageView === 'eclipses' ? 'topocentric' : ephemeris.origin;
  const refraction = stageView === 'eclipses' ? false : ephemeris.refraction;
  const traces = stageView === 'eclipses' ? {} : ephemeris.traces;
  const originText = t(origin === 'topocentric' ? 'body.originTopoShort' : 'body.originGeoShort');
  const bodies: BodyRenderItem[] = [];
  for (const body of ['sun', 'moon'] as const) {
    if (body === 'sun' ? !display.showSun : !display.showMoon) continue;
    const state = observer.bodies[body][origin];
    const summary = summarizeBody(body, observer.bodies, observer.frames, refraction);
    bodies.push({
      id: body,
      direction: state.direction,
      angularRadius: state.angularRadiusRad,
      label: `${t(body === 'sun' ? 'body.sun' : 'body.moon')} · ${originText}`,
      below: !summary.aboveHorizon,
      ...(body === 'moon'
        ? {
            moonPhase: {
              fraction: moonIllumination(observer.utcMs).fraction,
              waxing: moonWaxingSign(observer.bodies.sun.geocentric.direction, observer.bodies.moon.geocentric.direction),
            },
          }
        : {}),
    });
  }
  const traceItems: BodyTraceItem[] = [];
  for (const body of ['sun', 'moon'] as const) {
    const trace = traces[body];
    if (trace && bodies.some((b) => b.id === body)) traceItems.push({ id: body, space: trace.space, points: trace.points, key: trace.key });
  }
  return { bodies, traces: traceItems, eqjToHorizontal: observer.frames.eqjToHorizontal, showTrueDisks: display.showTrueDisks };
}

let cachedConstruction: { key: unknown[]; model: ConstructionRenderModel } | null = null;

/** The evaluated construction as a render model (memoized on the store slices it depends on). */
export function constructionRenderModel(): ConstructionRenderModel {
  const state = useConstructionStore.getState();
  const construction = currentConstruction(state);
  const key = [construction, state.evaluation, state.selection, state.toolState.picks];
  if (cachedConstruction && cachedConstruction.key.every((value, i) => value === key[i])) return cachedConstruction.model;
  const model = buildConstructionRenderModel(construction, state.evaluation, state.selection, state.toolState.picks);
  cachedConstruction = { key, model };
  return model;
}
