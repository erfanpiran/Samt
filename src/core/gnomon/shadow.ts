import { unitVector, type Vec3 } from '../geometry/vector';

/** Ideal vertical rod / horizontal tangent plane, Sun-centre parallel rays. All lengths are metres. */
export type Shadow =
  | { readonly kind: 'finite'; readonly tipM: Vec3; readonly lengthM: number; readonly bearingDeg: number | null }
  | { readonly kind: 'night' }
  | { readonly kind: 'horizon' }
  | { readonly kind: 'overflow' };

export const LENGTH_UNITS = { m: 1, cm: 0.01, ft: 0.3048 } as const;
export type LengthUnit = keyof typeof LENGTH_UNITS;

export function toMetres(value: number, unit: LengthUnit): number {
  return value * LENGTH_UNITS[unit];
}

export function fromMetres(valueM: number, unit: LengthUnit): number {
  return valueM / LENGTH_UNITS[unit];
}

export function shadowOf(heightM: number, sunEnu: Vec3): Shadow {
  if (!Number.isFinite(heightM) || heightM <= 0) throw new RangeError('positive finite rod height required');
  const normalized = unitVector(sunEnu);
  if (!normalized.ok) throw new RangeError('finite nonzero sunlight required');
  const [east, north, up] = normalized.value;
  if (up < 0) return { kind: 'night' };
  if (up === 0) return { kind: 'horizon' };
  const tipM: Vec3 = [(-heightM * east) / up, (-heightM * north) / up, 0];
  const lengthM = Math.hypot(tipM[0], tipM[1]);
  if (!Number.isFinite(lengthM)) return { kind: 'overflow' };
  // Longitude/bearing is ill-defined at the zenith, using the existing coordinate pole threshold.
  const bearingDeg = Math.hypot(east, north) < 1e-12 ? null : ((Math.atan2(tipM[0], tipM[1]) * 180 / Math.PI) % 360 + 360) % 360;
  return { kind: 'finite', tipM, lengthM, bearingDeg };
}

/** Bound a top-down drawing to a radius; NEVER return this as the scientific shadow length. */
export function groundPoint(tipM: Vec3, radiusM: number): { eastM: number; northM: number; clipped: boolean } {
  if (!Number.isFinite(radiusM) || radiusM <= 0) throw new RangeError('positive ground radius required');
  const lengthM = Math.hypot(tipM[0], tipM[1]);
  const ratio = lengthM > radiusM ? radiusM / lengthM : 1;
  return { eastM: tipM[0] * ratio, northM: tipM[1] * ratio, clipped: ratio < 1 };
}

/** Deterministic injected sunlight, separate from the ephemeris. Each cardinal case has altitude 45 degrees. */
export const ANALYTIC_SUNLIGHT = {
  north: [0, Math.SQRT1_2, Math.SQRT1_2],
  east: [Math.SQRT1_2, 0, Math.SQRT1_2],
  south: [0, -Math.SQRT1_2, Math.SQRT1_2],
  west: [-Math.SQRT1_2, 0, Math.SQRT1_2],
  zenith: [0, 0, 1],
  horizon: [1, 0, 0],
  low: [Math.cos(0.1 * Math.PI / 180), 0, Math.sin(0.1 * Math.PI / 180)],
  night: [0, Math.SQRT1_2, -Math.SQRT1_2],
} as const satisfies Record<string, Vec3>;
export type SunlightDemo = keyof typeof ANALYTIC_SUNLIGHT;
