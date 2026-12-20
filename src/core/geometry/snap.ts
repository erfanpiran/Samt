/**
 * Pure magnetic snapping against celestial reference points, user points, and active great circles (Stage P27/P28).
 * Points snap within 6° (highest priority); great circles snap within 3.5°.
 * All angles in degrees at the API boundary, radians internally. Zero DOM/Three.js imports.
 */

import type { Vec3 } from './vector';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export const DEFAULT_POINT_SNAP_DEG = 6;
export const DEFAULT_CIRCLE_SNAP_DEG = 3.5;
export const DEFAULT_SNAP_THRESHOLD_DEG = DEFAULT_POINT_SNAP_DEG;

export interface SnapTargetPoint {
  readonly id: string;
  readonly label: string;
  readonly eqj: Vec3;
  readonly kind: 'reference' | 'body' | 'satellite' | 'construction';
}

export interface SnapTargetCircle {
  readonly id: string;
  readonly label: string;
  readonly normalEqj: Vec3;
}

export interface SnapResult {
  readonly snappedEqj: Vec3;
  readonly targetKind: 'point' | 'circle';
  readonly id: string;
  readonly label: string;
  readonly angleDeg: number;
}

function norm(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len < 1e-12) return [1, 0, 0];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Finds the closest target point (within `pointThresholdDeg`, default 6°) or active great circle
 * (within `circleThresholdDeg`, default 3.5°). Points always take priority over great circles.
 */
export function findMagneticSnap(
  eqj: Vec3,
  points: readonly SnapTargetPoint[],
  circles: readonly SnapTargetCircle[],
  pointThresholdDeg = DEFAULT_POINT_SNAP_DEG,
  circleThresholdDeg = DEFAULT_CIRCLE_SNAP_DEG,
): SnapResult | null {
  const pointThreshold = Math.max(0.1, pointThresholdDeg) * DEG_TO_RAD;
  const circleThreshold = Math.max(0.1, circleThresholdDeg) * DEG_TO_RAD;
  const u = norm(eqj);

  let bestPoint: SnapResult | null = null;
  let bestPointAngle = pointThreshold;
  for (const pt of points) {
    const p = norm(pt.eqj);
    const d = Math.max(-1, Math.min(1, dot(u, p)));
    const angle = Math.acos(d);
    if (angle <= bestPointAngle) {
      bestPointAngle = angle;
      bestPoint = {
        snappedEqj: p,
        targetKind: 'point',
        id: pt.id,
        label: pt.label,
        angleDeg: angle * RAD_TO_DEG,
      };
    }
  }
  if (bestPoint) return bestPoint;

  let bestCircle: SnapResult | null = null;
  let bestCircleAngle = circleThreshold;
  for (const circle of circles) {
    const n = norm(circle.normalEqj);
    const d = Math.max(-1, Math.min(1, dot(u, n)));
    const angle = Math.abs(Math.asin(d));
    if (angle <= bestCircleAngle) {
      const proj: Vec3 = [u[0] - d * n[0], u[1] - d * n[1], u[2] - d * n[2]];
      const projLen = Math.hypot(proj[0], proj[1], proj[2]);
      if (projLen < 1e-8) continue;
      bestCircleAngle = angle;
      bestCircle = {
        snappedEqj: [proj[0] / projLen, proj[1] / projLen, proj[2] / projLen],
        targetKind: 'circle',
        id: circle.id,
        label: circle.label,
        angleDeg: angle * RAD_TO_DEG,
      };
    }
  }
  return bestCircle;
}
