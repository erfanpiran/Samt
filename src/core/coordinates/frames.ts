import { normalizeKnownNonZero, type Vec3, type UnitVec3 } from '../geometry/vector';

/**
 * Coordinate frames (P04). Pure: no provider, no rendering.
 *
 * Every direction lives canonically in EQJ (Astronomy Engine's mean equator and equinox of J2000.0, geocentric axes;
 * NOT called ICRS — see docs/SCIENCE_CONVENTIONS.md §2). The other frames are rotations of EQJ supplied as a
 * `FrameContext`; changing the displayed frame re-expresses a direction, it never moves it.
 *
 *  frame        basis (right-handed)                                   longitude / latitude
 *  equatorial   EQJ: x -> RA 0h, y -> RA 6h, z -> mean north pole J2000  RA [0, 360)° (= [0, 24) h) / Dec
 *  ecliptic     mean ecliptic and equinox of J2000.0 (x = equinox)       λ [0, 360)° / β
 *  galactic     IAU 1958 system on FK5 J2000 axes (x -> centre, z -> NGP) l [0, 360)° / b
 *  horizontal   local East, North, Up of the observer (true equator of    azimuth A [0, 360)° from North toward East /
 *               date, apparent sidereal time; geometric, no refraction)  altitude h
 *
 * Matrices are row-major and act on column vectors: v_target = M · v_source. Rotation matrices are orthonormal, so the
 * inverse is the transpose.
 */

export type FrameId = 'horizontal' | 'equatorial' | 'galactic' | 'ecliptic';
export const FRAME_IDS: readonly FrameId[] = ['horizontal', 'equatorial', 'galactic', 'ecliptic'];

export type Matrix3 = readonly [Vec3, Vec3, Vec3];

export const IDENTITY: Matrix3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

export function applyMatrix(m: Matrix3, v: Vec3): Vec3 {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

export function transpose(m: Matrix3): Matrix3 {
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

export function multiply(a: Matrix3, b: Matrix3): Matrix3 {
  const row = (i: 0 | 1 | 2): Vec3 => [
    a[i][0] * b[0][0] + a[i][1] * b[1][0] + a[i][2] * b[2][0],
    a[i][0] * b[0][1] + a[i][1] * b[1][1] + a[i][2] * b[2][1],
    a[i][0] * b[0][2] + a[i][1] * b[1][2] + a[i][2] * b[2][2],
  ];
  return [row(0), row(1), row(2)];
}

/** Largest |(M·Mᵀ − I)ᵢⱼ| and determinant: diagnostics for "is this a proper rotation?". */
export function orthonormalityError(m: Matrix3): { maxDeviation: number; determinant: number } {
  const p = multiply(m, transpose(m));
  let maxDeviation = 0;
  for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) maxDeviation = Math.max(maxDeviation, Math.abs(p[i]![j]! - (i === j ? 1 : 0)));
  const determinant =
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  return { maxDeviation, determinant };
}

/** Angle (radians) of the rotation A·Bᵀ: how far apart two orientation matrices are. */
export function rotationAngleBetween(a: Matrix3, b: Matrix3): number {
  const r = multiply(a, transpose(b));
  const cosine = (r[0][0] + r[1][1] + r[2][2] - 1) / 2;
  return Math.acos(Math.max(-1, Math.min(1, cosine)));
}

/** Passive rotation of the axes about x/y/z by `angle` radians (the SOFA/ERFA Rx, Ry, Rz convention). */
export function axisRotation(axis: 'x' | 'y' | 'z', angle: number): Matrix3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  switch (axis) {
    case 'x':
      return [
        [1, 0, 0],
        [0, c, s],
        [0, 0 - s, c],
      ];
    case 'y':
      return [
        [c, 0, 0 - s],
        [0, 1, 0],
        [s, 0, c],
      ];
    case 'z':
      return [
        [c, s, 0],
        [0 - s, c, 0],
        [0, 0, 1],
      ];
  }
}

const DEG = Math.PI / 180;

/**
 * Galactic coordinates — project decision (ADR-0001 A4): the IAU 1958 system (Blaauw et al. 1960) expressed on FK5
 * J2000 axes with the constants used by Astropy's FK5 → Galactic transformation:
 *   north galactic pole RA 192.8594812065348°, Dec 27.12825118085622°; galactic longitude of the north celestial pole
 *   122.9319185680026° (the Hipparcos/ESA 1997 rounded values are 192.85948°, 27.12825°, l_Ω = 32.93192°).
 * EQJ axes are taken as FK5 J2000 axes; the residual FK5 vs mean-dynamical-J2000 offset (a few hundredths of an
 * arcsecond) is documented, not modelled. Astronomy Engine's own Rotation_EQJ_GAL is NOT used: it is built from the
 * B1950 constants with the provider's precession and differs from this definition by about 8.8″ (measured in
 * tests/unit/coordinates/references.test.ts).
 */
