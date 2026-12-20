import { fail, ok, type GeometryResult } from '../geometry/result';
import type { UnitVec3 } from '../geometry/vector';
import { parseUserNumber } from './eqjInput';
import { anglesToVector, normalizeDegrees, type FrameAngles, type FrameId } from './frames';

/**
 * Numeric coordinate input/output for every frame at the UI boundary.
 * - Longitude-like values (azimuth, RA, l, λ) accept any finite number and are wrapped: 370° → 10°, −15° → 345°,
 *   25 h → 1 h. Right ascension is always tagged with its unit; 24 h = 360°, 1 h = 15°.
 * - Latitude-like values (altitude, Dec, b, β) are signed and must lie in [−90°, +90°]; they are never wrapped
 *   (wrapping a latitude would silently move the point to the other side of the pole).
 * - At ±90° the longitude does not affect the direction (every longitude names the same pole).
 */

export type LongitudeUnit = 'hours' | 'degrees';

export interface FrameInput {
  readonly frame: FrameId;
  readonly lon: string;
  /** Only the equatorial frame accepts hours; other frames always use degrees. */
  readonly lonUnit: LongitudeUnit;
  readonly lat: string;
}

/** Longitude in degrees from a value and its unit (hours only for RA). */
export function longitudeDegrees(value: number, unit: LongitudeUnit): number {
  return unit === 'hours' ? value * 15 : value;
}

export function parseFrameInput(input: FrameInput): GeometryResult<{ direction: UnitVec3; lonDeg: number; latDeg: number }> {
  const lon = parseUserNumber(input.lon);
  const lat = parseUserNumber(input.lat);
  if (lon === null) return fail('invalid-angle', 'longitude is not a number');
  if (lat === null) return fail('invalid-angle', 'latitude is not a number');
  if (lat < -90 || lat > 90) return fail('invalid-angle', 'latitude must be in [−90, +90]°', { lat });
  const unit = input.frame === 'equatorial' ? input.lonUnit : 'degrees';
  const lonDeg = normalizeDegrees(longitudeDegrees(lon, unit));
  return ok({ direction: anglesToVector(input.frame, lonDeg, lat), lonDeg, latDeg: lat });
}

/** Text for editing a direction in a frame (longitude in the requested unit). Undefined longitude is shown as 0. */
export function anglesToInputText(frame: FrameId, angles: FrameAngles, unit: LongitudeUnit): { lon: string; lat: string } {
  const lonDeg = angles.lonDeg ?? 0;
  const useHours = frame === 'equatorial' && unit === 'hours';
  return { lon: useHours ? (lonDeg / 15).toFixed(7) : lonDeg.toFixed(6), lat: angles.latDeg.toFixed(6) };
}
