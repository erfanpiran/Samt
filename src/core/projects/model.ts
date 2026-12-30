import type { Construction } from '../construction/model';
import type { ObserverLocation } from '../geodesy/location';
import type { Preset } from '../experiments/schema';
import type { EventRequest } from '../experiments/events';
import type { AnalemmaRequest } from '../experiments/analemma';
import type { EclipseSearchRequest, EclipseType } from '../eclipses/model';
import type { DisplayOptions } from '../../shared/viewTypes';
import type { KeplerianSatellite } from '../orbital/kepler';
export interface SceneInputs {
  observer: { location: ObserverLocation; utcMs: number; timeZone: string };
  construction: Construction;
  selection: readonly string[];
  constructionSettings: { farSide: boolean; newBinding: 'inertial' | 'horizon'; radius: { enabled: boolean; value: number; unit: 'km' | 'm' | 'AU' } };
  lab: { display: DisplayOptions; panels: { tools: boolean; inspector: boolean; timeBar: boolean }; stageView: 'sphere' | 'map' | 'observer' | 'gnomon' | 'experiments' | 'eclipses' };
  camera: { yawDeg: number; pitchDeg: number; zoom: number };
  sky: { pointing: { azimuthDeg: number; altitudeDeg: number }; fovAxis: 'horizontal' | 'vertical'; fovDeg: number; aspect: number; coneEnabled: boolean; coneDeg: number; showFrustumOnSphere: boolean; primary: 'sphere' | 'observer' };
  gnomon: { heightM: number; unit: 'm' | 'cm' | 'ft'; radiusM: number; demo: 'north' | 'east' | 'south' | 'west' | 'zenith' | 'horizon' | 'low' | 'night' | null; date: string | null };
  ephemeris: { origin: 'geocentric' | 'topocentric'; refraction: boolean; traceSpan: 'off' | 'day' | 'week' | 'month' | 'year'; traceMode: 'inertial' | 'horizon' };
  playback: { speed: number; stepSize: 'minute' | 'tenMinutes' | 'hour' | 'day' | 'siderealDay'; windowDuration: 'day' | 'week' | 'month' | 'year'; window: { startMs: number; endMs: number } };
  preset: { active: Preset | null; copies: readonly Preset[]; ids: Readonly<Record<string, string>> };
  experiment: { kind: 'events'; request: EventRequest } | { kind: 'analemma'; request: AnalemmaRequest } | null;
  eclipse: { selected: { type: EclipseType; peakUtcMs: number } | null; request: EclipseSearchRequest | null; zoom: number };
  keplerianSatellites?: { readonly items: readonly KeplerianSatellite[]; readonly activeId: string | null };
}
export const PROJECT_CONVENTIONS = { frame: 'EQJ', equinox: 'mean-J2000', horizon: 'ENU', time: 'UTC-ms', angle: 'radian', height: 'ellipsoidal-H-plus-N', corrections: 'geometric-no-refraction-no-aberration' } as const;
export interface ProjectDocument {
  format: 'sal.project'; version: 1; experimentId: string; softwareVersion: string; timestampUtc: string;
  conventions: typeof PROJECT_CONVENTIONS; scene: SceneInputs; recovery: SceneInputs | null;
}
