/**
 * Pure, side-effect-free gnomon, sundial conic, horizon-dip, and solar-noon math core (SAMT v1.1 Stage 4).
 * Zero DOM, React, Three.js, or Zustand imports.
 *
 * Conventions:
 * - Horizontal Azimuth A: 0° = True North, clockwise N → E.
 * - Hour angle H_☉: West-positive (degrees at boundary, radians internally).
 * - Gnomon shadow lies in horizontal ENU dial plane (East +x, North +y).
 */

import { analemmaticSundialGeometry, horizontalSundialLines, type AnalemmaticGeometry, type SundialHourLine } from '../gnomon/sundial';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const EARTH_MEAN_RADIUS_KM = 6371;

export type GnomonStyleMode = 'vertical' | 'polar' | 'custom';
export type GnomonConicKind = 'straight-line' | 'ellipse' | 'parabola' | 'hyperbola';

export interface GnomonInput {
  readonly latitudeDeg: number;
  readonly declinationDeg: number;
  readonly sunAltitudeDeg: number;
  readonly sunAzimuthDeg: number;
  readonly heightM?: number;
  readonly styleMode?: GnomonStyleMode;
  readonly customTiltDeg?: number;
  readonly customTiltAzDeg?: number;
  readonly dialRadiusM?: number;
  readonly maxRenderLengthM?: number;
}

export interface ShadowCurvePoint {
  readonly hourAngleDeg: number;
  readonly eastM: number;
  readonly northM: number;
  readonly altitudeDeg: number;
  readonly lengthM: number;
}

export interface GnomonConicSummary {
  readonly kind: GnomonConicKind;
  readonly eccentricity: number;
}

export interface GnomonExtrema {
  readonly noonAltitudeDeg: number;
  readonly minShadowLengthM: number | null;
  readonly isCircumpolar: boolean;
  readonly midnightAltitudeDeg: number | null;
  readonly maxShadowLengthM: number | null;
}

export interface GnomonEvaluation {
  readonly styleMode: GnomonStyleMode;
  readonly heightM: number;
  readonly effectiveTiltDeg: number;
  readonly effectiveTiltAzDeg: number;
  readonly shadowEastM: number | null;
  readonly shadowNorthM: number | null;
  readonly renderEastM: number | null;
  readonly renderNorthM: number | null;
  readonly shadowLengthM: number | null;
  readonly shadowBearingDeg: number | null;
  readonly gnomonTipLocalM: readonly [number, number, number];
  readonly status: 'finite' | 'zenith' | 'horizon' | 'night';
  readonly infinite: boolean;
  readonly belowHorizon: boolean;
  readonly conic: GnomonConicSummary;
  readonly extrema: GnomonExtrema;
  readonly dailyCurve: readonly ShadowCurvePoint[];
  readonly polarHourLines: readonly SundialHourLine[];
}

const wrap360 = (deg: number): number => ((deg % 360) + 360) % 360;
const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

/**
 * Classifies the shadow-tip conic on a horizontal dial plane:
 *   - 'straight-line' when |δ| < 0.1° (equinox)
 *   - e = cos φ / |sin δ|
 *   - 'parabola' when |e - 1| < 0.02
 *   - 'ellipse' when e < 1 (circumpolar Midnight Sun)
 *   - 'hyperbola' when e > 1 (standard mid-latitude day)
 */
export function computeConicSummary(latitudeDeg: number, declinationDeg: number): GnomonConicSummary {
  const phi = clamp(latitudeDeg, -90, 90);
  const dec = clamp(declinationDeg, -90, 90);
  if (Math.abs(dec) < 0.1) {
    return { kind: 'straight-line', eccentricity: Number.POSITIVE_INFINITY };
  }
  const sinD = Math.abs(Math.sin(dec * DEG));
  if (sinD < 1e-6) {
    return { kind: 'straight-line', eccentricity: Number.POSITIVE_INFINITY };
  }
  const e = Math.abs(Math.cos(phi * DEG)) / sinD;
  if (Math.abs(e - 1) < 0.02) return { kind: 'parabola', eccentricity: e };
  if (e < 1) return { kind: 'ellipse', eccentricity: e };
  return { kind: 'hyperbola', eccentricity: e };
}

