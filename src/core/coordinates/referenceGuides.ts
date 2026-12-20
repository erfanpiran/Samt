import type { Vec3 } from '../geometry/vector';
import { anglesToVector, applyMatrix, transpose, type FrameContext, type FrameId, type Matrix3 } from './frames';

/**
 * Reference curves and markers of the non-EQJ frames (P04). Each curve is DEFINED in its source frame (constant
 * latitude / constant longitude in that frame) and rotated to EQJ with the adapter-supplied matrix — never drawn by
 * guessing on screen. The curves themselves are constant in their own frame (`local`); only the rotation changes with
 * the observer and instant, so the renderer applies the rotation as an object transform (P05: no per-frame geometry
 * rebuild during playback). Display aids, not measurements.
 */

export interface FrameGuides {
  /** Fundamental great circle: latitude 0 (ecliptic, galactic equator, horizon). */
  readonly plane: readonly Vec3[];
  /** Parallels (latitude ±30°, ±60°) and meridians every 30° of longitude. */
  readonly grid: readonly (readonly Vec3[])[];
}

export type ReferenceMarkerId =
  | 'zenith'
  | 'nadir'
  | 'north'
  | 'east'
  | 'south'
  | 'west'
  | 'ncp-date'
  | 'scp-date'
  | 'ecliptic-label'
  | 'galactic-centre';

export interface ReferenceMarker {
  readonly id: ReferenceMarkerId;
  readonly group: 'horizon' | 'meridian' | 'ecliptic' | 'galactic';
  readonly eqj: Vec3;
}

export interface LocalCurves {
  readonly ecliptic: FrameGuides;
  readonly galactic: FrameGuides;
  readonly horizon: FrameGuides;
  /** Local meridian: the great circle through North, zenith, South and nadir (contains the true celestial pole of date). */
  readonly meridian: readonly Vec3[];
}

export interface ReferenceSet {
  /** Curves in their own frame's coordinates (horizon: East/North/Up); constant. EQJ = Mᵀ · local. */
  readonly local: LocalCurves;
  readonly markers: readonly ReferenceMarker[];
  /** Source matrices, so consumers can skip rebuilding unchanged groups (ecliptic/galactic are constant). */
  readonly matrices: { readonly ecliptic: Matrix3; readonly galactic: Matrix3; readonly horizon: Matrix3 };
}

const SEGMENTS = 256;

function toEqj(m: Matrix3, v: Vec3): Vec3 {
  return applyMatrix(transpose(m), v);
}

function parallel(frame: FrameId, latDeg: number): Vec3[] {
  const points: Vec3[] = [];
  for (let i = 0; i <= SEGMENTS; i += 1) points.push(anglesToVector(frame, (360 * i) / SEGMENTS, latDeg));
  return points;
}

/** Full great circle through the frame's poles containing longitude `lonDeg` and `lonDeg + 180°`. */
function meridianCircle(frame: FrameId, lonDeg: number): Vec3[] {
  const points: Vec3[] = [];
  const half = SEGMENTS / 2;
  for (let i = 0; i <= half; i += 1) points.push(anglesToVector(frame, lonDeg, -90 + (180 * i) / half));
  for (let i = 1; i <= half; i += 1) points.push(anglesToVector(frame, lonDeg + 180, 90 - (180 * i) / half));
  return points;
}

function frameGuides(frame: FrameId): FrameGuides {
  const grid: Vec3[][] = [];
  for (const lat of [-60, -30, 30, 60]) grid.push(parallel(frame, lat));
  for (let lon = 0; lon < 180; lon += 30) grid.push(meridianCircle(frame, lon));
  return { plane: parallel(frame, 0), grid };
}

let localCache: LocalCurves | null = null;

/** The constant source-frame curves (computed once). */
export function localCurves(): LocalCurves {
  if (!localCache) {
    localCache = { ecliptic: frameGuides('ecliptic'), galactic: frameGuides('galactic'), horizon: frameGuides('horizontal'), meridian: meridianCircle('horizontal', 0) };
  }
  return localCache;
}

/** EQJ copy of a local curve set (tests and non-rendering consumers). */
export function guidesInEqj(guides: FrameGuides, m: Matrix3): FrameGuides {
  return { plane: guides.plane.map((v) => toEqj(m, v)), grid: guides.grid.map((curve) => curve.map((v) => toEqj(m, v))) };
}

/**
 * @param latitudeDeg geodetic latitude of the observer: the true celestial pole of date is at azimuth 0°, altitude φ
 * (the provider's local North is the projection of the Earth's rotation axis of date onto the horizon).
 */
export function buildReferenceSet(context: FrameContext, latitudeDeg: number): ReferenceSet {
  const hor = context.eqjToHorizontal;
  const ecl = context.eqjToEcliptic;
  const gal = context.eqjToGalactic;
  const horizonPoint = (az: number, alt: number): Vec3 => toEqj(hor, anglesToVector('horizontal', az, alt));
  return {
    local: localCurves(),
    markers: [
      { id: 'zenith', group: 'horizon', eqj: horizonPoint(0, 90) },
      { id: 'nadir', group: 'horizon', eqj: horizonPoint(0, -90) },
      { id: 'north', group: 'horizon', eqj: horizonPoint(0, 0) },
      { id: 'east', group: 'horizon', eqj: horizonPoint(90, 0) },
      { id: 'south', group: 'horizon', eqj: horizonPoint(180, 0) },
      { id: 'west', group: 'horizon', eqj: horizonPoint(270, 0) },
      { id: 'ncp-date', group: 'meridian', eqj: horizonPoint(0, latitudeDeg) },
      { id: 'scp-date', group: 'meridian', eqj: horizonPoint(180, -latitudeDeg) },
      { id: 'ecliptic-label', group: 'ecliptic', eqj: toEqj(ecl, anglesToVector('ecliptic', 90, 0)) },
      { id: 'galactic-centre', group: 'galactic', eqj: toEqj(gal, anglesToVector('galactic', 0, 0)) },
    ],
    matrices: { ecliptic: ecl, galactic: gal, horizon: hor },
  };
}
