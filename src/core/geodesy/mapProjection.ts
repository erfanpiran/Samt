import { normalizeLongitude } from './ellipsoid';

/**
 * Plate carrée (equirectangular) world map of GEODETIC latitude and longitude (P06): x = longitude, y = −latitude,
 * in degrees. This is a visual simplification only — the Earth is drawn flat; the numeric observer model is the
 * provider's ellipsoid. The map spans x ∈ [−180, 180], y ∈ [−90, 90]; both ±180° edges show the same meridian.
 */

export const MAP_VIEWBOX = { x: -180, y: -90, width: 360, height: 180 } as const;

/** Map coordinates of a location (the ±180° meridian maps to x = +180; see `seamDuplicates`). */
export function toMap(latitudeDeg: number, longitudeDeg: number): { x: number; y: number } {
  return { x: normalizeLongitude(longitudeDeg), y: -latitudeDeg };
}

/** Location of a map point (user-space coordinates), clamped to the map and normalized. */
export function fromMap(x: number, y: number): { latitudeDeg: number; longitudeDeg: number } {
  const lat = Math.max(-90, Math.min(90, -y));
  const lon = normalizeLongitude(Math.max(-180, Math.min(180, x)));
  return { latitudeDeg: lat === 0 ? 0 : lat, longitudeDeg: lon };
}

/** x positions at which a marker is drawn: a point ON the ±180° meridian appears on both map edges. */
export function seamDuplicates(longitudeDeg: number): number[] {
  const x = normalizeLongitude(longitudeDeg);
  return Math.abs(x) === 180 ? [-180, 180] : [x];
}

/** SVG path data of flat [lon, lat, lon, lat, …] rings. */
export function ringsToPath(rings: readonly (readonly number[])[]): string {
  let d = '';
  for (const ring of rings) {
    for (let i = 0; i + 1 < ring.length; i += 2) d += `${i === 0 ? 'M' : 'L'}${ring[i]} ${-ring[i + 1]!}`;
    d += 'Z';
  }
  return d;
}
