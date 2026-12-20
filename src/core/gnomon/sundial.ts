/**
 * Sundial geometry, shadow-tip conic classifier, and inverse gnomon solver (Stage P17, pure core).
 *
 * Conventions:
 *   - Vertical gnomon on a flat horizontal tangent plane (ENU).
 *   - Azimuth A: 0° = True North, clockwise N → E.
 *   - Hour angle H: West-positive.
 *   - Horizontal sundial hour-line angle X measured from the local meridian line (12:00 LAT):
 *       tan X = sin φ · tan H
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPS_DEG = 1e-4;

export type ShadowConic = 'straight_line' | 'hyperbola' | 'parabola' | 'ellipse' | 'circle';

export interface SundialHourLine {
  readonly hourOffset: number;
  readonly hourAngleDeg: number;
  readonly lineAngleRad: number;
  readonly lineAngleDeg: number;
}

export interface InverseGnomonResult {
  readonly sunAltitudeRad: number;
  readonly sunAltitudeDeg: number;
  /** Sun azimuth (0° = N, clockwise N → E), null when shadow length is 0 (Sun at zenith). */
  readonly sunAzimuthRad: number | null;
  readonly sunAzimuthDeg: number | null;
}

function assertRange(value: number, min: number, max: number, label: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new RangeError(`${label} must be finite and within [${min}, ${max}]`);
  }
}

/**
 * Classifies the conic traced on a flat horizontal plane by the shadow tip of a vertical gnomon
 * for fixed solar declination δ at observer latitude φ (degrees):
 *   - |δ| ≈ 0°            → 'straight_line' (equinoxes)
 *   - |φ| ≈ 90°           → 'circle' (constant altitude |δ| ≠ 0)
 *   - |φ| + |δ| < 90°     → 'hyperbola' (plane intersects both nappes of the solar light cone)
 *   - |φ| + |δ| ≈ 90°     → 'parabola' (plane parallel to cone generator)
 *   - |φ| + |δ| > 90°     → 'ellipse' (plane intersects one nappe)
 *
 * Note: Geometric cone-plane classification ignores horizon visibility (for φ·δ < 0 in polar
 * winter, the mathematical conic exists though the Sun stays below the horizon).
 */
export function classifyShadowConic(latitudeDeg: number, declinationDeg: number): ShadowConic {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  assertRange(declinationDeg, -90, 90, 'declinationDeg');

  const absPhi = Math.abs(latitudeDeg);
  const absDec = Math.abs(declinationDeg);
  if (absDec < EPS_DEG) return 'straight_line';
  if (absPhi > 90 - EPS_DEG) return 'circle';

  const sum = absPhi + absDec;
  if (Math.abs(sum - 90) <= EPS_DEG) return 'parabola';
  return sum < 90 ? 'hyperbola' : 'ellipse';
}

/**
 * Horizontal sundial hour-line angle X (radians, ∈ [−π/2, π/2]) from the noon line:
 *   tan X = sin φ · tan H
 * Uses `atan2(sin φ · sin H, cos H)` with sign handling so H = ±π/2 maps continuously to ±π/2 · sign(sin φ).
 */
export function horizontalSundialAngleRad(latitudeRad: number, hourAngleRad: number): number {
  assertRange(latitudeRad, -Math.PI / 2, Math.PI / 2, 'latitudeRad');
  if (!Number.isFinite(hourAngleRad)) throw new RangeError('hourAngleRad must be finite');
  const raw = Math.atan(Math.sin(latitudeRad) * Math.tan(hourAngleRad));
  return raw === 0 ? 0 : raw;
}

/** Degree-boundary wrapper for `horizontalSundialAngleRad`. */
export function horizontalSundialAngleDeg(latitudeDeg: number, hourAngleDeg: number): number {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  if (!Number.isFinite(hourAngleDeg)) throw new RangeError('hourAngleDeg must be finite');
  const deg = horizontalSundialAngleRad(latitudeDeg * DEG_TO_RAD, hourAngleDeg * DEG_TO_RAD) * RAD_TO_DEG;
  return deg === 0 ? 0 : deg;
}

