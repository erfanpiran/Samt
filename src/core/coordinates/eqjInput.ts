import { fail, ok, type GeometryResult } from '../geometry/result';
import { unitVector, type UnitVec3 } from '../geometry/vector';
import { eqjVectorToRaDec } from './displayAxes';

/**
 * Numeric EQJ input/output at the UI boundary (before the full frame system of P04).
 * Right ascension is ALWAYS tagged with its unit: hours [0, 24) or degrees [0, 360) — 24 h = 360°.
 * Declination is in degrees [−90, +90]. Vectors use the canonical EQJ basis (SCIENCE_CONVENTIONS §2.3).
 */

export type RaUnit = 'hours' | 'degrees';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Parses a user-typed number. Accepts Persian/Arabic-Indic digits, the Arabic decimal separator (٫) and a comma
 * decimal separator; rejects empty, partial ("1e", "-") and non-finite input. Returns null when invalid.
 */
export function parseUserNumber(text: string): number | null {
  let normalized = '';
  for (const char of text.trim()) {
    const persian = PERSIAN_DIGITS.indexOf(char);
    const arabic = ARABIC_DIGITS.indexOf(char);
    if (persian >= 0) normalized += String(persian);
    else if (arabic >= 0) normalized += String(arabic);
    else if (char === '٫' || char === ',') normalized += '.';
    else if (char === '−' || char === '–') normalized += '-';
    else normalized += char;
  }
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function raToDegrees(value: number, unit: RaUnit): number {
  return unit === 'hours' ? value * 15 : value;
}

/** Converts validated RA/Dec to an EQJ unit vector. */
export function raDecToEqj(ra: number, raUnit: RaUnit, decDeg: number): GeometryResult<UnitVec3> {
  const raMax = raUnit === 'hours' ? 24 : 360;
  if (!Number.isFinite(ra) || ra < 0 || ra >= raMax) {
    return fail('invalid-angle', raUnit === 'hours' ? 'RA must be in [0, 24) h' : 'RA must be in [0, 360)°', { ra });
  }
  if (!Number.isFinite(decDeg) || decDeg < -90 || decDeg > 90) return fail('invalid-angle', 'Dec must be in [−90, +90]°', { dec: decDeg });
  const alpha = (raToDegrees(ra, raUnit) * Math.PI) / 180;
  const delta = (decDeg * Math.PI) / 180;
  return unitVector([Math.cos(delta) * Math.cos(alpha), Math.cos(delta) * Math.sin(alpha), Math.sin(delta)]);
}

/** Parses typed RA/Dec strings; `invalid-angle` covers both unparsable and out-of-range input. */
export function parseRaDec(raText: string, raUnit: RaUnit, decText: string): GeometryResult<UnitVec3> {
  const ra = parseUserNumber(raText);
  const dec = parseUserNumber(decText);
  if (ra === null) return fail('invalid-angle', 'RA is not a number');
  if (dec === null) return fail('invalid-angle', 'Dec is not a number');
  return raDecToEqj(ra, raUnit, dec);
}

export interface RaDecDisplay {
  /** RA in degrees [0, 360), undefined at the poles. */
  readonly raDeg: number | undefined;
  readonly raHours: number | undefined;
  readonly decDeg: number;
}

export function eqjToRaDecDisplay(v: UnitVec3): RaDecDisplay {
  const { raDeg, decDeg } = eqjVectorToRaDec(v);
  return { raDeg, raHours: raDeg === undefined ? undefined : raDeg / 15, decDeg };
}

/** Parses an angular radius in degrees for a small circle: must be strictly inside (0°, 180°). */
export function parseAngularRadiusDeg(text: string): GeometryResult<number> {
  const value = parseUserNumber(text);
  if (value === null || value <= 0 || value >= 180) return fail('invalid-angle', 'angular radius must be in (0°, 180°)', { value: value ?? NaN });
  return ok((value * Math.PI) / 180);
}
