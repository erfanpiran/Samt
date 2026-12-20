import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { bodyStates, createObserverFrames, validateSite, type BodyStates, type ObserverFrames, type ObserverSite, type SiteError } from '../adapters/astronomyEngine';
import type { BindingContext } from '../core/construction/model';
import { ellipsoidalHeightM, normalizeLocation, type LocationError, type ObserverLocation } from '../core/geodesy/location';
import { DEFAULT_TIME_ZONE, isValidTimeZone } from '../core/time/zonedTime';
import { applyMatrix, transpose } from '../core/coordinates/frames';
import { normalizeKnownNonZero } from '../core/geometry/vector';

/**
 * Observer and instant (P04): the scientific state that horizontal coordinates and horizon-bound objects depend on.
 * - `utcMs`: the ONE instant (UTC milliseconds); local time is only a display of it in `timeZone`.
 * - `location` (P06): what the user states — geodetic latitude, east longitude, elevation with its datum (mean sea
 *   level or ellipsoid) and, for MSL, the geoid undulation.
 * - `site`: what the provider receives — the same latitude/longitude and the ELLIPSOIDAL height (see core/geodesy).
 * - `frames`: every rotation for this site and instant, recomputed by the astronomy adapter on each change.
 * - `bodies`: Sun and Moon, geocentric and topocentric (P05), recomputed with the frames.
 * - `context`: what the construction needs to resolve horizon-bound and body-linked points.
 * Refraction is off: these are geometric directions.
 */

export type ObserverPresetId = 'tehran' | 'greenwich' | 'equator' | 'tromso' | 'cape-town' | 'north-pole' | 'south-pole';

export interface ObserverPreset {
  readonly id: ObserverPresetId;
  /** Latitude, longitude and an illustrative elevation above mean sea level (NOT surveyed). */
  readonly site: ObserverSite;
  /** Suggested civil time zone; applied only when the user explicitly asks for it. */
  readonly timeZone?: string;
}

/** A user-named location (P06), persisted; built-in examples are separate and read-only. */
export interface NamedLocation {
  readonly id: string;
  readonly name: string;
  readonly location: ObserverLocation;
}

/**
 * Editable EXAMPLE locations (approximate coordinates; heights are rough illustrative values, NOT surveyed). Height
 * does not change any direction computed in P04; it is kept for later topocentric work.
 */
export const OBSERVER_PRESETS: readonly ObserverPreset[] = [
  { id: 'tehran', site: { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 }, timeZone: 'Asia/Tehran' },
  { id: 'greenwich', site: { latitudeDeg: 51.4769, longitudeDeg: -0.0005, heightM: 46 }, timeZone: 'Europe/London' },
  { id: 'equator', site: { latitudeDeg: 0, longitudeDeg: 0, heightM: 0 } },
  { id: 'tromso', site: { latitudeDeg: 69.6492, longitudeDeg: 18.9553, heightM: 10 }, timeZone: 'Europe/Oslo' },
  { id: 'cape-town', site: { latitudeDeg: -33.9249, longitudeDeg: 18.4241, heightM: 10 }, timeZone: 'Africa/Johannesburg' },
  { id: 'north-pole', site: { latitudeDeg: 90, longitudeDeg: 0, heightM: 0 } },
  { id: 'south-pole', site: { latitudeDeg: -90, longitudeDeg: 0, heightM: 2835 } },
];

export const DEFAULT_SITE: ObserverSite = OBSERVER_PRESETS[0]!.site;

/** Location of a preset: its elevation is above mean sea level with an unknown (0) geoid undulation. */
export function presetLocation(preset: ObserverPreset): ObserverLocation {
  return { latitudeDeg: preset.site.latitudeDeg, longitudeDeg: preset.site.longitudeDeg, elevationM: preset.site.heightM, heightDatum: 'msl', geoidUndulationM: 0 };
}

export const DEFAULT_LOCATION: ObserverLocation = presetLocation(OBSERVER_PRESETS[0]!);

/** Provider input for a location: same angles, ellipsoidal height. */
export function siteOf(location: ObserverLocation): ObserverSite {
  return { latitudeDeg: location.latitudeDeg, longitudeDeg: location.longitudeDeg, heightM: ellipsoidalHeightM(location) };
}

