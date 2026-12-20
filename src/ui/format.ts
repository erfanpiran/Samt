import { eqjToRaDecDisplay } from '../core/coordinates/eqjInput';
import type { FrameAngles, FrameId } from '../core/coordinates/frames';
import type { UnitVec3 } from '../core/geometry/vector';
import { en, type MessageKey } from './i18n/messages';

/** Display formatting only (Latin digits, rendered in LTR runs). The scientific values are never rounded in state. */
const fix = (value: number, digits: number): string => {
  const text = value.toFixed(digits);
  return Number(text) === 0 ? (0).toFixed(digits) : text;
};

/** Explicit precision is passed by the UI; no store access and no rounding of model/input values. */
export const formatCoordinate = (value: number, precision: number | null, fallback = 5): string => fix(value, precision ?? fallback);
export const formatSignedCoordinate = (value: number, precision: number | null, fallback = 5): string => {
  const text = formatCoordinate(value, precision, fallback);
  return `${text.startsWith('-') ? '' : '+'}${text}°`;
};

export const degreesOf = (radians: number): number => (radians * 180) / Math.PI;
export const formatDeg = (radians: number, digits = 6): string => `${fix(degreesOf(radians), digits)}°`;
export const formatRad = (radians: number, digits = 9): string => `${fix(radians, digits)} rad`;
export const formatAngle = (radians: number): string => `${formatDeg(radians)} (${formatRad(radians)})`;
/** 1 sr = (180/π)² deg² ≈ 3282.806 deg². */
export const formatSolidAngle = (steradians: number): string => `${fix(steradians, 9)} sr (${fix(steradians * (180 / Math.PI) ** 2, 4)} deg²)`;
export const formatLength = (value: number, unit: string): string => `${fix(value, 6)} ${unit}`;
export const formatNumber = (value: number, digits = 9): string => fix(value, digits);

export function formatRaDec(direction: UnitVec3, precision: number | null = null): { ra: string; dec: string } {
  const { raDeg, raHours, decDeg } = eqjToRaDecDisplay(direction);
  return {
    ra: raDeg === undefined || raHours === undefined ? '—' : `${fix(raHours, precision ?? 6)} h (${fix(raDeg, precision ?? 5)}°)`,
    dec: formatSignedCoordinate(decDeg, precision),
  };
}

/** Longitude text of a frame: RA as hours with degrees, the others in degrees; `undefinedText` at the frame's poles. */
export function formatFrameLongitude(frame: FrameId, angles: FrameAngles, undefinedText: string, precision: number | null = null): string {
  if (angles.lonDeg === undefined) return undefinedText;
  return frame === 'equatorial' ? `${fix(angles.lonDeg / 15, precision ?? 6)} h (${fix(angles.lonDeg, precision ?? 5)}°)` : `${fix(angles.lonDeg, precision ?? 5)}°`;
}

export function formatFrameLatitude(angles: FrameAngles, precision: number | null = null): string {
  return formatSignedCoordinate(angles.latDeg, precision);
}

/** Hours [0, 24) as h:mm:ss.s (sidereal time readouts). */
export function formatHoursHms(hours: number): string {
  const totalTenths = Math.round(hours * 36000) % (24 * 36000);
  const h = Math.floor(totalTenths / 36000);
  const m = Math.floor((totalTenths % 36000) / 600);
  const sTenths = totalTenths % 600;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${(sTenths / 10).toFixed(1).padStart(4, '0')}`;
}

/** Narrows a runtime string (e.g. 'err.' + code) to a known message key, with a fallback. */
export function messageKey(key: string, fallback: MessageKey): MessageKey {
  return key in en ? (key as MessageKey) : fallback;
}
