import type { Vec3 } from '../geometry/vector';

/**
 * Local sky camera of the first-person observer view (P07). Pure: no provider, no rendering, no state.
 *
 * Frame: the observer's existing horizontal basis from the adapter, ENU = (East, North, Up), the same basis as
 * `FrameContext.eqjToHorizontal` (P04). Azimuth A runs from North toward East, altitude h from the geometric horizon
 * (no refraction). A pointing (A, h) is the forward unit vector
 *
 *   f(A, h) = (cos h · sin A, cos h · cos A, sin h).
 *
 * Camera basis (right-handed, no mirroring; the observer looks at the sky from INSIDE the sphere):
 *   right r = ∂f/∂A / cos h = (cos A, −sin A, 0)
 *   up    u = ∂f/∂h         = (−sin h · sin A, −sin h · cos A, cos h)
 *   r × u = −f, so (r, u, −f) is a proper rotation (determinant +1): exactly the OpenGL/Three.js camera convention,
 *   where the camera looks along its local −z. Facing North (A = 0, h = 0): right = East, up = zenith — East on the
 *   observer's right hand, as seen from inside the sphere.
 * Both vectors are analytic in (A, h), so the basis stays defined at the exact zenith and nadir: there the azimuth
 * parameter is no longer a property of the direction but the camera's HEADING (which horizon direction is at the top
 * of the image when looking straight up/down). When a pointing is derived from a vector at the zenith/nadir, where
 * azimuth is undefined, the caller's current heading is kept (default North) — deterministic, never NaN.
 *
 * Projection: rectilinear perspective (gnomonic) from the centre of the sphere — the projection of a pinhole camera
 * at the observer. A direction v with camera coordinates (x, y, z) = (v·r, v·u, v·f) maps to the image plane at
 * (x/z, y/z). Great circles map to straight lines; the visible region of a rectangular image is a frustum with four
 * planar sides through the observer, whose traces on the sky are four great-circle arcs (NOT a circular cap).
 *   tan(hFOV/2) = aspect · tan(vFOV/2),   aspect = width / height of the viewport.
 *
 * A circular cone of full angle θ about f is a separate, optional selection: v is inside iff angle(v, f) ≤ θ/2. Its sky
 * trace is a small circle of angular radius θ/2.
 *
 * Field-of-view inclusion and horizon visibility are independent tests: a direction can be inside the field of view
 * and below the horizon. Render near/far clipping planes are never used as a visibility test.
 */

export const DEG = Math.PI / 180;

/** Bounds of the governing (user-set) rectangular FOV, degrees. The derived axis follows the aspect ratio. */
export const FOV_LIMITS_DEG = { min: 1, max: 120 } as const;
/** Bounds of the optional circular cone (full angle), degrees. 180° = a hemisphere. */
export const CONE_LIMITS_DEG = { min: 1, max: 180 } as const;
export const ALTITUDE_LIMITS_DEG = { min: -90, max: 90 } as const;
/** Below this |horizontal component| the azimuth of a direction is treated as undefined (zenith/nadir). */
export const ZENITH_EPSILON = 1e-12;

export type FovAxis = 'horizontal' | 'vertical';

export interface SkyPointing {
  /** Heading, degrees in [0, 360), North → East. At the exact zenith/nadir it only orients the image. */
  readonly azimuthDeg: number;
  /** Degrees in [−90, 90]. */
  readonly altitudeDeg: number;
}

export interface FovSetting {
  /** Which image axis the user's value controls; the other is derived from the aspect ratio. */
  readonly axis: FovAxis;
  /** Full angle of the governing axis, degrees (clamped to FOV_LIMITS_DEG). */
  readonly degrees: number;
}

export interface FieldOfView {
  readonly horizontalDeg: number;
  readonly verticalDeg: number;
  /** Corner-to-corner full angle of the rectangle (≥ both; NOT the cone). */
  readonly diagonalDeg: number;
  readonly aspect: number;
  readonly tanHalfH: number;
  readonly tanHalfV: number;
}

export interface CameraBasis {
  readonly forward: Vec3;
  readonly right: Vec3;
  readonly up: Vec3;
}

