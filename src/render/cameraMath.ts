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
export const MAX_PITCH_DEG = 88;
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

/**
 * Drag -> new angles. 1 px of pointer travel moves the surface point under the cursor by about
 * 1 px (grab-like), so rotation slows down automatically when zoomed in.
 */
export function applyDrag(
  angles: ViewAngles,
  dxPixels: number,
  dyPixels: number,
  width: number,
  height: number,
  zoom: number,
): ViewAngles {
  const radiansPerPixel = 1 / sphereRadiusPixels(width, height, zoom);
  const degreesPerPixel = (radiansPerPixel * 180) / Math.PI;
  return {
    yawDeg: wrapDegrees(angles.yawDeg - dxPixels * degreesPerPixel),
    pitchDeg: clampPitchDeg(angles.pitchDeg + dyPixels * degreesPerPixel),
  };
}

export function applyWheel(zoom: number, deltaY: number): number {
  return clampZoom(zoom * Math.exp(-deltaY * 0.0015));
}

export function cappedPixelRatio(devicePixelRatio: number): number {
  const ratio = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(ratio, MAX_PIXEL_RATIO);
}
