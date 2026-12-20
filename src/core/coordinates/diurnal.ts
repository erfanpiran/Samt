/**
 * Diurnal arc, rising/setting azimuth, twilight bounds, and meridian culminations (Stage P17, pure core).
 *
 * Conventions (docs/SCIENCE_CONVENTIONS.md):
 *   - Azimuth A: 0° = True North, clockwise N → E (E = 90°, S = 180°, W = 270°).
 *   - Hour angle H: West-positive (H₀ ∈ [0, π] is the semi-diurnal arc).
 *   - Fixed declination δ on a spherical celestial sphere (no diurnal motion of δ, no parallax).
 *   - Horizon threshold h₀ is explicit: 0° geometric, −50′ apparent sunrise/sunset,
 *     −6° civil, −12° nautical, −18° astronomical twilight.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPS = 1e-12;

export const HORIZON_THRESHOLDS_DEG = {
  geometric: 0,
  apparentSunrise: -50 / 60,
  civilTwilight: -6,
  nauticalTwilight: -12,
  astronomicalTwilight: -18,
} as const;

export type DiurnalRegime = 'normal' | 'circumpolar' | 'never_rises';
export type MeridianSide = 'north' | 'south' | 'zenith';

export interface DiurnalResult {
  readonly regime: DiurnalRegime;
  /** Semi-diurnal hour angle in radians, [0, π]. */
  readonly h0Rad: number;
  /** Semi-diurnal hour angle in degrees, [0, 180]. */
  readonly h0Deg: number;
  /** Total duration above threshold h₀ in hours, [0, 24]. */
  readonly durationHours: number;
  /** Rising azimuth in radians [0, 2π), N → E; null when no rise/set crossing exists. */
  readonly riseAzimuthRad: number | null;
  /** Rising azimuth in degrees [0, 360), N → E; null when no rise/set crossing exists. */
  readonly riseAzimuthDeg: number | null;
  /** Setting azimuth in radians [0, 2π), N → E; null when no rise/set crossing exists. */
  readonly setAzimuthRad: number | null;
  /** Setting azimuth in degrees [0, 360), N → E; null when no rise/set crossing exists. */
  readonly setAzimuthDeg: number | null;
  /** Upper meridian culmination altitude in radians. */
  readonly hUpperRad: number;
  /** Upper meridian culmination altitude in degrees. */
  readonly hUpperDeg: number;
  /** Lower meridian culmination altitude in radians. */
  readonly hLowerRad: number;
  /** Lower meridian culmination altitude in degrees. */
  readonly hLowerDeg: number;
  /** Direction of upper culmination relative to the zenith (δ > φ → 'north', δ < φ → 'south', δ = φ → 'zenith'). */
  readonly meridianSide: MeridianSide;
}

function clampUnit(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function assertRange(value: number, min: number, max: number, label: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} must be finite and within [${min}, ${max}]`);
  }
}

/**
 * Pure radian diurnal-arc solver for fixed declination δ at latitude φ and altitude threshold h₀.
 */
export function diurnalArcRad(latitudeRad: number, declinationRad: number, thresholdRad = 0): DiurnalResult {
  const halfPi = Math.PI / 2;
  assertRange(latitudeRad, -halfPi, halfPi, 'latitudeRad');
  assertRange(declinationRad, -halfPi, halfPi, 'declinationRad');
  assertRange(thresholdRad, -halfPi, halfPi, 'thresholdRad');

  const hUpperRad = halfPi - Math.abs(latitudeRad - declinationRad);
  const hLowerRad = Math.abs(latitudeRad + declinationRad) - halfPi;
  const meridianSide: MeridianSide =
    Math.abs(declinationRad - latitudeRad) < EPS ? 'zenith' : declinationRad > latitudeRad ? 'north' : 'south';

  const cosPhi = Math.cos(latitudeRad);
  const sinPhi = Math.sin(latitudeRad);
  const cosDec = Math.cos(declinationRad);
  const sinDec = Math.sin(declinationRad);
  const denom = cosPhi * cosDec;

  let regime: DiurnalRegime;
  let h0Rad: number;
  let riseAzimuthRad: number | null = null;
  let setAzimuthRad: number | null = null;

  if (Math.abs(denom) < EPS) {
    // At geographic poles (constant altitude = ±δ) or celestial poles (constant altitude = ±φ).
    // Strictly above h₀ stays circumpolar; at or below never yields a distinct rise/set crossing.
    regime = hUpperRad > thresholdRad + EPS ? 'circumpolar' : 'never_rises';
    h0Rad = regime === 'circumpolar' ? Math.PI : 0;
  } else {
    const cosH0 = (Math.sin(thresholdRad) - sinPhi * sinDec) / denom;
    if (cosH0 <= -1 + EPS) {
      regime = 'circumpolar';
      h0Rad = Math.PI;
    } else if (cosH0 >= 1 - EPS) {
      regime = 'never_rises';
      h0Rad = 0;
    } else {
      regime = 'normal';
      h0Rad = Math.acos(clampUnit(cosH0));
      const cosH = Math.cos(thresholdRad);
      if (Math.abs(cosPhi * cosH) >= EPS) {
        const cosA = (sinDec - sinPhi * Math.sin(thresholdRad)) / (cosPhi * cosH);
        const rawA = Math.acos(clampUnit(cosA));
        riseAzimuthRad = rawA;
        setAzimuthRad = rawA === 0 ? 0 : 2 * Math.PI - rawA;
      }
    }
  }

  const h0Deg = h0Rad * RAD_TO_DEG;
  return {
    regime,
    h0Rad,
    h0Deg,
    durationHours: (2 * h0Deg) / 15,
    riseAzimuthRad,
    riseAzimuthDeg: riseAzimuthRad === null ? null : riseAzimuthRad * RAD_TO_DEG,
    setAzimuthRad,
    setAzimuthDeg: setAzimuthRad === null ? null : setAzimuthRad * RAD_TO_DEG,
    hUpperRad,
    hUpperDeg: hUpperRad * RAD_TO_DEG,
    hLowerRad,
    hLowerDeg: hLowerRad * RAD_TO_DEG,
    meridianSide,
  };
}

/**
 * Degree-boundary wrapper for `diurnalArcRad`.
 */
export function diurnalArc(latitudeDeg: number, declinationDeg: number, thresholdDeg = 0): DiurnalResult {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  assertRange(declinationDeg, -90, 90, 'declinationDeg');
  assertRange(thresholdDeg, -90, 90, 'thresholdDeg');
  return diurnalArcRad(latitudeDeg * DEG_TO_RAD, declinationDeg * DEG_TO_RAD, thresholdDeg * DEG_TO_RAD);
}
