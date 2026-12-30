import { DEFAULT_DISPLAY_OPTIONS } from '../../shared/viewTypes';
import { hasCredentials, PROJECT_MAX_BYTES } from '../../shared/projectTransport';
import { referencesOf, type Construction, type SceneObject } from '../construction/model';
import { normalizeLocation } from '../geodesy/location';
import { isValidTimeZone } from '../time/zonedTime';
import { civilDay } from '../gnomon/dailyTrace';
import { validatePreset, validSite, type Preset } from '../experiments/schema';
import { EVENT_IDS, validEventRequest, type EventRequest } from '../experiments/events';
import { validEclipseSearch, type EclipseSearchRequest } from '../eclipses/model';
import { PROJECT_CONVENTIONS, type ProjectDocument } from './model';

type Check = (x: unknown) => boolean;
const rec = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const number = (lo = -Number.MAX_VALUE, hi = Number.MAX_VALUE): Check => x => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const integer: Check = x => number(0, 1e9)(x) && Number.isInteger(x);
const bool: Check = x => typeof x === 'boolean';
const text: Check = x => typeof x === 'string' && x.length <= 2000;
const id: Check = x => typeof x === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(x);
const choice = (...values: unknown[]): Check => x => values.includes(x);
const nullable = (c: Check): Check => x => x === null || c(x);
const optional = (c: Check): Check => x => x === undefined || c(x);
const array = (c: Check, max = 1000): Check => x => Array.isArray(x) && x.length <= max && x.every(c);
const object = (shape: Record<string, Check>): Check => x => rec(x) && Object.keys(x).every(k => Object.hasOwn(shape, k)) && Object.entries(shape).every(([k, c]) => c(x[k]));
const dict = (key: Check, val: Check): Check => x => rec(x) && Object.keys(x).length <= 1000 && Object.entries(x).every(([k, v]) => key(k) && val(v));
const unit: Check = x => Array.isArray(x) && x.length === 3 && x.every(number(-1, 1)) && Math.abs(Math.hypot(...x as number[]) - 1) <= 64 * Number.EPSILON;
const origin = choice('geocentric', 'topocentric'), binding = choice('inertial', 'horizon');
const utc = number(-62135596800000, 253402300799000);
const link = object({ body: choice('sun', 'moon'), origin });
const snapshot = object({ body: choice('sun', 'moon'), origin, utcMs: utc, site: nullable(validSite), distanceKm: number(1e-12, 1e15) });
const normal = object({ kind: choice('normal'), normal: unit, binding: optional(binding) });
const pointRef = object({ kind: choice('point'), pointId: id });
const guide: Check = x => pointRef(x) || normal(x);
const sceneObject: Check = x => {
  if (!rec(x)) return false;
  const base = { id, label: nullable(text) };
  switch (x.kind) {
    case 'point': return object({ ...base, label: text, kind: choice('point'), binding: choice('inertial', 'horizon', 'body', 'pole-of-date', 'satellite'), vector: unit, link: optional(link), snapshot: optional(snapshot), satelliteId: optional(id) })(x)
      && (x.binding === 'body' ? link(x.link) && x.snapshot === undefined && x.satelliteId === undefined : x.link === undefined)
      && (x.binding === 'satellite' ? typeof x.satelliteId === 'string' && x.snapshot === undefined : x.satelliteId === undefined)
      && (x.snapshot === undefined || x.binding === 'inertial' && rec(x.snapshot) && (x.snapshot.origin === 'topocentric' ? validSite(x.snapshot.site) : x.snapshot.site === null));
    case 'arc': return object({ ...base, kind: choice('arc'), from: id, to: id, guide: nullable(guide) })(x);
    case 'triangle': return object({ ...base, kind: choice('triangle'), vertices: v => array(id, 3)(v) && (v as unknown[]).length === 3 })(x);
    case 'great-circle': return object({ ...base, kind: choice('great-circle'), definition: d => normal(d) || object({ kind: choice('points'), a: id, b: id, guide: nullable(id) })(d) })(x);
    case 'small-circle': return object({ ...base, kind: choice('small-circle'), angularRadius: number(1e-15, Math.PI - 1e-15), pole: p => pointRef(p) || object({ kind: choice('direction'), direction: unit, binding: optional(binding) })(p) })(x);
    default: return false;
  }
};
const kinds = ['point', 'arc', 'triangle', 'great-circle', 'small-circle'];
const construction: Check = x => {
  if (!object({ objects: dict(id, sceneObject), order: array(id), counters: object(Object.fromEntries(kinds.map(k => [k, integer]))) })(x)) return false;
  const c = x as Construction;
  if (new Set(c.order).size !== c.order.length || c.order.length !== Object.keys(c.objects).length) return false;
  for (const key of c.order) {
    const o = c.objects[key];
    if (!o || o.id !== key || referencesOf(o as SceneObject).some(r => c.objects[r]?.kind !== 'point')) return false;
    const prefix = ['p', 'a', 't', 'g', 's'][kinds.indexOf(o.kind)];
    if (!new RegExp(`^${prefix}[1-9][0-9]*$`).test(key) || Number(key.slice(1)) > c.counters[o.kind]) return false;
  }
  return true;
};
const location: Check = x => object({ latitudeDeg: number(-90, 90), longitudeDeg: number(-180, 180), elevationM: number(-500, 10000), heightDatum: choice('msl', 'ellipsoid'), geoidUndulationM: number(-120, 120) })(x) && normalizeLocation(x as Parameters<typeof normalizeLocation>[0]).ok;
const zone: Check = x => typeof x === 'string' && x.length <= 100 && isValidTimeZone(x);
const eventRequest: Check = x => object({ event: choice(...EVENT_IDS), startUtcMs: utc, endUtcMs: utc, site: validSite })(x) && validEventRequest(x as EventRequest);
const analemma = object({ year: x => integer(x) && number(1900, 2100)(x), hour: x => integer(x) && number(0, 23)(x), minute: x => integer(x) && number(0, 59)(x), timeZone: zone, site: validSite });
const eclipseRequest: Check = x => object({ type: choice('solar', 'lunar'), startUtcMs: utc, endUtcMs: utc })(x) && validEclipseSearch(x as EclipseSearchRequest);
const preset: Check = x => validatePreset(x).ok;
const keplerSat = object({
  id,
  name: text,
  color: x => typeof x === 'string' && /^#[0-9a-fA-F]{6}$/.test(x),
  presetId: optional(choice('iss', 'geo', 'molniya', 'sso', 'custom')),
  visible: bool,
  showMarkers: bool,
  showSightline: bool,
  semiMajorAxisKm: number(6498, 200000),
  eccentricity: number(0, 0.90),
  inclinationDeg: number(0, 180),
  raanDeg: number(0, 360),
  argPeriapsisDeg: number(0, 360),
  meanAnomalyAtEpochDeg: number(0, 360),
  epochMs: utc,
  j2Precession: bool,
});
const scene = object({
  observer: object({ location, utcMs: utc, timeZone: zone }), construction, selection: array(id),
  constructionSettings: object({ farSide: bool, newBinding: binding, radius: object({ enabled: bool, value: number(1e-12, 1e15), unit: choice('m', 'km', 'AU') }) }),
  lab: object({ display: object(Object.fromEntries(Object.keys(DEFAULT_DISPLAY_OPTIONS).map(k => [k, bool]))), panels: object({ tools: bool, inspector: bool, timeBar: bool }), stageView: choice('sphere', 'map', 'observer', 'gnomon', 'experiments', 'eclipses') }),
  camera: object({ yawDeg: number(-1e9, 1e9), pitchDeg: number(-90, 90), zoom: number(.6, 6) }),
  sky: object({ pointing: object({ azimuthDeg: number(0, 360), altitudeDeg: number(-90, 90) }), fovAxis: choice('horizontal', 'vertical'), fovDeg: number(1, 120), aspect: number(.01, 100), coneEnabled: bool, coneDeg: number(1, 180), showFrustumOnSphere: bool, primary: choice('sphere', 'observer') }),
  gnomon: object({ heightM: number(1e-6, 1e6), radiusM: number(1e-6, 1e9), unit: choice('m', 'cm', 'ft'), demo: nullable(choice('north', 'east', 'south', 'west', 'zenith', 'horizon', 'low', 'night')), date: nullable(text) }),
  ephemeris: object({ origin, refraction: bool, traceSpan: choice('off', 'day', 'week', 'month', 'year'), traceMode: choice('inertial', 'horizon') }),
  playback: object({ speed: x => number(-86400, 86400)(x) && x !== 0, stepSize: choice('minute', 'tenMinutes', 'hour', 'day', 'siderealDay'), windowDuration: choice('day', 'week', 'month', 'year'), window: object({ startMs: utc, endMs: utc }) }),
  preset: object({ active: nullable(preset), copies: array(preset, 100), ids: dict(id, id) }),
  experiment: nullable(x => object({ kind: choice('events'), request: eventRequest })(x) || object({ kind: choice('analemma'), request: analemma })(x)),
  eclipse: object({ selected: nullable(object({ type: choice('solar', 'lunar'), peakUtcMs: number(Date.UTC(1900, 0), Date.UTC(2101, 0) - 1) })), request: nullable(eclipseRequest), zoom: number(.25, 8) }),
  keplerianSatellites: optional(object({ items: array(keplerSat, 32), activeId: nullable(id) })),
});
function checkedScene(x: unknown): boolean {
  if (!scene(x)) return false;
  const s = x as ProjectDocument['scene'];
  if (new Set(s.selection).size !== s.selection.length || s.selection.some(id => !s.construction.objects[id])) return false;
  // Deleted preset objects may legitimately leave symbolic lesson IDs; reject unsafe ID syntax, not provenance.
  if (s.playback.window.startMs >= s.playback.window.endMs) return false;
  if (s.gnomon.date !== null) { try { civilDay(s.gnomon.date, s.observer.timeZone); } catch { return false; } }
  if (new Set(s.preset.copies.map((p: Preset) => p.id)).size !== s.preset.copies.length) return false;
  return true;
}
export function validateProject(input: unknown): { ok: true; value: ProjectDocument } | { ok: false; error: string } {
  if (rec(input) && input.format === 'sal.project' && input.version !== 1) return { ok: false, error: 'unsupported-version' };
  if (!object({ format: choice('sal.project'), version: choice(1), experimentId: id, softwareVersion: text, timestampUtc: x => typeof x === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x, conventions: object(Object.fromEntries(Object.entries(PROJECT_CONVENTIONS).map(([k, v]) => [k, choice(v)]))), scene: checkedScene, recovery: nullable(checkedScene) })(input)) return { ok: false, error: 'invalid-project' };
  try {
    const json = JSON.stringify(input);
    if (new TextEncoder().encode(json).length > PROJECT_MAX_BYTES) return { ok: false, error: 'too-large' };
    if (hasCredentials(json)) return { ok: false, error: 'credential-text' };
    return { ok: true, value: structuredClone(input) as ProjectDocument };
  } catch { return { ok: false, error: 'invalid-project' }; }
}
export function parseProject(json: string): ReturnType<typeof validateProject> {
  if (new TextEncoder().encode(json).length > PROJECT_MAX_BYTES) return { ok: false, error: 'too-large' };
  try { return validateProject(JSON.parse(json)); } catch { return { ok: false, error: 'malformed-json' }; }
}
