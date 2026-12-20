/**
 * Observational Spherical Astronomy quantities (Stage P17, pure core).
 *
 * Includes:
 *   1. Parallactic angle q at object X in the P–Z–X astronomical triangle.
 *   2. Geometric and approximate refracted horizon dip for elevated observers.
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EPS = 1e-12;

/** Conventional mean Earth radius used in textbook/Olympiad horizon-dip formulas (metres). */
export const EARTH_MEAN_RADIUS_M = 6_371_000;

/** Approximate terrestrial refraction multiplier applied to geometric dip (k ≈ 0.08 → 0.92). */
export const REFRACTED_DIP_FACTOR = 0.92;

export interface HorizonDipResult {
  readonly heightM: number;
  readonly earthRadiusM: number;
  readonly geometricRad: number;
  readonly geometricDeg: number;
  readonly geometricArcmin: number;
  /** Approximate terrestrial-refracted dip (~0.92 · θ_geom); separate from sky Saemundsson refraction. */
  readonly refractedRad: number;
  readonly refractedDeg: number;
  readonly refractedArcmin: number;
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
}

/**
 * Parallactic angle q ∈ (−π, π] (radians) at object X in the astronomical triangle P–Z–X:
 *   tan q = sin H / (tan φ cos δ − sin δ cos H)
 *
 * Evaluated in the pole-safe multiplied form (since cos φ ≥ 0 for all φ ∈ [−π/2, π/2]):
 *   q = atan2(sin H · cos φ, sin φ · cos δ − cos φ · sin δ · cos H)
 *
 * Returns `null` when degenerate (object at zenith/nadir or celestial pole).
 * Sign matches West-positive hour angle H: positive West of meridian, negative East,
 * 0° at upper culmination South of zenith (δ < φ), 180° North of zenith (δ > φ).
 */
export function parallacticAngleRad(latitudeRad: number, declinationRad: number, hourAngleRad: number): number | null {
  assertFinite(latitudeRad, 'latitudeRad');
  assertFinite(declinationRad, 'declinationRad');
  assertFinite(hourAngleRad, 'hourAngleRad');
  if (Math.abs(latitudeRad) > Math.PI / 2 || Math.abs(declinationRad) > Math.PI / 2) {
    throw new RangeError('latitudeRad and declinationRad must be within [-pi/2, pi/2]');
  }

  const sinPhi = Math.sin(latitudeRad);
  const cosPhi = Math.cos(latitudeRad);
  const sinDec = Math.sin(declinationRad);
  const cosDec = Math.cos(declinationRad);
  if (Math.abs(cosDec) < EPS) return null; // Undefined at the celestial poles (no unique hour circle).
  const sinH = Math.sin(hourAngleRad);
  const cosH = Math.cos(hourAngleRad);

  const num = sinH * cosPhi;
  const den = sinPhi * cosDec - cosPhi * sinDec * cosH;
  if (Math.hypot(num, den) < EPS) return null;
  const q = Math.atan2(num, den);
  return q === 0 ? 0 : q;
}

/** Degree-boundary wrapper for `parallacticAngleRad`. */
export function parallacticAngleDeg(latitudeDeg: number, declinationDeg: number, hourAngleDeg: number): number | null {
  assertFinite(latitudeDeg, 'latitudeDeg');
  assertFinite(declinationDeg, 'declinationDeg');
  assertFinite(hourAngleDeg, 'hourAngleDeg');
  if (Math.abs(latitudeDeg) > 90 || Math.abs(declinationDeg) > 90) {
    throw new RangeError('latitudeDeg and declinationDeg must be within [-90, 90]');
  }
  const q = parallacticAngleRad(latitudeDeg * DEG_TO_RAD, declinationDeg * DEG_TO_RAD, hourAngleDeg * DEG_TO_RAD);
  if (q === null) return null;
  const deg = q * RAD_TO_DEG;
  return deg === 0 ? 0 : deg;
}

/**
 * Horizon dip for an observer at height `heightM ≥ 0` above a spherical sea level of radius `earthRadiusM`:
 *   θ_geom = acos(R_E / (R_E + h))
 *   θ_refr ≈ 0.92 · θ_geom
 */
export function horizonDip(heightM: number, earthRadiusM = EARTH_MEAN_RADIUS_M): HorizonDipResult {
  assertFinite(heightM, 'heightM');
  assertFinite(earthRadiusM, 'earthRadiusM');
  if (heightM < 0) throw new RangeError('heightM must be >= 0');
  if (earthRadiusM <= 0) throw new RangeError('earthRadiusM must be > 0');

  const ratio = Math.max(-1, Math.min(1, earthRadiusM / (earthRadiusM + heightM)));
  const geometricRad = Math.acos(ratio);
  const geometricDeg = geometricRad * RAD_TO_DEG;
  const refractedRad = geometricRad * REFRACTED_DIP_FACTOR;
  const refractedDeg = refractedRad * RAD_TO_DEG;
  return {
    heightM,
    earthRadiusM,
    geometricRad,
    geometricDeg,
    geometricArcmin: geometricDeg * 60,
    refractedRad,
    refractedDeg,
    refractedArcmin: refractedDeg * 60,
  };
}
