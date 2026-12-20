import { isValidTimeZone } from '../time/zonedTime';
import type { Vec3 } from '../geometry/vector';

export type Text = { readonly en: string; readonly fa: string };
export const SEASON_IDS = ['march-equinox', 'june-solstice', 'september-equinox', 'december-solstice'] as const;
export type SeasonId = typeof SEASON_IDS[number];
export interface Site { readonly latitudeDeg: number; readonly longitudeDeg: number; readonly heightM: number }
export type PointSource =
  | { kind: 'vector'; frame: 'EQJ' | 'ENU'; vector: Vec3 }
  | { kind: 'of-date'; hourAngleDeg: number; declinationDeg: number }
  | { kind: 'pole' | 'zenith' }
  | { kind: 'body'; body: 'sun' | 'moon'; origin: 'geocentric' | 'topocentric' };
export type PresetObject =
  | { kind: 'point'; id: string; label: string; source: PointSource }
  | { kind: 'arc'; id: string; points: readonly [string, string] }
  | { kind: 'triangle'; id: string; points: readonly [string, string, string] }
  | { kind: 'great-circle'; id: string; points: readonly [string, string] }
  | { kind: 'small-circle'; id: string; pole: string; radiusDeg: number };
export type PresetTime = { kind: 'utc'; utcMs: number } | { kind: 'season'; year: number; event: SeasonId };
export interface Preset {
  readonly format: 'sal.preset'; readonly version: 1; readonly id: string;
  readonly title: Text; readonly description: Text; readonly objective: Text;
  readonly change: Text; readonly observe: Text; readonly assumptions: Text; readonly expectation: Text;
  readonly references: readonly { title: string; url: string }[];
  readonly observer: Site; readonly timeZone: string; readonly time: PresetTime;
  readonly frames: readonly ('equatorial' | 'horizontal' | 'ecliptic' | 'galactic')[];
  readonly objects: readonly PresetObject[]; readonly select: string | null;
  readonly camera: { focusEqj: Vec3; azimuthDeg: number; altitudeDeg: number; fovDeg: number };
  readonly view: 'sphere' | 'observer' | 'gnomon' | 'experiments' | 'eclipses';
  readonly panels: { tools: boolean; inspector: boolean; timeBar: boolean };
  readonly playback: { playing: boolean; speed: number };
  readonly experiment: 'geometry' | 'triangle' | 'daily-motion' | 'season' | 'parallax' | 'gnomon' | 'analemma' | 'eclipse-solar' | 'eclipse-lunar';
  readonly analemma: { year: number; hour: number; minute: number } | null;
}
export const EXPERIMENT_RANGE = { min: Date.UTC(1900, 0, 1), max: Date.UTC(2101, 0, 1) } as const;
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const finite = (x: unknown, lo: number, hi: number): x is number => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi;
const integer = (x: unknown, lo: number, hi: number): x is number => finite(x, lo, hi) && Number.isInteger(x);
const str = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0 && x.length <= 2000;
const vector = (x: unknown): x is Vec3 => Array.isArray(x) && x.length === 3 && x.every(v => finite(v, -1e6, 1e6)) && Math.hypot(...x as number[]) > 1e-12;
const keys = (x: Record<string, unknown>, allowed: readonly string[]): boolean => Object.keys(x).every(k => allowed.includes(k));
export const validSite = (x: unknown): x is Site => record(x) && keys(x, ['latitudeDeg', 'longitudeDeg', 'heightM']) && finite(x.latitudeDeg, -90, 90) && finite(x.longitudeDeg, -180, 180) && finite(x.heightM, -500, 10000);
const localized = (x: unknown): x is Text => record(x) && keys(x, ['en', 'fa']) && str(x.en) && str(x.fa);