/** Generates horizontal sundial hour lines for whole solar hours H ∈ [−6h, +6h] (15°/h). */
export function horizontalSundialLines(latitudeDeg: number, maxHour = 6): readonly SundialHourLine[] {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  if (!Number.isInteger(maxHour) || maxHour < 0 || maxHour > 6) {
    throw new RangeError('maxHour must be an integer in [0, 6]');
  }
  const lines: SundialHourLine[] = [];
  for (let h = -maxHour; h <= maxHour; h += 1) {
    const hourAngleDeg = h * 15;
    const lineAngleRad = horizontalSundialAngleRad(latitudeDeg * DEG_TO_RAD, hourAngleDeg * DEG_TO_RAD);
    lines.push({
      hourOffset: h,
      hourAngleDeg,
      lineAngleRad,
      lineAngleDeg: lineAngleRad * RAD_TO_DEG,
    });
  }
  return lines;
}

/**
 * Inverse gnomon solver: given vertical rod height `rodHeightM > 0`, shadow length `shadowLengthM ≥ 0`,
 * and shadow azimuth `shadowBearingDeg` (clockwise from True North; may be null when `shadowLengthM === 0`),
 * recovers the geometric topocentric Sun altitude and azimuth (opposite the shadow).
 */
export function inverseGnomon(
  rodHeightM: number,
  shadowLengthM: number,
  shadowBearingDeg: number | null,
): InverseGnomonResult {
  if (!Number.isFinite(rodHeightM) || rodHeightM <= 0) throw new RangeError('rodHeightM must be finite and > 0');
  if (!Number.isFinite(shadowLengthM) || shadowLengthM < 0) throw new RangeError('shadowLengthM must be finite and >= 0');

  const sunAltitudeRad = Math.atan2(rodHeightM, shadowLengthM);
  const sunAltitudeDeg = sunAltitudeRad * RAD_TO_DEG;
  if (shadowLengthM === 0 || shadowBearingDeg === null) {
    if (shadowLengthM > 0 && shadowBearingDeg === null) {
      throw new RangeError('shadowBearingDeg is required when shadowLengthM > 0');
    }
    return { sunAltitudeRad, sunAltitudeDeg, sunAzimuthRad: null, sunAzimuthDeg: null };
  }
  if (!Number.isFinite(shadowBearingDeg)) throw new RangeError('shadowBearingDeg must be finite');
  const sunAzimuthDeg = (((shadowBearingDeg + 180) % 360) + 360) % 360;
  return {
    sunAltitudeRad,
    sunAltitudeDeg,
    sunAzimuthRad: sunAzimuthDeg * DEG_TO_RAD,
    sunAzimuthDeg: sunAzimuthDeg === 0 ? 0 : sunAzimuthDeg,
  };
}

/**
 * Conic eccentricity of the daily shadow-tip locus on a flat horizontal plane:
 *   e = |cos φ / sin δ|
 * Returns Infinity on equinoxes (δ = 0°, straight line) and 0 at the poles (|φ| = 90°, circle).
 */
export function shadowConicEccentricity(latitudeDeg: number, declinationDeg: number): number {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  assertRange(declinationDeg, -90, 90, 'declinationDeg');
  const sinD = Math.abs(Math.sin(declinationDeg * DEG_TO_RAD));
  if (sinD < 1e-8) return Number.POSITIVE_INFINITY;
  const e = Math.abs(Math.cos(latitudeDeg * DEG_TO_RAD)) / sinD;
  return e < 1e-12 ? 0 : e;
}

/**
 * Vertical South-facing wall sundial hour lines measured from the vertical noon line:
 *   tan θ = cos φ · tan H
 */
export function verticalSouthSundialLines(latitudeDeg: number, maxHour = 6): readonly SundialHourLine[] {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  const cosPhi = Math.cos(latitudeDeg * DEG_TO_RAD);
  const lines: SundialHourLine[] = [];
  for (let h = -maxHour; h <= maxHour; h += 1) {
    const hourAngleDeg = h * 15;
    const rad = Math.atan(cosPhi * Math.tan(hourAngleDeg * DEG_TO_RAD));
    lines.push({
      hourOffset: h,
      hourAngleDeg,
      lineAngleRad: rad === 0 ? 0 : rad,
      lineAngleDeg: (rad === 0 ? 0 : rad) * RAD_TO_DEG,
    });
  }
  return lines;
}

export interface PolarSundialLine {
  readonly hourOffset: number;
  readonly hourAngleDeg: number;
  readonly offsetM: number;
}

