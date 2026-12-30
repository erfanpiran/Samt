import type { Vec3 } from '../core/geometry/vector';
import { cameraDirection, pixelsPerUnit } from './cameraMath';

/**
 * Pure screen ⇄ sphere math for the orthographic external view (no Three.js; unit-tested against Three's camera).
 * Scene coordinates (display axes) only. Picking produces USER INPUT (a clicked direction), converted to EQJ by the
 * single sceneToEqj mapping — it is never used to measure anything.
 */

export interface ViewBasis {
  /** Screen-right, screen-up and toward-camera unit vectors in scene coordinates (same as Three's lookAt with up = +Y). */
  readonly right: Vec3;
  readonly up: Vec3;
  readonly forward: Vec3;
  readonly pixelsPerUnit: number;
  readonly centerX: number;
  readonly centerY: number;
}

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normalize = (a: Vec3): Vec3 => {
  const n = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / n, a[1] / n, a[2] / n];
};

export function viewBasis(yawDeg: number, pitchDeg: number, zoom: number, width: number, height: number): ViewBasis {
  const forward = cameraDirection(yawDeg, pitchDeg);
  const right = normalize(cross([0, 1, 0], forward));
  const up = cross(forward, right);
  return { right, up, forward, pixelsPerUnit: pixelsPerUnit(width, height, zoom), centerX: width / 2, centerY: height / 2 };
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
  /** > 0: on the hemisphere facing the camera (front); < 0: far side. */
  readonly depth: number;
}

export function projectToScreen(basis: ViewBasis, p: Vec3): ScreenPoint {
  return {
    x: basis.centerX + dot(p, basis.right) * basis.pixelsPerUnit,
    y: basis.centerY - dot(p, basis.up) * basis.pixelsPerUnit,
    depth: dot(p, basis.forward),
  };
}

export type SphereSide = 'front' | 'back';

/** Ray–sphere intersection for a screen point (viewport pixels). Null outside the sphere's silhouette. */
export function screenToSphere(basis: ViewBasis, x: number, y: number, side: SphereSide = 'front'): Vec3 | null {
  const sx = (x - basis.centerX) / basis.pixelsPerUnit;
  const sy = (basis.centerY - y) / basis.pixelsPerUnit;
  const r2 = sx * sx + sy * sy;
  if (!(r2 <= 1)) return null;
  const h = Math.sqrt(1 - r2) * (side === 'front' ? 1 : -1);
  return [
    basis.right[0] * sx + basis.up[0] * sy + basis.forward[0] * h,
    basis.right[1] * sx + basis.up[1] * sy + basis.forward[1] * h,
    basis.right[2] * sx + basis.up[2] * sy + basis.forward[2] * h,
  ];
}

/** Nearest point of the limb (silhouette circle) for a screen point — used to keep a dragged point on the sphere. */
export function limbPoint(basis: ViewBasis, x: number, y: number): Vec3 {
  const sx = x - basis.centerX;
  const sy = basis.centerY - y;
  if (sx === 0 && sy === 0) return basis.right;
  return normalize([basis.right[0] * sx + basis.up[0] * sy, basis.right[1] * sx + basis.up[1] * sy, basis.right[2] * sx + basis.up[2] * sy]);
}

export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export interface PickablePoint {
  readonly id: string;
  /** Scene coordinates on the unit sphere. */
  readonly position: Vec3;
}

export interface PickablePolyline {
  readonly id: string;
  readonly points: readonly Vec3[];
}

export type HitResult = { readonly kind: 'point'; readonly id: string; readonly side: SphereSide } | { readonly kind: 'object'; readonly id: string } | null;

export const POINT_HIT_RADIUS_PX = 10;
export const LINE_HIT_RADIUS_PX = 6;

export interface InspectablePoint extends PickablePoint {
  readonly kind: 'body' | 'reference' | 'construction';
  readonly radiusPx?: number;
}

export interface InspectablePolyline extends PickablePolyline {
  readonly kind: 'construction' | 'polar-triangle';
}

export type InspectHitResult =
  | { readonly kind: 'body' | 'reference' | 'construction'; readonly id: string; readonly position: Vec3; readonly side: SphereSide }
  | { readonly kind: 'polar-triangle'; readonly id: 'polar-triangle' }
  | null;

