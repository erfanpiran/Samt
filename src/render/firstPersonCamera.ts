import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import { ENU_TO_FIRST_PERSON } from '../core/coordinates/displayAxes';
import type { Matrix3 } from '../core/coordinates/frames';
import { multiply } from '../core/coordinates/frames';
import type { SkyCamera } from '../core/view/skyCamera';

/** Render clipping only (the camera sits at the observer, every direction is drawn at radius ~1). Never a visibility test. */
export const FIRST_PERSON_NEAR = 0.01;
export const FIRST_PERSON_FAR = 100;

export function toMatrix4(m: Matrix3): Matrix4 {
  return new Matrix4().set(m[0][0], m[0][1], m[0][2], 0, m[1][0], m[1][1], m[1][2], 0, m[2][0], m[2][1], m[2][2], 0, 0, 0, 0, 1);
}

/** EQJ → first-person scene (ENU_TO_FIRST_PERSON · eqjToHorizontal). */
export function eqjToFirstPerson(eqjToHorizontal: Matrix3): Matrix3 {
  return multiply(ENU_TO_FIRST_PERSON, eqjToHorizontal);
}

/**
 * Applies the core sky camera to a Three.js perspective camera at the origin: vertical FOV and aspect from the core
 * field of view, orientation from the core basis (camera local x = right, y = up, −z = forward). The resulting
 * projection is the core's gnomonic projection (unit-tested against core/view/skyCamera.projectToViewport).
 */
export function configurePerspective(camera: PerspectiveCamera, sky: SkyCamera): void {
  const map = (v: readonly [number, number, number]): Vector3 => {
    const m = ENU_TO_FIRST_PERSON;
    return new Vector3(m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]);
  };
  const { right, up, forward } = sky.basis;
  const back = map(forward).negate();
  camera.position.set(0, 0, 0);
  camera.up.copy(map(up));
  camera.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(map(right), map(up), back));
  camera.fov = sky.fov.verticalDeg;
  camera.aspect = sky.fov.aspect;
  camera.near = FIRST_PERSON_NEAR;
  camera.far = FIRST_PERSON_FAR;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}