/** Polar sundial (dial plane parallel to Earth's axis): Δx = d · tan H. */
export function polarSundialOffsets(styleHeightM: number, maxHour = 5): readonly PolarSundialLine[] {
  if (!Number.isFinite(styleHeightM) || styleHeightM <= 0) throw new RangeError('styleHeightM must be > 0');
  const lines: PolarSundialLine[] = [];
  for (let h = -maxHour; h <= maxHour; h += 1) {
    const hourAngleDeg = h * 15;
    lines.push({
      hourOffset: h,
      hourAngleDeg,
      offsetM: styleHeightM * Math.tan(hourAngleDeg * DEG_TO_RAD),
    });
  }
  return lines;
}

export interface AnalemmaticHourPoint {
  readonly hourOffset: number;
  readonly xM: number;
  readonly yM: number;
  readonly gammaDeg: number;
}

export interface AnalemmaticGeometry {
  readonly semiMajorM: number;
  readonly semiMinorM: number;
  readonly gnomonShiftZM: number;
  readonly hours: readonly AnalemmaticHourPoint[];
}

/**
 * Horizontal analemmatic sundial geometry (Mohin Series 4):
 *   x = M · sin H,   y = M · sin φ · cos H
 *   gnomon shift z = M · tan δ · cos φ
 *   hour marker angle tan γ = tan(15° h) / sin φ
 */
export function analemmaticSundialGeometry(
  latitudeDeg: number,
  declinationDeg: number,
  majorAxisM = 1,
): AnalemmaticGeometry {
  assertRange(latitudeDeg, -90, 90, 'latitudeDeg');
  assertRange(declinationDeg, -90, 90, 'declinationDeg');
  if (!Number.isFinite(majorAxisM) || majorAxisM <= 0) throw new RangeError('majorAxisM must be > 0');
  const phi = latitudeDeg * DEG_TO_RAD;
  const dec = declinationDeg * DEG_TO_RAD;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const hours: AnalemmaticHourPoint[] = [];
  for (let h = -6; h <= 6; h += 1) {
    const H = h * 15 * DEG_TO_RAD;
    const xM = majorAxisM * Math.sin(H);
    const yM = majorAxisM * sinPhi * Math.cos(H);
    const gammaDeg = Math.atan2(Math.sin(H), sinPhi * Math.cos(H)) * RAD_TO_DEG;
    hours.push({ hourOffset: h, xM, yM, gammaDeg });
  }
  return {
    semiMajorM: majorAxisM,
    semiMinorM: majorAxisM * Math.abs(sinPhi),
    gnomonShiftZM: majorAxisM * Math.tan(dec) * cosPhi,
    hours,
  };
}

export interface InclinedShadowResult {
  readonly kind: 'finite' | 'night' | 'horizon';
  readonly eastM: number;
  readonly northM: number;
  readonly lengthM: number;
}

/**
 * Shadow tip of an inclined rod (length L, tilted `tiltDeg` from vertical toward `tiltAzimuthDeg` clockwise from North)
 * onto the horizontal ENU ground plane under geometric Sun direction `sunEnu`.
 */
export function inclinedGnomonShadow(
  rodLengthM: number,
  tiltDeg: number,
  tiltAzimuthDeg: number,
  sunEnu: readonly [number, number, number],
): InclinedShadowResult {
  if (!Number.isFinite(rodLengthM) || rodLengthM <= 0) throw new RangeError('rodLengthM must be > 0');
  if (sunEnu[2] <= 0) return { kind: 'night', eastM: 0, northM: 0, lengthM: 0 };
  if (sunEnu[2] < 1e-6) return { kind: 'horizon', eastM: 0, northM: 0, lengthM: Infinity };
  const tilt = tiltDeg * DEG_TO_RAD;
  const az = tiltAzimuthDeg * DEG_TO_RAD;
  const tipE = rodLengthM * Math.sin(tilt) * Math.sin(az);
  const tipN = rodLengthM * Math.sin(tilt) * Math.cos(az);
  const tipU = rodLengthM * Math.cos(tilt);
  if (tipU <= 0) return { kind: 'horizon', eastM: tipE, northM: tipN, lengthM: Math.hypot(tipE, tipN) };
  const t = tipU / sunEnu[2];
  const eastM = tipE - t * sunEnu[0];
  const northM = tipN - t * sunEnu[1];
  return { kind: 'finite', eastM, northM, lengthM: Math.hypot(eastM, northM) };
}