/** Untrusted JSON is validated completely before any scene mutation. Unknown/future versions never auto-downgrade. */
export function validatePreset(input: unknown): { ok: true; value: Preset } | { ok: false; error: 'invalid' | 'unsupported-version' } {
  if (!record(input)) return { ok: false, error: 'invalid' };
  if (input.format === 'sal.preset' && input.version !== 1) return { ok: false, error: 'unsupported-version' };
  const fail = { ok: false, error: 'invalid' } as const;
  if (!keys(input, ['format', 'version', 'id', 'title', 'description', 'objective', 'change', 'observe', 'assumptions', 'expectation', 'references', 'observer', 'timeZone', 'time', 'frames', 'objects', 'select', 'camera', 'view', 'panels', 'playback', 'experiment', 'analemma'])) return fail;
  if (input.format !== 'sal.preset' || input.version !== 1 || !str(input.id) || !/^[a-z0-9-]{1,80}$/.test(input.id)) return fail;
  if (!['title', 'description', 'objective', 'change', 'observe', 'assumptions', 'expectation'].every(k => localized(input[k]))) return fail;
  if (!validSite(input.observer) || typeof input.timeZone !== 'string' || !isValidTimeZone(input.timeZone)) return fail;
  const time = input.time;
  if (!record(time)) return fail;
  if (time.kind === 'utc') { if (!keys(time, ['kind', 'utcMs']) || !finite(time.utcMs, EXPERIMENT_RANGE.min, EXPERIMENT_RANGE.max - 1)) return fail; }
  else if (time.kind === 'season') { if (!keys(time, ['kind', 'year', 'event']) || !integer(time.year, 1900, 2100) || !SEASON_IDS.includes(time.event as SeasonId)) return fail; }
  else return fail;
  if (!Array.isArray(input.references) || input.references.length > 8 || !input.references.every(r => record(r) && keys(r, ['title', 'url']) && str(r.title) && typeof r.url === 'string' && /^https:\/\/[^\s]+$/.test(r.url))) return fail;
  if (!Array.isArray(input.frames) || input.frames.length < 1 || !input.frames.every(f => ['equatorial', 'horizontal', 'ecliptic', 'galactic'].includes(f))) return fail;
  if (!['sphere', 'observer', 'gnomon', 'experiments', 'eclipses'].includes(input.view as string) || !['geometry', 'triangle', 'daily-motion', 'season', 'parallax', 'gnomon', 'analemma', 'eclipse-solar', 'eclipse-lunar'].includes(input.experiment as string)) return fail;
  if (!record(input.panels) || !keys(input.panels, ['tools', 'inspector', 'timeBar']) || !['tools', 'inspector', 'timeBar'].every(k => typeof (input.panels as Record<string, unknown>)[k] === 'boolean')) return fail;
  if (!record(input.playback) || !keys(input.playback, ['playing', 'speed']) || typeof input.playback.playing !== 'boolean' || !finite(input.playback.speed, -86400, 86400) || input.playback.speed === 0) return fail;
  const cam = input.camera;
  if (!record(cam) || !keys(cam, ['focusEqj', 'azimuthDeg', 'altitudeDeg', 'fovDeg']) || !vector(cam.focusEqj) || !finite(cam.azimuthDeg, 0, 360) || !finite(cam.altitudeDeg, -90, 90) || !finite(cam.fovDeg, 1, 120)) return fail;
  if (input.analemma !== null && (!record(input.analemma) || !keys(input.analemma, ['year', 'hour', 'minute']) || !integer(input.analemma.year, 1900, 2100) || !integer(input.analemma.hour, 0, 23) || !integer(input.analemma.minute, 0, 59))) return fail;
  if ((input.experiment === 'analemma') !== (input.analemma !== null)) return fail;
  if (!Array.isArray(input.objects) || input.objects.length > 100) return fail;
  const points = new Set<string>(), ids = new Set<string>();
  for (const o of input.objects) {
    if (!record(o) || !str(o.id) || !/^[a-zA-Z0-9-]{1,80}$/.test(o.id) || ids.has(o.id)) return fail;
    ids.add(o.id);
    if (o.kind === 'point') {
      if (!keys(o, ['kind', 'id', 'label', 'source']) || !str(o.label) || !record(o.source)) return fail;
      const s = o.source;
      if (s.kind === 'vector') { if (!keys(s, ['kind', 'frame', 'vector']) || !['EQJ', 'ENU'].includes(s.frame as string) || !vector(s.vector)) return fail; }
      else if (s.kind === 'of-date') { if (!keys(s, ['kind', 'hourAngleDeg', 'declinationDeg']) || !finite(s.hourAngleDeg, -180, 180) || !finite(s.declinationDeg, -90, 90)) return fail; }
      else if (s.kind === 'body') { if (!keys(s, ['kind', 'body', 'origin']) || !['sun', 'moon'].includes(s.body as string) || !['geocentric', 'topocentric'].includes(s.origin as string)) return fail; }
      else if ((s.kind !== 'pole' && s.kind !== 'zenith') || !keys(s, ['kind'])) return fail;
      points.add(o.id);
    } else if (o.kind === 'small-circle') {
      if (!keys(o, ['kind', 'id', 'pole', 'radiusDeg']) || typeof o.pole !== 'string' || !points.has(o.pole) || !finite(o.radiusDeg, 1e-6, 180 - 1e-6)) return fail;
    } else if (['arc', 'triangle', 'great-circle'].includes(o.kind as string)) {
      if (!keys(o, ['kind', 'id', 'points']) || !Array.isArray(o.points) || o.points.length !== (o.kind === 'triangle' ? 3 : 2) || !o.points.every(p => typeof p === 'string' && points.has(p)) || new Set(o.points).size !== o.points.length) return fail;
    } else return fail;
  }
  if (input.select !== null && (typeof input.select !== 'string' || !ids.has(input.select))) return fail;
  return { ok: true, value: input as unknown as Preset };
}

/** v1 is the first persisted contract; P03's procedural examples have explicit v1 catalog counterparts.
 * Future migrations must transform a named older version, then revalidate. No executable expressions are allowed. */
export const migratePreset = validatePreset;