export const GALACTIC_NGP_RA_DEG = 192.8594812065348;
export const GALACTIC_NGP_DEC_DEG = 27.12825118085622;
export const GALACTIC_L_OF_NCP_DEG = 122.9319185680026;

export const EQJ_TO_GALACTIC: Matrix3 = multiply(
  axisRotation('z', (180 - GALACTIC_L_OF_NCP_DEG) * DEG),
  multiply(axisRotation('y', (90 - GALACTIC_NGP_DEC_DEG) * DEG), axisRotation('z', GALACTIC_NGP_RA_DEG * DEG)),
);

/**
 * Rotations from EQJ to every non-EQJ frame for ONE observer and ONE instant. Produced by the astronomy adapter
 * (src/adapters); core code only consumes it. `eqjToHorizontal` maps to local East/North/Up (ENU) — the provider's
 * North/West/Up basis is converted in exactly one adapter function.
 */
export interface FrameContext {
  readonly eqjToHorizontal: Matrix3;
  readonly eqjToEcliptic: Matrix3;
  readonly eqjToGalactic: Matrix3;
}

function matrixFor(context: FrameContext, frame: FrameId): Matrix3 | null {
  switch (frame) {
    case 'equatorial':
      return null;
    case 'ecliptic':
      return context.eqjToEcliptic;
    case 'galactic':
      return context.eqjToGalactic;
    case 'horizontal':
      return context.eqjToHorizontal;
  }
}

/** EQJ unit vector → the same direction expressed in `frame` (renormalized against round-off). */
export function eqjToFrame(context: FrameContext, frame: FrameId, v: UnitVec3): UnitVec3 {
  const m = matrixFor(context, frame);
  return m ? normalizeKnownNonZero(applyMatrix(m, v)) : v;
}

/** Vector in `frame` → EQJ unit vector. */
export function frameToEqj(context: FrameContext, frame: FrameId, v: UnitVec3): UnitVec3 {
  const m = matrixFor(context, frame);
  return m ? normalizeKnownNonZero(applyMatrix(transpose(m), v)) : v;
}

/**
 * Longitude is undefined when the direction is within this distance of the frame's pole (zenith/nadir for horizontal).
 * 1e-12 of the unit radius ≈ 2e-7″: below any representable display precision, above double round-off of a rotation.
 */
export const POLE_EPSILON = 1e-12;

export interface FrameAngles {
  /** Degrees in [0, 360); undefined at the frame's poles (no unique value exists there). */
  readonly lonDeg: number | undefined;
  /** Degrees in [−90, +90] (signed). */
  readonly latDeg: number;
}

/** Wraps any finite angle in degrees to [0, 360). */
export function normalizeDegrees(value: number): number {
  let wrapped = value % 360;
  if (wrapped < 0) wrapped += 360;
  if (wrapped >= 360) wrapped -= 360; // (-1e-17) % 360 + 360 rounds to 360
  return wrapped === 0 ? 0 : wrapped; // never -0
}

/**
 * Vector in `frame` → (longitude, latitude) in that frame.
 * Horizontal (ENU): azimuth = atan2(E, N), measured from North toward East; altitude = asin(Up).
 * Others: longitude = atan2(y, x), latitude = atan2(z, √(x² + y²)).
 */
export function vectorToAngles(frame: FrameId, v: Vec3): FrameAngles {
  const [a, b, up] = frame === 'horizontal' ? [v[1], v[0], v[2]] : [v[0], v[1], v[2]];
  const horizontal = Math.hypot(a, b);
  const latDeg = Math.atan2(up, horizontal) / DEG;
  if (horizontal < POLE_EPSILON) return { lonDeg: undefined, latDeg };
  return { lonDeg: normalizeDegrees(Math.atan2(b, a) / DEG), latDeg };
}

/** (longitude, latitude) in degrees → unit vector in `frame`. Longitude is wrapped; latitude must be in [−90, 90]. */
export function anglesToVector(frame: FrameId, lonDeg: number, latDeg: number): UnitVec3 {
  const lon = normalizeDegrees(lonDeg) * DEG;
  const lat = latDeg * DEG;
  const c = Math.cos(lat);
  const first = c * Math.cos(lon);
  const second = c * Math.sin(lon);
  const v: Vec3 = frame === 'horizontal' ? [second, first, Math.sin(lat)] : [first, second, Math.sin(lat)];
  return normalizeKnownNonZero(v);
}

/** Direction (EQJ) → angles in every frame: what the inspector shows. */
export function allFrameAngles(context: FrameContext, eqj: UnitVec3): Readonly<Record<FrameId, FrameAngles>> {
  const result = {} as Record<FrameId, FrameAngles>;
  for (const frame of FRAME_IDS) result[frame] = vectorToAngles(frame, eqjToFrame(context, frame, eqj));
  return result;
}