export const NAMED_LOCATION_LIMIT = 50;

/** Time zones offered in the selector (a valid persisted zone outside this list is shown as an extra option). */
export const TIME_ZONE_CHOICES: readonly string[] = ['Asia/Tehran', 'UTC', 'Europe/London', 'Europe/Oslo', 'Africa/Johannesburg', 'America/New_York', 'Asia/Tokyo', 'Australia/Sydney'];

export interface ObserverState {
  location: ObserverLocation;
  site: ObserverSite;
  namedLocations: readonly NamedLocation[];
  utcMs: number;
  timeZone: string;
  frames: ObserverFrames;
  bodies: BodyStates;
  context: BindingContext;
  /** Changes ONLY the location (never the UTC instant or the time zone). */
  setLocation(location: ObserverLocation): LocationError | null;
  /** Latitude/longitude and an elevation in the CURRENT datum (manual fields, map clicks keep the datum). */
  setSite(site: ObserverSite): SiteError | null;
  applyPreset(id: ObserverPresetId): void;
  applyNamedLocation(id: string): void;
  addNamedLocation(name: string): string | null;
  renameNamedLocation(id: string, name: string): void;
  updateNamedLocation(id: string): void;
  deleteNamedLocation(id: string): void;
  setUtcMs(utcMs: number): boolean;
  setNow(): void;
  setTimeZone(zone: string): boolean;
}

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      // persistence is a convenience only
    }
  },
  removeItem: (name) => {
    try {
      window.localStorage.removeItem(name);
    } catch {
      // ignore
    }
  },
};

/** Latest UTC instant supported by the time controls (years 1–9999). */
export const UTC_RANGE_MS = { min: -62_135_596_800_000, max: 253_402_300_799_000 } as const;

/** Everything derived from (instant, site). */
export function deriveObserver(utcMs: number, site: ObserverSite): Pick<ObserverState, 'frames' | 'bodies' | 'context'> {
  const frames = createObserverFrames(utcMs, site);
  const bodies = bodyStates(utcMs, site);
  const directions = {
    sun: { geocentric: bodies.sun.geocentric.direction, topocentric: bodies.sun.topocentric.direction },
    moon: { geocentric: bodies.moon.geocentric.direction, topocentric: bodies.moon.topocentric.direction },
  };
  const phi = site.latitudeDeg * Math.PI / 180;
  const northPoleEqj = normalizeKnownNonZero(applyMatrix(transpose(frames.eqjToHorizontal), [0, Math.cos(phi), Math.sin(phi)]));
  return { frames, bodies, context: { eqjToHorizontal: frames.eqjToHorizontal, bodyDirections: directions, northPoleEqj, utcMs } };
}

function parseLocation(value: unknown): ObserverLocation | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const candidate: ObserverLocation = {
    latitudeDeg: Number(v.latitudeDeg),
    longitudeDeg: Number(v.longitudeDeg),
    elevationM: Number(v.elevationM),
    heightDatum: v.heightDatum === 'ellipsoid' ? 'ellipsoid' : 'msl',
    geoidUndulationM: v.geoidUndulationM === undefined ? 0 : Number(v.geoidUndulationM),
  };
  const result = normalizeLocation(candidate);
  return result.ok ? result.location : null;
}

/** Restores persisted values after validation (v1 stored only `site`, read as an MSL elevation with N = 0). */
export function mergePersistedObserver(persisted: unknown, current: ObserverState): ObserverState {
  const stored = (persisted && typeof persisted === 'object' ? persisted : {}) as { site?: Partial<ObserverSite>; location?: unknown; timeZone?: unknown; namedLocations?: unknown };
  let location = parseLocation(stored.location);
  if (!location && stored.site && typeof stored.site === 'object') {
    location = parseLocation({ latitudeDeg: stored.site.latitudeDeg, longitudeDeg: stored.site.longitudeDeg, elevationM: stored.site.heightM, heightDatum: 'msl', geoidUndulationM: 0 });
  }
  const namedLocations: NamedLocation[] = [];
  if (Array.isArray(stored.namedLocations)) {
    for (const item of stored.namedLocations.slice(0, NAMED_LOCATION_LIMIT)) {
      const entry = item as { id?: unknown; name?: unknown; location?: unknown };
      const parsed = parseLocation(entry.location);
      if (parsed && typeof entry.id === 'string' && typeof entry.name === 'string' && entry.name.trim()) namedLocations.push({ id: entry.id, name: entry.name.trim().slice(0, 40), location: parsed });
    }
  }
  const timeZone = typeof stored.timeZone === 'string' && isValidTimeZone(stored.timeZone) ? stored.timeZone : current.timeZone;
  const next = location ?? current.location;
  const site = location ? siteOf(location) : current.site;
  return { ...current, location: next, site, namedLocations, timeZone, ...(location ? deriveObserver(current.utcMs, site) : {}) };
}