export interface SkyCamera {
  readonly pointing: SkyPointing;
  readonly basis: CameraBasis;
  readonly fov: FieldOfView;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Azimuth to [0, 360) (never −0, never 360). */
export function normalizeAzimuth(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let a = deg % 360;
  if (a < 0) a += 360;
  if (a >= 360 || Object.is(a, -0)) a = 0;
  return a;
}

export function normalizePointing(p: SkyPointing): SkyPointing {
  const altitudeDeg = Number.isFinite(p.altitudeDeg) ? clampNumber(p.altitudeDeg, ALTITUDE_LIMITS_DEG.min, ALTITUDE_LIMITS_DEG.max) : 0;
  return { azimuthDeg: normalizeAzimuth(p.azimuthDeg), altitudeDeg };
}

export function clampFovDeg(deg: number): number {
  return Number.isFinite(deg) ? clampNumber(deg, FOV_LIMITS_DEG.min, FOV_LIMITS_DEG.max) : 60;
}

export function clampConeDeg(deg: number): number {
  return Number.isFinite(deg) ? clampNumber(deg, CONE_LIMITS_DEG.min, CONE_LIMITS_DEG.max) : 60;
}

/** ENU unit vector of a pointing. */
export function pointingToEnu(p: SkyPointing): Vec3 {
  const a = p.azimuthDeg * DEG;
  const h = p.altitudeDeg * DEG;
  return [Math.cos(h) * Math.sin(a), Math.cos(h) * Math.cos(a), Math.sin(h)];
}

/**
 * Pointing toward an ENU direction. At the zenith/nadir (azimuth undefined) the given heading is kept, so looking at
 * a body that is exactly overhead does not spin the image.
 */
export function pointingFromEnu(v: Vec3, headingDeg = 0): SkyPointing {
  const length = Math.hypot(v[0], v[1], v[2]);
  if (!(length > 0) || !Number.isFinite(length)) return normalizePointing({ azimuthDeg: headingDeg, altitudeDeg: 0 });
  const horizontal = Math.hypot(v[0], v[1]);
  const altitudeDeg = Math.atan2(v[2], horizontal) / DEG;
  const azimuthDeg = horizontal / length < ZENITH_EPSILON ? headingDeg : Math.atan2(v[0], v[1]) / DEG;
  return normalizePointing({ azimuthDeg, altitudeDeg });
}

export function cameraBasis(p: SkyPointing): CameraBasis {
  const a = p.azimuthDeg * DEG;
  const h = clampNumber(p.altitudeDeg, -90, 90) * DEG;
  const sa = Math.sin(a);
  const ca = Math.cos(a);
  const sh = Math.sin(h);
  const ch = Math.cos(h);
  return {
    forward: [ch * sa, ch * ca, sh],
    right: [ca, 0 - sa, 0],
    up: [0 - sh * sa, 0 - sh * ca, ch],
  };
}

/** Rectangular perspective FOV from the governing axis and the viewport aspect (width / height). */
export function fieldOfView(setting: FovSetting, aspect: number): FieldOfView {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const governing = clampFovDeg(setting.degrees);
  const tanGov = Math.tan((governing * DEG) / 2);
  const tanHalfH = setting.axis === 'horizontal' ? tanGov : tanGov * safeAspect;
  const tanHalfV = setting.axis === 'vertical' ? tanGov : tanGov / safeAspect;
  const horizontalDeg = setting.axis === 'horizontal' ? governing : (2 * Math.atan(tanHalfH)) / DEG;
  const verticalDeg = setting.axis === 'vertical' ? governing : (2 * Math.atan(tanHalfV)) / DEG;
  const diagonalDeg = (2 * Math.atan(Math.hypot(tanHalfH, tanHalfV))) / DEG;
  return { horizontalDeg, verticalDeg, diagonalDeg, aspect: safeAspect, tanHalfH, tanHalfV };
}

export function skyCamera(pointing: SkyPointing, setting: FovSetting, aspect: number): SkyCamera {
  const p = normalizePointing(pointing);
  return { pointing: p, basis: cameraBasis(p), fov: fieldOfView(setting, aspect) };
}

/** Image-oriented camera coordinates (x right, y up, z forward = −z of the right-handed camera frame) of an ENU direction. */
export function toCamera(basis: CameraBasis, v: Vec3): Vec3 {
  const d = (a: Vec3): number => a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
  return [d(basis.right), d(basis.up), d(basis.forward)];
}

/** Angle between two directions (radians), stable near 0 and π. Inputs need not be unit length. */
export function angleBetween(a: Vec3, b: Vec3): number {
  const cx = a[1] * b[2] - a[2] * b[1];
  const cy = a[2] * b[0] - a[0] * b[2];
  const cz = a[0] * b[1] - a[1] * b[0];
  return Math.atan2(Math.hypot(cx, cy, cz), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
}

export interface FrustumTest {
  readonly inside: boolean;
  /** Image-plane coordinates (x/z, y/z); undefined when the direction is not in front of the camera (z ≤ 0). */
  readonly plane?: { readonly x: number; readonly y: number };
}

/**
 * Rectangular perspective frustum test: in front (z > 0) and |x/z| ≤ tan(hFOV/2), |y/z| ≤ tan(vFOV/2).
 * The boundary counts as inside. Written as z·tan ≥ |x| to avoid dividing by small z.
 */
export function frustumTest(camera: SkyCamera, enu: Vec3): FrustumTest {
  const [x, y, z] = toCamera(camera.basis, enu);
  if (!(z > 0)) return { inside: false };
  const { tanHalfH, tanHalfV } = camera.fov;
  const scale = 1 + 1e-12; // boundary tolerance for round-off only
  const inside = Math.abs(x) <= z * tanHalfH * scale && Math.abs(y) <= z * tanHalfV * scale;
  return { inside, plane: { x: x / z, y: y / z } };
}

/** Circular cone of FULL angle `coneDeg` about the camera forward direction: angle ≤ θ/2 (boundary inside). */
export function coneTest(camera: SkyCamera, enu: Vec3, coneDeg: number): { inside: boolean; angleDeg: number } {
  const angleDeg = angleBetween(camera.basis.forward, enu) / DEG;
  return { inside: angleDeg <= clampConeDeg(coneDeg) / 2 + 1e-9, angleDeg };
}

export interface ViewportPoint {
  readonly x: number;
  readonly y: number;
  /** In front of the camera (z > 0). Behind-the-camera directions have no image point. */
  readonly front: boolean;
  readonly inFrustum: boolean;
}

/** CSS-pixel position in a width × height viewport (origin top-left, y down) of an ENU direction. */
export function projectToViewport(camera: SkyCamera, enu: Vec3, width: number, height: number): ViewportPoint | null {
  const test = frustumTest(camera, enu);
  if (!test.plane) return null;
  const { tanHalfH, tanHalfV } = camera.fov;
  return {
    x: width / 2 + (test.plane.x / tanHalfH) * (width / 2),
    y: height / 2 - (test.plane.y / tanHalfV) * (height / 2),
    front: true,
    inFrustum: test.inside,
  };
}

/** ENU direction under a viewport pixel (inverse of `projectToViewport`). */
export function viewportToEnu(camera: SkyCamera, px: number, py: number, width: number, height: number): Vec3 {
  const { tanHalfH, tanHalfV } = camera.fov;
  const x = ((px - width / 2) / (width / 2)) * tanHalfH;
  const y = ((height / 2 - py) / (height / 2)) * tanHalfV;
  const { right: r, up: u, forward: f } = camera.basis;
  const v: Vec3 = [f[0] + x * r[0] + y * u[0], f[1] + x * r[1] + y * u[1], f[2] + x * r[2] + y * u[2]];
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
}

function normalize(v: Vec3): Vec3 {
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
}

/** The four corner directions of the rectangular frustum, counter-clockwise from top-right as seen by the observer. */
export function frustumCorners(camera: SkyCamera): readonly [Vec3, Vec3, Vec3, Vec3] {
  const { right: r, up: u, forward: f } = camera.basis;
  const { tanHalfH: th, tanHalfV: tv } = camera.fov;
  const corner = (sx: number, sy: number): Vec3 => normalize([f[0] + sx * th * r[0] + sy * tv * u[0], f[1] + sx * th * r[1] + sy * tv * u[1], f[2] + sx * th * r[2] + sy * tv * u[2]]);
  return [corner(1, 1), corner(-1, 1), corner(-1, -1), corner(1, -1)];
}

/**
 * Sky trace of the rectangular frustum: a closed polyline of four great-circle arcs between the corners (each side of
 * the frustum is a plane through the observer). Sampled by slerp, so every sample lies exactly on its side plane.
 */
export function frustumBoundary(camera: SkyCamera, samplesPerSide = 32): Vec3[] {
  const corners = frustumCorners(camera);
  const out: Vec3[] = [];
  for (let side = 0; side < 4; side += 1) {
    const a = corners[side]!;
    const b = corners[(side + 1) % 4]!;
    const omega = angleBetween(a, b);
    const s = Math.sin(omega);
    for (let i = 0; i < samplesPerSide; i += 1) {
      const t = i / samplesPerSide;
      if (s < 1e-12) {
        out.push(a);
        continue;
      }
      const wa = Math.sin((1 - t) * omega) / s;
      const wb = Math.sin(t * omega) / s;
      out.push(normalize([wa * a[0] + wb * b[0], wa * a[1] + wb * b[1], wa * a[2] + wb * b[2]]));
    }
  }
  out.push(corners[0]);
  return out;
}

/** Sky trace of the circular cone: small circle of angular radius θ/2 about the forward direction (closed). */
export function coneBoundary(camera: SkyCamera, coneDeg: number, segments = 128): Vec3[] {
  const rho = (clampConeDeg(coneDeg) / 2) * DEG;
  const { right: r, up: u, forward: f } = camera.basis;
  const c = Math.cos(rho);
  const s = Math.sin(rho);
  const out: Vec3[] = [];
  for (let i = 0; i <= segments; i += 1) {
    const phi = (i / segments) * 2 * Math.PI;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    out.push([c * f[0] + s * (cp * r[0] + sp * u[0]), c * f[1] + s * (cp * r[1] + sp * u[1]), c * f[2] + s * (cp * r[2] + sp * u[2])]);
  }
  return out;
}

/** Horizon visibility, independent of the field of view: geometric altitude ≥ 0 of an ENU direction. */
export function aboveHorizon(enu: Vec3): boolean {
  return enu[2] >= 0;
}

export interface DirectionClassification {
  /** Inside the rectangular perspective frustum. */
  readonly inView: boolean;
  /** Inside the optional cone (undefined when the cone is off). */
  readonly inCone: boolean | undefined;
  /** Angular distance from the view centre, degrees. */
  readonly offAxisDeg: number;
}

export function classifyDirection(camera: SkyCamera, enu: Vec3, coneDeg: number | null): DirectionClassification {
  const offAxisDeg = angleBetween(camera.basis.forward, enu) / DEG;
  return {
    inView: frustumTest(camera, enu).inside,
    inCone: coneDeg === null ? undefined : coneTest(camera, enu, coneDeg).inside,
    offAxisDeg,
  };
}

/** Pointing after a drag of (dx, dy) CSS pixels: the sky follows the pointer (drag right → view turns left). */
export function dragPointing(camera: SkyCamera, dx: number, dy: number, height: number): SkyPointing {
  // angular scale at the image centre: d(angle)/d(pixel) = 2·tan(vFOV/2) / height (radians per pixel)
  const degPerPx = ((2 * camera.fov.tanHalfV) / Math.max(1, height)) / DEG;
  return normalizePointing({
    azimuthDeg: camera.pointing.azimuthDeg - dx * degPerPx,
    altitudeDeg: camera.pointing.altitudeDeg + dy * degPerPx,
  });
}

export const CARDINAL_AZIMUTH_DEG = { north: 0, east: 90, south: 180, west: 270 } as const;
export type Cardinal = keyof typeof CARDINAL_AZIMUTH_DEG;
