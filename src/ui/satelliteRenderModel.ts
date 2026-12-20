import { geocentricPosition, orbitPeriodS, satelliteDisplayDirection, satelliteObservation } from '../adapters/satellites';
import { eqjToScene } from '../core/coordinates/displayAxes';
import type { Vec3 } from '../core/geometry/vector';
import { OrbitInputError, type OrbitError } from '../core/satellites/orbit';
import type { ConstructionRenderModel } from '../render/constructionRenderModel';
import { useObserverStore } from '../state/observerStore';
import { useSatelliteStore } from '../state/satelliteStore';
import type { Translate } from './i18n/useI18n';

let cache: { key: unknown[]; model: ConstructionRenderModel; trackError: OrbitError | null } | null = null;
/** Separate display layer; never adds satellite pseudo-points to the editable construction. */
export function satelliteRenderModel(t: Translate): ConstructionRenderModel {
  const s = useSatelliteStore.getState(), o = useObserverStore.getState();
  const key = [s.satellites, s.selectedId, s.enabled, s.showTrack, o.frames, t];
  if (cache && cache.key.every((v, i) => v === key[i])) return cache.model;
  const model: { points: ConstructionRenderModel['points'][number][]; polylines: ConstructionRenderModel['polylines'][number][]; fills: [] } = { points: [], polylines: [], fills: [] };
  let trackError: OrbitError | null = null;
  if (s.enabled) for (const sat of s.satellites) {
    if (!sat.visible && !(sat.id === s.selectedId && s.showTrack)) continue;
    try {
      const obs = satelliteObservation(sat.orbit, o.utcMs, o.site, o.frames);
      if (sat.visible) model.points.push({ id: `satellite:${sat.id}`, label: `${sat.name} · ${t('sat.topo')}${obs.elevationDeg < 0 ? ` · ${t('sat.below')}` : ''}`, position: eqjToScene(satelliteDisplayDirection(obs.enu, o.frames)), selected: sat.id === s.selectedId, picked: false });
      if (sat.id === s.selectedId && s.showTrack) {
        const span = Math.min(orbitPeriodS(sat.orbit), 86400), step = Math.min(20, span / 360);
        let segment: Vec3[] = [], index = 0;
        for (let seconds = 0; seconds <= span + step / 2; seconds += step) {
          const sample = satelliteObservation(sat.orbit, o.utcMs + Math.min(seconds, span) * 1000, o.site);
          const p = eqjToScene(satelliteDisplayDirection(sample.enu, o.frames));
          // Break unresolved near-zenith rapid motion (>10° per sample) instead of drawing a misleading chord.
          if (segment.length && segment.at(-1)!.reduce((dot, v, i) => dot + v * p[i]!, 0) < Math.cos(Math.PI / 18)) {
            model.polylines.push({ id: `sat-track:${index++}`, kind: 'arc', points: segment, selected: false }); segment = [];
          }
          segment.push(p);
        }
        model.polylines.push({ id: `sat-track:${index}`, kind: 'arc', points: segment, selected: false });
      }
    } catch (error) {
      // A valid current marker with a failed future sample must not imply a complete future track.
      if (sat.id === s.selectedId && s.showTrack) {
        model.polylines = [];
        trackError = error instanceof OrbitInputError ? error.code : 'propagation';
      }
    }
  }
  cache = { key, model, trackError };
  return model;
}
export function satelliteTrackError(t: Translate): OrbitError | null { satelliteRenderModel(t); return cache?.trackError ?? null; }
/** Physical geocentric XY projection in the model's OWN axes, not a celestial sky track. */
export function orbitProjection(orbit: Parameters<typeof geocentricPosition>[0], utcMs: number) {
  const spanS = Math.min(orbitPeriodS(orbit), 86400);
  const points = Array.from({ length: 241 }, (_, i) => geocentricPosition(orbit, utcMs + spanS * i / 240 * 1000));
  return { points, spanS, radiusKm: Math.max(...points.map(p => Math.hypot(...p))) };
}

let merged: { base: ConstructionRenderModel; satellites: ConstructionRenderModel; model: ConstructionRenderModel } | null = null;
/** The first-person renderer can draw both display models together without adding editable objects. */
export function withSatellites(base: ConstructionRenderModel, t: Translate): ConstructionRenderModel {
  const satellites = satelliteRenderModel(t);
  if (!satellites.points.length && !satellites.polylines.length) return base;
  if (merged?.base === base && merged.satellites === satellites) return merged.model;
  const model = { points: [...base.points, ...satellites.points], polylines: [...base.polylines, ...satellites.polylines], fills: base.fills };
  merged = { base, satellites, model };
  return model;
}