/** Noon & (if circumpolar) midnight solar altitude and vertical-gnomon shadow length extrema. */
export function computeGnomonExtrema(latitudeDeg: number, declinationDeg: number, heightM = 1): GnomonExtrema {
  const phi = clamp(latitudeDeg, -90, 90);
  const dec = clamp(declinationDeg, -90, 90);
  const h = Math.max(0.05, heightM);
  const noonAlt = 90 - Math.abs(phi - dec);
  const minShadow = noonAlt > 0.01 ? (noonAlt >= 89.999 ? 0 : h / Math.tan(noonAlt * DEG)) : null;

  const sameHem = phi * dec > 0 || Math.abs(phi) >= 89.99;
  const midnightAltRaw = Math.abs(phi) + Math.abs(dec) - 90;
  const isCircumpolar = sameHem && midnightAltRaw > 0.01;
  const midnightAltitudeDeg = isCircumpolar ? midnightAltRaw : null;
  const maxShadowLengthM = isCircumpolar ? h / Math.tan(midnightAltRaw * DEG) : null;

  return {
    noonAltitudeDeg: noonAlt,
    minShadowLengthM: minShadow,
    isCircumpolar,
    midnightAltitudeDeg,
    maxShadowLengthM,
  };
}

/** Solar ENU unit direction from altitude h and azimuth A (0° = N, clockwise N → E). */
export function sunEnuFromAltAz(altDeg: number, azDeg: number): readonly [number, number, number] {
  const h = altDeg * DEG;
  const a = azDeg * DEG;
  const cosH = Math.cos(h);
  return [cosH * Math.sin(a), cosH * Math.cos(a), Math.sin(h)];
}

/**
 * Canonical right-handed Three.js Y-up unit vector (+X = East, +Y = Up, −Z = North)
 * derived directly from horizontal altitude h and azimuth A (0° = N, clockwise N → E).
 */
export function altAzToSceneVec(altDeg: number, azDeg: number): readonly [number, number, number] {
  const [e, n, u] = sunEnuFromAltAz(altDeg, azDeg);
  return [e, u, -n];
}

export interface SolarRayGeometry {
  readonly sunDir: readonly [number, number, number];
  readonly tipPos: readonly [number, number, number];
  readonly shadowTipPos: readonly [number, number, number];
  readonly sunOrbPos: readonly [number, number, number];
}

/**
 * Computes exact collinear 3D solar ray geometry in Three.js Y-up world coordinates:
 *   sunOrbPos = tipPos + sunDir * orbDistance
 *   shadowTipPos = tipPos - sunDir * (tipPos.y / sunDir.y)  (exact y = 0 ground plane intersection)
 * Guarantees |(shadowTipPos - tipPos) × sunDir| = 0 and |(sunOrbPos - tipPos) × sunDir| = 0.
 */
export function computeSolarRayGeometry(
  tipPos: readonly [number, number, number],
  sunDir: readonly [number, number, number],
  orbDistance = 4.2,
): SolarRayGeometry | null {
  if (sunDir[1] <= 1e-6 || !Number.isFinite(sunDir[1])) return null;
  const t = tipPos[1] / sunDir[1];
  const shadowTipPos: readonly [number, number, number] = [
    tipPos[0] - t * sunDir[0],
    0,
    tipPos[2] - t * sunDir[2],
  ];
  const sunOrbPos: readonly [number, number, number] = [
    tipPos[0] + orbDistance * sunDir[0],
    tipPos[1] + orbDistance * sunDir[1],
    tipPos[2] + orbDistance * sunDir[2],
  ];
  return { sunDir, tipPos, shadowTipPos, sunOrbPos };
}

/** Computes exact gnomon tip position in ENU meters (East, North, Up) for vertical, polar, or custom tilt. */
export function gnomonTipVectorM(
  heightM: number,
  styleMode: GnomonStyleMode,
  latitudeDeg: number,
  customTiltDeg = 0,
  customTiltAzDeg = 0,
): { tip: readonly [number, number, number]; tiltDeg: number; tiltAzDeg: number } {
  if (styleMode === 'vertical') {
    return { tip: [0, 0, heightM], tiltDeg: 0, tiltAzDeg: 0 };
  }
  if (styleMode === 'polar') {
    // Polar-aligned style leans toward NCP (Az 0°) in Northern hemisphere, SCP (Az 180°) in Southern hemisphere
    // by angle (90° - |φ|) from vertical so its angle above the horizontal dial equals |φ|.
    const tiltFromVertical = clamp(90 - Math.abs(latitudeDeg), 0, 82);
    const azDeg = latitudeDeg >= 0 ? 0 : 180;
    const tRad = tiltFromVertical * DEG;
    const aRad = azDeg * DEG;
    const horiz = heightM * Math.sin(tRad);
    return {
      tip: [horiz * Math.sin(aRad), horiz * Math.cos(aRad), heightM * Math.cos(tRad)],
      tiltDeg: tiltFromVertical,
      tiltAzDeg: azDeg,
    };
  }
  const tiltDeg = clamp(customTiltDeg, 0, 75);
  const tiltAzDeg = wrap360(customTiltAzDeg);
  const tRad = tiltDeg * DEG;
  const aRad = tiltAzDeg * DEG;
  const horiz = heightM * Math.sin(tRad);
  return {
    tip: [horiz * Math.sin(aRad), horiz * Math.cos(aRad), heightM * Math.cos(tRad)],
    tiltDeg,
    tiltAzDeg,
  };
}

