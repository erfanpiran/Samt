import type { Vec3 } from '../geometry/vector';
import type { Matrix3 } from './frames';

/**
 * Contract: scientific axes -> display (Three.js) axes.
 *
 * Scientific basis (canonical, see docs/SCIENCE_CONVENTIONS.md): EQJ, right-handed,
 *   x_eqj -> RA 0h, Dec 0     y_eqj -> RA 6h, Dec 0     z_eqj -> north celestial pole.
 *
 * Display basis (Three.js scene): right-handed, Y up.
 *   X_scene = x_eqj      Y_scene = z_eqj      Z_scene = -y_eqj
 *
 * This is a pure proper rotation (determinant +1); it never mirrors anything. The north
 * celestial pole is "up" on screen. With the default camera on +Z_scene (looking toward the
 * origin from outside the sphere), +X_scene (RA 0h) is to the right and RA increases
 * toward the right at the equator, which is what an observer outside a globe sees
 * (east to the right). Seen from OUTSIDE, the sky is mirrored relative to looking up
 * from the ground; the first-person view (P07) is the "inside" view.
 *
 * This is the ONLY place where scientific axes are mapped to display axes. Scientific
 * quantities must never be derived from scene geometry (meshes, camera): only the reverse.
 * No Three.js import: this module is pure and unit-tested.
 */

export type { Vec3 };

export function eqjToScene(v: Vec3): Vec3 {
  // `0 - x` instead of `-x` so that +0 maps to +0 (never -0)
  return [v[0], v[2], 0 - v[1]];
}

/** The same mapping as a matrix (scene = EQJ_TO_SCENE · eqj), for object transforms of curves defined in other frames. */
export const EQJ_TO_SCENE: Matrix3 = [
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
];

export function sceneToEqj(v: Vec3): Vec3 {
  return [v[0], 0 - v[2], v[1]];
}

export interface RaDec {
  /** Right ascension in degrees, [0, 360). Undefined at the poles. */
  readonly raDeg: number | undefined;
  /** Declination in degrees, [-90, 90]. */
  readonly decDeg: number;
}

const POLE_EPSILON = 1e-12;

/** EQJ unit vector -> (RA, Dec). RA is undefined (not fabricated) exactly at the poles. */
export function eqjVectorToRaDec(v: Vec3): RaDec {
  const [x, y, z] = v;
  const horizontal = Math.hypot(x, y);
  const decDeg = (Math.atan2(z, horizontal) * 180) / Math.PI;
  if (horizontal < POLE_EPSILON) return { raDeg: undefined, decDeg };
  let raDeg = (Math.atan2(y, x) * 180) / Math.PI;
  if (raDeg < 0) raDeg += 360;
  if (raDeg >= 360) raDeg -= 360;
  return { raDeg, decDeg };
}

/**
 * Contract (P07): observer's local ENU axes -> first-person scene axes.
 *
 * The first-person scene's world axes ARE the observer's horizontal basis from the adapter (FrameContext
 * .eqjToHorizontal): X_fp = East, Y_fp = North, Z_fp = Up. Identity, so no rotation and no mirroring is introduced;
 * the camera orientation comes entirely from core/view/skyCamera (right, up, −forward). Directions are placed with
 * ENU = eqjToHorizontal · EQJ; nothing scientific is read back from this scene.
 */
export const ENU_TO_FIRST_PERSON: Matrix3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
