/**
 * Pure camera math for the orthographic external sphere view (no Three.js, unit-tested).
 *
 * Camera model: the camera sits on a sphere around the origin at angles (yaw, pitch) looking at the
 * origin, up = +Y of the scene. yaw = 0 puts the camera on +Z_scene; positive pitch moves it north.
 */

export const SPHERE_RADIUS = 1;
/** Half-extent of the view (in sphere radii) that zoom = 1 fits into the smaller viewport dimension. */
export const FIT_HALF_EXTENT = 1.18;
export const MIN_ZOOM = 0.6;
export const MAX_ZOOM = 6;
export const MAX_PITCH_DEG = 89.5;
export const ANGLE_SNAP_STEP_DEG = 15;
export const FINE_ORBIT_SCALE = 0.2;
export const DEFAULT_YAW_DEG = 28;
export const DEFAULT_PITCH_DEG = 20;
export const MAX_PIXEL_RATIO = 2;

export interface ViewAngles {
  readonly yawDeg: number;
  readonly pitchDeg: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampZoom(zoom: number): number {
  return Number.isFinite(zoom) ? clamp(zoom, MIN_ZOOM, MAX_ZOOM) : 1;
}

export function clampPitchDeg(pitchDeg: number): number {
  return clamp(pitchDeg, -MAX_PITCH_DEG, MAX_PITCH_DEG);
}

/** Normalizes an angle to (-180, 180]. */
export function wrapDegrees(deg: number): number {
  let wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (wrapped === -180) wrapped = 180;
  return wrapped;
}

/** Unit vector from the origin toward the camera, in scene axes. */
export function cameraDirection(yawDeg: number, pitchDeg: number): [number, number, number] {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (clampPitchDeg(pitchDeg) * Math.PI) / 180;
  return [Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
}

/**
 * Half extents of the orthographic frustum (zoom = 1). The smaller viewport dimension always shows
 * +-FIT_HALF_EXTENT sphere radii, so a 1:1 pixel aspect keeps the sphere a circle in any window shape.
 */
export function frustumHalfExtents(width: number, height: number): { halfWidth: number; halfHeight: number } {
  const safeWidth = Math.max(1, width);
  const safeHeight = Math.max(1, height);
  const aspect = safeWidth / safeHeight;
  if (aspect >= 1) return { halfWidth: FIT_HALF_EXTENT * aspect, halfHeight: FIT_HALF_EXTENT };
  return { halfWidth: FIT_HALF_EXTENT, halfHeight: FIT_HALF_EXTENT / aspect };
}

/** Screen pixels per scene unit at a given viewport size and zoom. */
export function pixelsPerUnit(width: number, height: number, zoom: number): number {
  return (Math.max(1, Math.min(width, height)) / (2 * FIT_HALF_EXTENT)) * clampZoom(zoom);
}

/** Radius of the sphere's silhouette on screen, in pixels. */
export function sphereRadiusPixels(width: number, height: number, zoom: number): number {
  return SPHERE_RADIUS * pixelsPerUnit(width, height, zoom);
}

/** Snaps an angle in degrees to the nearest multiple of `stepDeg`. */
export function snapAngleDeg(deg: number, stepDeg = ANGLE_SNAP_STEP_DEG): number {
  if (!Number.isFinite(deg) || !(stepDeg > 0)) return deg;
  const snapped = Math.round(deg / stepDeg) * stepDeg;
  return Object.is(snapped, -0) ? 0 : snapped;
}

export interface Quaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

function normalizeQuat(q: Quaternion): Quaternion {
  const len = Math.hypot(q.x, q.y, q.z, q.w) || 1;
  return { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
}

function mulQuat(a: Quaternion, b: Quaternion): Quaternion {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

function axisAngleQuat(ax: number, ay: number, az: number, rad: number): Quaternion {
  const half = rad * 0.5;
  const s = Math.sin(half);
  return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(half) };
}

export function rotateVecByQuat(v: readonly [number, number, number], q: Quaternion): [number, number, number] {
  const [vx, vy, vz] = v;
  const tx = 2 * (q.y * vz - q.z * vy);
  const ty = 2 * (q.z * vx - q.x * vz);
  const tz = 2 * (q.x * vy - q.y * vx);
  return [
    vx + q.w * tx + (q.y * tz - q.z * ty),
    vy + q.w * ty + (q.z * tx - q.x * tz),
    vz + q.w * tz + (q.x * ty - q.y * tx),
  ];
}

/**
 * Converts Euler orbit angles (yaw around +Y, pitch upward toward +Y) into a unit camera orientation quaternion
 * where local +Z points from the origin toward the camera and local +Y is camera up.
 */
export function anglesToQuaternion(yawDeg: number, pitchDeg: number): Quaternion {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (pitchDeg * Math.PI) / 180;
  const qYaw = axisAngleQuat(0, 1, 0, yaw);
  const qPitch = axisAngleQuat(1, 0, 0, -pitch);
  return normalizeQuat(mulQuat(qYaw, qPitch));
}

/** Extracts standard yaw/pitch/direction from a camera orientation quaternion (readout & mode handoff). */
export function quaternionToCameraState(q: Quaternion): {
  readonly direction: [number, number, number];
  readonly up: [number, number, number];
  readonly yawDeg: number;
  readonly pitchDeg: number;
} {
  const direction = rotateVecByQuat([0, 0, 1], q);
  const up = rotateVecByQuat([0, 1, 0], q);
  const pitchDeg = (Math.asin(clamp(direction[1], -1, 1)) * 180) / Math.PI;
  const horiz = Math.hypot(direction[0], direction[2]);
  const yawDeg = horiz > 1e-6 ? wrapDegrees((Math.atan2(direction[0], direction[2]) * 180) / Math.PI) : 0;
  return { direction, up, yawDeg, pitchDeg };
}

/**
 * Gimbal-lock-free trackball / over-the-pole rotation: increments orientation around the camera's OWN local
 * up (+Y) and right (+X) axes so dragging continuously over the North/South poles never snaps or flips.
 */
export function rotateQuaternionTrackball(
  q: Quaternion,
  dxPixels: number,
  dyPixels: number,
  width: number,
  height: number,
  zoom: number,
  fine = false,
): Quaternion {
  const scale = fine ? FINE_ORBIT_SCALE : 1;
  const radPerPx = (1 / sphereRadiusPixels(width, height, zoom)) * scale;
  const qRight = axisAngleQuat(1, 0, 0, -dyPixels * radPerPx);
  const qUp = axisAngleQuat(0, 1, 0, -dxPixels * radPerPx);
  return normalizeQuat(mulQuat(q, mulQuat(qUp, qRight)));
}

/**
 * Drag -> new angles with optional modifier scaling (`fine`: 0.2x sensitivity, `snap`: 15° increments).
 */
export function applyDrag(
  angles: ViewAngles,
  dxPixels: number,
  dyPixels: number,
  width: number,
  height: number,
  zoom: number,
  options?: { readonly fine?: boolean; readonly snap?: boolean; readonly snapStepDeg?: number },
): ViewAngles {
  const scale = options?.fine ? FINE_ORBIT_SCALE : 1;
  const degreesPerPixel = ((1 / sphereRadiusPixels(width, height, zoom)) * 180) / Math.PI * scale;
  let yawDeg = wrapDegrees(angles.yawDeg - dxPixels * degreesPerPixel);
  let pitchDeg = clampPitchDeg(angles.pitchDeg + dyPixels * degreesPerPixel);
  if (options?.snap) {
    const step = options.snapStepDeg ?? ANGLE_SNAP_STEP_DEG;
    yawDeg = wrapDegrees(snapAngleDeg(yawDeg, step));
    pitchDeg = clampPitchDeg(snapAngleDeg(pitchDeg, step));
  }
  return { yawDeg, pitchDeg };
}

export function applyWheel(zoom: number, deltaY: number): number {
  return clampZoom(zoom * Math.exp(-deltaY * 0.0015));
}

export function cappedPixelRatio(devicePixelRatio: number): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(ratio, MAX_PIXEL_RATIO);
}