let namedCounter = 0;
const newNamedId = (): string => `loc-${Date.now().toString(36)}-${(namedCounter += 1)}`;

const initialUtc = Math.floor(Date.now() / 1000) * 1000;

export const useObserverStore = create<ObserverState>()(
  persist(
    (set, get) => ({
      location: DEFAULT_LOCATION,
      site: siteOf(DEFAULT_LOCATION),
      namedLocations: [],
      utcMs: initialUtc,
      timeZone: DEFAULT_TIME_ZONE,
      ...deriveObserver(initialUtc, siteOf(DEFAULT_LOCATION)),
      setLocation: (input) => {
        const result = normalizeLocation(input);
        if (!result.ok) return result.error;
        const site = siteOf(result.location);
        const siteError = validateSite(site);
        if (siteError) return siteError === 'height' ? 'height' : siteError;
        set({ location: result.location, site, ...deriveObserver(get().utcMs, site) });
        return null;
      },
      setSite: (site) => {
        const { heightDatum, geoidUndulationM } = get().location;
        const error = get().setLocation({ latitudeDeg: site.latitudeDeg, longitudeDeg: site.longitudeDeg, elevationM: site.heightM, heightDatum, geoidUndulationM });
        return error === 'undulation' ? 'height' : error;
      },
      applyPreset: (id) => {
        const preset = OBSERVER_PRESETS.find((p) => p.id === id);
        if (preset) get().setLocation(presetLocation(preset));
      },
      applyNamedLocation: (id) => {
        const named = get().namedLocations.find((n) => n.id === id);
        if (named) get().setLocation(named.location);
      },
      addNamedLocation: (name) => {
        const trimmed = name.trim().slice(0, 40);
        if (!trimmed || get().namedLocations.length >= NAMED_LOCATION_LIMIT) return null;
        const id = newNamedId();
        set({ namedLocations: [...get().namedLocations, { id, name: trimmed, location: get().location }] });
        return id;
      },
      renameNamedLocation: (id, name) => {
        const trimmed = name.trim().slice(0, 40);
        if (!trimmed) return;
        set({ namedLocations: get().namedLocations.map((n) => (n.id === id ? { ...n, name: trimmed } : n)) });
      },
      updateNamedLocation: (id) => set({ namedLocations: get().namedLocations.map((n) => (n.id === id ? { ...n, location: get().location } : n)) }),
      deleteNamedLocation: (id) => set({ namedLocations: get().namedLocations.filter((n) => n.id !== id) }),
      setUtcMs: (utcMs) => {
        if (!Number.isFinite(utcMs) || utcMs < UTC_RANGE_MS.min || utcMs > UTC_RANGE_MS.max) return false;
        if (utcMs === get().utcMs) return true;
        set({ utcMs, ...deriveObserver(utcMs, get().site) });
        return true;
      },
      setNow: () => {
        get().setUtcMs(Math.floor(Date.now() / 1000) * 1000);
      },
      setTimeZone: (zone) => {
        if (!isValidTimeZone(zone)) return false;
        set({ timeZone: zone });
        return true;
      },
    }),
    {
      name: 'sal.observer.v1',
      version: 2,
      storage: createJSONStorage(() => safeStorage),
      partialize: (state) => ({ location: state.location, timeZone: state.timeZone, namedLocations: state.namedLocations }),
      migrate: (persisted) => persisted as never,
      merge: (persisted, current) => mergePersistedObserver(persisted, current),
    },
  ),
);