/**
 * Samples the daily shadow-tip conic curve across sunlit hour angles H_☉ ∈ [-180°, +180°] where h > 1°,
 * clipped cleanly to `dialRadiusM`.
 */
export function sampleDailyShadowCurve(
  latitudeDeg: number,
  declinationDeg: number,
  heightM: number,
  styleMode: GnomonStyleMode,
  customTiltDeg = 0,
  customTiltAzDeg = 0,
  dialRadiusM = 5,
  samples = 180,
): ShadowCurvePoint[] {
  const phi = clamp(latitudeDeg, -90, 90) * DEG;
  const dec = clamp(declinationDeg, -90, 90) * DEG;
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const sinDec = Math.sin(dec);
  const cosDec = Math.cos(dec);
  const { tip } = gnomonTipVectorM(heightM, styleMode, latitudeDeg, customTiltDeg, customTiltAzDeg);
  const out: ShadowCurvePoint[] = [];

  for (let i = 0; i <= samples; i += 1) {
    const hDeg = -180 + (360 * i) / samples;
    const H = hDeg * DEG;
    const sinH = clamp(sinPhi * sinDec + cosPhi * cosDec * Math.cos(H), -1, 1);
    const altDeg = Math.asin(sinH) * RAD;
    if (altDeg <= 1) continue;
    // Standard horizontal ENU components from (φ, δ, H West-positive):
    // East = -cos δ sin H, North = cos φ sin δ - sin φ cos δ cos H, Up = sin h
    const se = -cosDec * Math.sin(H);
    const sn = cosPhi * sinDec - sinPhi * cosDec * Math.cos(H);
    const su = sinH;
    const t = tip[2] / su;
    const eastM = tip[0] - t * se;
    const northM = tip[1] - t * sn;
    const lengthM = Math.hypot(eastM, northM);
    if (lengthM > dialRadiusM * 1.05) continue;
    out.push({ hourAngleDeg: hDeg, eastM, northM, altitudeDeg: altDeg, lengthM });
  }
  return out;
}

/** Full pure evaluation of the 3D Wooden Gnomon instrument. */
export function evaluateGnomon(input: GnomonInput): GnomonEvaluation {
  const heightM = clamp(Number.isFinite(input.heightM) ? input.heightM! : 1, 0.2, 3.0);
  const styleMode: GnomonStyleMode = input.styleMode ?? 'vertical';
  const dialRadiusM = Math.max(1, input.dialRadiusM ?? 5);
  const maxRenderLengthM = Math.max(dialRadiusM, input.maxRenderLengthM ?? dialRadiusM);
  const conic = computeConicSummary(input.latitudeDeg, input.declinationDeg);
  const extrema = computeGnomonExtrema(input.latitudeDeg, input.declinationDeg, heightM);
  const { tip, tiltDeg, tiltAzDeg } = gnomonTipVectorM(
    heightM,
    styleMode,
    input.latitudeDeg,
    input.customTiltDeg,
    input.customTiltAzDeg,
  );
  const polarHourLines = horizontalSundialLines(input.latitudeDeg, 6);
  const dailyCurve = sampleDailyShadowCurve(
    input.latitudeDeg,
    input.declinationDeg,
    heightM,
    styleMode,
    tiltDeg,
    tiltAzDeg,
    dialRadiusM,
    180,
  );

  const alt = input.sunAltitudeDeg;
  const az = wrap360(input.sunAzimuthDeg);
  if (alt < -1e-6) {
    return {
      styleMode,
      heightM,
      effectiveTiltDeg: tiltDeg,
      effectiveTiltAzDeg: tiltAzDeg,
      shadowEastM: null,
      shadowNorthM: null,
      renderEastM: null,
      renderNorthM: null,
      shadowLengthM: null,
      shadowBearingDeg: null,
      gnomonTipLocalM: tip,
      status: 'night',
      infinite: false,
      belowHorizon: true,
      conic,
      extrema,
      dailyCurve,
      polarHourLines,
    };
  }
  if (alt <= 1e-4) {
    return {
      styleMode,
      heightM,
      effectiveTiltDeg: tiltDeg,
      effectiveTiltAzDeg: tiltAzDeg,
      shadowEastM: null,
      shadowNorthM: null,
      renderEastM: null,
      renderNorthM: null,
      shadowLengthM: Number.POSITIVE_INFINITY,
      shadowBearingDeg: wrap360(az + 180),
      gnomonTipLocalM: tip,
      status: 'horizon',
      infinite: true,
      belowHorizon: false,
      conic,
      extrema,
      dailyCurve,
      polarHourLines,
    };
  }

  const sunEnu = sunEnuFromAltAz(alt, az);
  const t = tip[2] / sunEnu[2];
  const eastM = tip[0] - t * sunEnu[0];
  const northM = tip[1] - t * sunEnu[1];
  const len = Math.hypot(eastM, northM);
  const isZenith = styleMode === 'vertical' && alt >= 89.999;
  const clampScale = len > maxRenderLengthM ? maxRenderLengthM / len : 1;

  return {
    styleMode,
    heightM,
    effectiveTiltDeg: tiltDeg,
    effectiveTiltAzDeg: tiltAzDeg,
    shadowEastM: isZenith ? 0 : eastM,
    shadowNorthM: isZenith ? 0 : northM,
    renderEastM: isZenith ? 0 : eastM * clampScale,
    renderNorthM: isZenith ? 0 : northM * clampScale,
    shadowLengthM: isZenith ? 0 : len,
    shadowBearingDeg: isZenith ? null : wrap360(az + 180),
    gnomonTipLocalM: tip,
    status: isZenith ? 'zenith' : 'finite',
    infinite: false,
    belowHorizon: false,
    conic,
    extrema,
    dailyCurve,
    polarHourLines,
  };
}