/**
 * Screen-space hit test for click-to-inspect selection.
 * Priority: construction points > Sun/Moon bodies > fundamental reference points > construction lines > polar triangle.
 */
export function hitTestInspectables(
  basis: ViewBasis,
  x: number,
  y: number,
  points: readonly InspectablePoint[],
  polylines: readonly InspectablePolyline[],
  farSide: boolean,
): InspectHitResult {
  const rank = (kind: InspectablePoint['kind']): number => (kind === 'construction' ? 0 : kind === 'body' ? 1 : 2);
  let bestPoint: { point: InspectablePoint; score: number; side: SphereSide; rank: number } | null = null;
  for (const point of points) {
    const s = projectToScreen(basis, point.position);
    const side: SphereSide = s.depth >= 0 ? 'front' : 'back';
    if (side === 'back' && !farSide) continue;
    const distance = Math.hypot(s.x - x, s.y - y);
    const maxR = point.radiusPx ?? POINT_HIT_RADIUS_PX;
    if (distance > maxR) continue;
    const score = distance + (side === 'back' ? 0.5 : 0);
    const r = rank(point.kind);
    if (!bestPoint || r < bestPoint.rank || (r === bestPoint.rank && score < bestPoint.score)) {
      bestPoint = { point, score, side, rank: r };
    }
  }
  if (bestPoint) {
    return { kind: bestPoint.point.kind, id: bestPoint.point.id, position: bestPoint.point.position, side: bestPoint.side };
  }
  let bestLine: { polyline: InspectablePolyline; distance: number } | null = null;
  for (const polyline of polylines) {
    for (let i = 1; i < polyline.points.length; i += 1) {
      const a = projectToScreen(basis, polyline.points[i - 1]!);
      const b = projectToScreen(basis, polyline.points[i]!);
      const front = a.depth >= 0 && b.depth >= 0;
      if (!front && !farSide) continue;
      const distance = distanceToSegment(x, y, a.x, a.y, b.x, b.y) + (front ? 0 : 0.5);
      if (distance <= LINE_HIT_RADIUS_PX + 1 && (!bestLine || distance < bestLine.distance)) {
        bestLine = { polyline, distance };
      }
    }
  }
  if (!bestLine) return null;
  if (bestLine.polyline.kind === 'polar-triangle') return { kind: 'polar-triangle', id: 'polar-triangle' };
  return { kind: 'construction', id: bestLine.polyline.id, position: bestLine.polyline.points[0] ?? [0, 0, 1], side: 'front' };
}

/**
 * Screen-space hit test with constant pixel tolerances (independent of zoom). Points win over shapes; the visible
 * (front) hemisphere is the default target, and far-side objects are only considered when `farSide` is explicitly on.
 */
export function hitTest(
  basis: ViewBasis,
  x: number,
  y: number,
  points: readonly PickablePoint[],
  polylines: readonly PickablePolyline[],
  farSide: boolean,
): HitResult {
  let best: { id: string; distance: number; side: SphereSide } | null = null;
  for (const point of points) {
    const s = projectToScreen(basis, point.position);
    const side: SphereSide = s.depth >= 0 ? 'front' : 'back';
    if (side === 'back' && !farSide) continue;
    const distance = Math.hypot(s.x - x, s.y - y);
    if (distance > POINT_HIT_RADIUS_PX) continue;
    // prefer front points over back points at equal distance
    const score = distance + (side === 'back' ? 0.5 : 0);
    if (!best || score < best.distance) best = { id: point.id, distance: score, side };
  }
  if (best) return { kind: 'point', id: best.id, side: best.side };

  let line: { id: string; distance: number } | null = null;
  for (const polyline of polylines) {
    for (let i = 1; i < polyline.points.length; i += 1) {
      const a = projectToScreen(basis, polyline.points[i - 1]!);
      const b = projectToScreen(basis, polyline.points[i]!);
      const front = a.depth >= 0 && b.depth >= 0;
      if (!front && !farSide) continue;
      const distance = distanceToSegment(x, y, a.x, a.y, b.x, b.y) + (front ? 0 : 0.5);
      if (distance <= LINE_HIT_RADIUS_PX && (!line || distance < line.distance)) line = { id: polyline.id, distance };
    }
  }
  return line ? { kind: 'object', id: line.id } : null;
}
