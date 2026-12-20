/**
 * Equation of Time (Stage P17, pure core — zero provider/DOM imports).
 *
 * Sign convention: EoT = AST − MST = (L₀ − α_sun) expressed in time units (4 min per degree).
 *   - Positive EoT: apparent Sun crosses the meridian EARLY (sundial is ahead of mean clock).
 *   - Negative EoT: apparent Sun crosses the meridian LATE (sundial is behind mean clock).
 *
 * Two complementary routes are provided:
 *   1. Exact provider-backed route: `meanSunLongitudeJ2000Deg(jdUt)` paired with the adapter's
 *      apparent geocentric Sun RA of date via `equationOfTimeFromRa()`.
 *   2. First-order analytic decomposition (`analyticEquationOfTime`) separating the orbital
 *      eccentricity term (−2e sin M) from the obliquity term (+tan²(ε/2) sin 2L) for teaching.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_MIN = 720 / Math.PI; // (180 / π) * 4 minutes per radian

export const DEFAULT_EARTH_ECCENTRICITY = 0.0167086;
export const DEFAULT_OBLIQUITY_J2000_DEG = 23.439291;
export const TROPICAL_YEAR_DAYS = 365.2422;
export const DEFAULT_PERIHELION_DOY = 3;
export const DEFAULT_EQUINOX_DOY = 79;

export interface EquationOfTimeValue {
  /** AST − MST in minutes (positive = sundial ahead of mean solar time). */
  readonly minutes: number;
  /** AST − MST in seconds. */
  readonly seconds: number;
  /** Angular difference (L₀ − α) wrapped to (−180°, +180°], degrees. */
  readonly deltaDeg: number;
}

export interface AnalyticEoTOptions {
  readonly eccentricity?: number;
  readonly obliquityDeg?: number;
  readonly perihelionDoy?: number;
  readonly equinoxDoy?: number;
  readonly yearDays?: number;
}

export interface AnalyticEoTValue {
  readonly dayOfYear: number;
  readonly meanAnomalyRad: number;
  readonly meanLongitudeRad: number;
  readonly eccentricityMin: number;
  readonly obliquityMin: number;
  readonly totalMin: number;
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
}

/** Wraps an angle in degrees to (−180, +180]. */
export function wrapSignedDegrees(degrees: number): number {
  assertFinite(degrees, 'angle');
  let d = ((degrees + 180) % 360 + 360) % 360 - 180;
  if (d <= -180) d += 360;
  return d === 0 ? 0 : d;
}

/** Julian Date (UT) from UTC milliseconds since 1970-01-01T00:00:00Z (UT1 ≈ UTC). */
export function utcMsToJulianDate(utcMs: number): number {
  assertFinite(utcMs, 'utcMs');
  return utcMs / 86_400_000 + 2_440_587.5;
}

/**
 * Geometric mean longitude of the Sun referred to the mean equinox of date (degrees, [0, 360)).
 * Meeus, Astronomical Algorithms, Eq. (28.2).
 */
export function meanSunLongitudeJ2000Deg(jdUt: number): number {
  assertFinite(jdUt, 'jdUt');
  const tau = (jdUt - 2_451_545.0) / 365_250.0; // Julian millennia since J2000.0
  const l0 =
    280.4664567 +
    360_007.6982779 * tau +
    0.03032028 * tau * tau +
    (tau * tau * tau) / 49_931 -
    (tau * tau * tau * tau) / 15_300 -
    (tau * tau * tau * tau * tau) / 2_000_000;
  const wrapped = ((l0 % 360) + 360) % 360;
  return wrapped === 0 ? 0 : wrapped;
}

/**
 * Exact Equation of Time (AST − MST) given the mean Sun longitude L₀ and the apparent Sun
 * right ascension α of date (both in degrees).
 * Note: nutation in longitude Δψ·cos(ε) is small (~1″ ≈ 0.07 s); callers needing sub-second
 * agreement with almanacs should pass L₀ corrected for nutation if available.
 */
export function equationOfTimeFromRa(meanSunLongitudeDeg: number, apparentSunRaDeg: number): EquationOfTimeValue {
  assertFinite(meanSunLongitudeDeg, 'meanSunLongitudeDeg');
  assertFinite(apparentSunRaDeg, 'apparentSunRaDeg');
  const deltaDeg = wrapSignedDegrees(meanSunLongitudeDeg - apparentSunRaDeg);
  const minutes = deltaDeg * 4;
  return { minutes, seconds: minutes * 60, deltaDeg };
}

/**
 * First-order analytic Equation of Time decomposition for teaching and "what-if" (ε, e) plots:
 *   M = 2π (d − d_perihelion) / Y
 *   L = 2π (d − d_equinox) / Y
 *   EoT_ecc ≈ −2e sin(M) · (720/π) min
 *   EoT_obl ≈  tan²(ε/2) sin(2L) · (720/π) min
 *   EoT_total = EoT_ecc + EoT_obl
 */
export function analyticEquationOfTime(dayOfYear: number, options: AnalyticEoTOptions = {}): AnalyticEoTValue {
  assertFinite(dayOfYear, 'dayOfYear');
  const eccentricity = options.eccentricity ?? DEFAULT_EARTH_ECCENTRICITY;
  const obliquityDeg = options.obliquityDeg ?? DEFAULT_OBLIQUITY_J2000_DEG;
  const perihelionDoy = options.perihelionDoy ?? DEFAULT_PERIHELION_DOY;
  const equinoxDoy = options.equinoxDoy ?? DEFAULT_EQUINOX_DOY;
  const yearDays = options.yearDays ?? TROPICAL_YEAR_DAYS;

  if (!Number.isFinite(eccentricity) || eccentricity < 0 || eccentricity >= 1) {
    throw new RangeError('eccentricity must be in [0, 1)');
  }
  if (!Number.isFinite(obliquityDeg) || obliquityDeg < 0 || obliquityDeg >= 90) {
    throw new RangeError('obliquityDeg must be in [0, 90)');
  }
  if (!Number.isFinite(yearDays) || yearDays <= 0) {
    throw new RangeError('yearDays must be positive');
  }

  const meanAnomalyRad = (2 * Math.PI * (dayOfYear - perihelionDoy)) / yearDays;
  const meanLongitudeRad = (2 * Math.PI * (dayOfYear - equinoxDoy)) / yearDays;
  const y = Math.tan((obliquityDeg * DEG_TO_RAD) / 2) ** 2;

  const eccentricityMin = -2 * eccentricity * Math.sin(meanAnomalyRad) * RAD_TO_MIN;
  const obliquityMin = y * Math.sin(2 * meanLongitudeRad) * RAD_TO_MIN;
  return {
    dayOfYear,
    meanAnomalyRad,
    meanLongitudeRad,
    eccentricityMin,
    obliquityMin,
    totalMin: eccentricityMin + obliquityMin,
  };
}