/** Re-export analemmatic sundial helper (tan γ = tan(15°·t)/sin φ, z = M cos φ tan δ). */
export function computeAnalemmaticDial(latitudeDeg: number, declinationDeg: number, majorAxisM = 1): AnalemmaticGeometry {
  return analemmaticSundialGeometry(latitudeDeg, declinationDeg, majorAxisM);
}

/** Biruni horizon dip geometry: distance d = √(2Rh + h²) and dip angle θ = acos(R / (R + h)). */
export function computeHorizonDip(heightM: number, earthRadiusKm = EARTH_MEAN_RADIUS_KM): {
  horizonDistanceKm: number;
  dipDeg: number;
  dipArcmin: number;
} {
  const hKm = Math.max(0, heightM) / 1000;
  const r = Math.max(1, earthRadiusKm);
  const horizonDistanceKm = Math.sqrt(2 * r * hKm + hKm * hKm);
  const dipRad = Math.acos(clamp(r / (r + hKm), -1, 1));
  const dipDeg = dipRad * RAD;
  return { horizonDistanceKm, dipDeg, dipArcmin: dipDeg * 60 };
}

/** Inverse Biruni formula: observer height (m) producing a given geometric horizon dip in arcminutes. */
export function solveHeightForDipArcmin(dipArcmin: number, earthRadiusKm = EARTH_MEAN_RADIUS_KM): number {
  const dipRad = clamp(dipArcmin / 60, 0.001, 89) * DEG;
  const hKm = earthRadiusKm * (1 / Math.cos(dipRad) - 1);
  return hKm * 1000;
}

/** Latitude from Prime Vertical crossing altitude h_PV at solar declination δ: sin φ = sin δ / sin h_PV. */
export function solveLatitudeFromPrimeVertical(declinationDeg: number, primeVerticalAltDeg: number): number | null {
  const ratio = Math.sin(declinationDeg * DEG) / Math.sin(primeVerticalAltDeg * DEG);
  if (!Number.isFinite(ratio) || Math.abs(ratio) > 1) return null;
  return Math.asin(ratio) * RAD;
}

/** Zone Time (hours) + meridian + longitude + EoT (minutes) → Apparent Solar Hour Angle HA_☉ (hours in [0, 24)). */
export function zoneTimeToSolarHourAngleHours(
  zoneTimeHours: number,
  zoneOffsetHours: number,
  longitudeEastDeg: number,
  eotMinutes: number,
): number {
  const utcHours = zoneTimeHours - zoneOffsetHours;
  const lmtHours = utcHours + longitudeEastDeg / 15;
  const astHours = lmtHours + eotMinutes / 60;
  return ((astHours - 12) % 24 + 24) % 24;
}
