import { normalizeLongitude } from './ellipsoid';

/**
 * The observer location as the user states it (P06), and the height actually given to the astronomy provider.
 *
 * Height datum audit (docs/SCIENCE_CONVENTIONS.md §7): Astronomy Engine documents `Observer.height` as "elevation
 * above mean sea level", but its `terra()` adds the height along the ellipsoid normal of its own (IERS 2003)
 * ellipsoid — mathematically an ELLIPSOIDAL height. We therefore never pass a mean-sea-level (orthometric) elevation
 * silently: ellipsoidal h = H(MSL) + N, with the geoid undulation N supplied by the user (default 0 = unknown, stated
 * in the UI). |N| ≤ ~110 m worldwide moves the topocentric Moon by < 0.06″ and nothing else visibly.
 */

export type HeightDatum = 'msl' | 'ellipsoid';

export interface ObserverLocation {
  /** Geodetic latitude, degrees, [−90, 90]. */
  readonly latitudeDeg: number;
  /** East-positive longitude, degrees, normalized to (−180, 180]. */
  readonly longitudeDeg: number;
  /** Elevation in metres in `heightDatum`. */
  readonly elevationM: number;
  readonly heightDatum: HeightDatum;
  /** Geoid undulation N (metres, ellipsoid above geoid positive); used only for the 'msl' datum. */
  readonly geoidUndulationM: number;
}

export const HEIGHT_LIMITS_M = { min: -500, max: 10_000 } as const;
export const UNDULATION_LIMITS_M = { min: -120, max: 120 } as const;

export type LocationError = 'latitude' | 'longitude' | 'height' | 'undulation';

/** Ellipsoidal height (metres) handed to the provider. */
export function ellipsoidalHeightM(location: ObserverLocation): number {
  return location.heightDatum === 'ellipsoid' ? location.elevationM : location.elevationM + location.geoidUndulationM;
}

/** Validates and normalizes (longitude wrapped to (−180, 180]); latitude is never wrapped. */
export function normalizeLocation(location: ObserverLocation): { ok: true; location: ObserverLocation } | { ok: false; error: LocationError } {
  const { latitudeDeg, longitudeDeg, elevationM, geoidUndulationM } = location;
  if (!Number.isFinite(latitudeDeg) || latitudeDeg < -90 || latitudeDeg > 90) return { ok: false, error: 'latitude' };
  if (!Number.isFinite(longitudeDeg)) return { ok: false, error: 'longitude' };
  if (!Number.isFinite(elevationM) || elevationM < HEIGHT_LIMITS_M.min || elevationM > HEIGHT_LIMITS_M.max) return { ok: false, error: 'height' };
  if (!Number.isFinite(geoidUndulationM) || geoidUndulationM < UNDULATION_LIMITS_M.min || geoidUndulationM > UNDULATION_LIMITS_M.max) return { ok: false, error: 'undulation' };
  return { ok: true, location: { ...location, longitudeDeg: normalizeLongitude(longitudeDeg) } };
}
