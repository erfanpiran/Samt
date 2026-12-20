import { sampleCircle, smallCircle, type Circle } from '../geometry/circles';
import type { Vec3 } from '../geometry/vector';
import { eqjToScene } from './displayAxes';

/**
 * Sample points of reference curves defined in EQJ (the scientific frame), sampled by the geometry core and converted
 * once to display axes with the single EQJ → scene mapping. These are display aids; they are not measurements.
 */

function sampleToScene(circle: Circle, segments: number, startHint?: Vec3): Vec3[] {
  const samples = sampleCircle(circle, segments, startHint);
  if (!samples.ok) throw new Error(`guide sampling failed: ${samples.error.code}`);
  return samples.value.map(eqjToScene);
}

const NORTH_POLE: Vec3 = [0, 0, 1];

/** Celestial equator: Dec = 0 (great circle with normal = north celestial pole). */
export function equatorGuide(segments = 256): Vec3[] {
  const circle = smallCircle(NORTH_POLE, Math.PI / 2);
  if (!circle.ok) throw new Error('equator guide failed');
  return sampleToScene(circle.value, segments, [1, 0, 0]);
}

/** Circle of constant declination: small circle about the pole with angular radius 90° − dec. */
export function parallelGuide(decDeg: number, segments = 256): Vec3[] {
  const circle = smallCircle(NORTH_POLE, ((90 - decDeg) * Math.PI) / 180);
  if (!circle.ok) throw new Error(`invalid declination for a guide: ${decDeg}`);
  return sampleToScene(circle.value, segments, [1, 0, 0]);
}

/** Great circle through both celestial poles containing RA = raDeg and RA = raDeg + 180°. */
export function hourCircleGuide(raDeg: number, segments = 256): Vec3[] {
  const ra = (raDeg * Math.PI) / 180;
  const circle = smallCircle([-Math.sin(ra), Math.cos(ra), 0], Math.PI / 2);
  if (!circle.ok) throw new Error(`invalid RA for a guide: ${raDeg}`);
  return sampleToScene(circle.value, segments, [Math.cos(ra), Math.sin(ra), 0]);
}

/** Axis segment of the EQJ frame, from -extent to +extent along one axis. */
export function axisGuide(axis: 'x' | 'y' | 'z', extent: number): Vec3[] {
  const dir: Vec3 = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
  return [eqjToScene([0 - dir[0] * extent, 0 - dir[1] * extent, 0 - dir[2] * extent]), eqjToScene([dir[0] * extent, dir[1] * extent, dir[2] * extent])];
}
