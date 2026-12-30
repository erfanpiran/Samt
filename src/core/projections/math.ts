/**
 * Pure forward & inverse math engine for all 11 cartographic & astronomical projections
 * (radians internally; degree wrappers exported for UI boundaries).
 * Zero DOM, React, Three.js, or Zustand imports.
 *
 * Conventions:
 * - Latitude φ ∈ [−π/2, +π/2], Longitude λ ∈ (−π, +π] East-positive.
 * - Projected plane uses mathematical +x East/right, +y North/up. (SVG flips y → −y when rendering.)
 * - Azimuthal projections support arbitrary oblique center (φ_c, λ_c) via exact spherical rotation.
 * - Cylindrical/pseudocylindrical projections shift the central meridian λ_c.
 */
import { MERCATOR_MAX_Y, type ProjectionId } from './catalog';

const PI = Math.PI;
const HALF_PI = PI / 2;
const TWO_PI = PI * 2;
const SQRT2 = Math.SQRT2;
const DEG = PI / 180;
const RAD = 180 / PI;

export const STEREOGRAPHIC_MAX_ALPHA_RAD = 150 * DEG;
export const GNOMONIC_MAX_ALPHA_RAD = 72 * DEG;
export const MERCATOR_MAX_LAT_RAD = 85.05112878 * DEG;

export interface ProjectionOptions {
  /** Center latitude φ_c (radians). Used by azimuthal projections. */
  readonly centerLatRad?: number;
  /** Center longitude λ_c (radians). Used by all projections. */
  readonly centerLonRad?: number;
  /** Stereographic plane offset d (unit sphere R = 1): d = 0 Astrolabe tangent plane, d = −1 Equatorial. */
  readonly planeOffsetD?: number;
  /** Optional custom clip angle for azimuthal projections (radians). */
  readonly maxAlphaRad?: number;
}

export interface ProjectedPoint {
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
}

export interface GeoRadians {
  readonly latRad: number;
  readonly lonRad: number;
}

export interface LocalDistortion {
  /** Local linear scale along parallel (East-West) relative to unit sphere. */
  readonly scaleEast: number;
  /** Local linear scale along meridian (North-South) relative to unit sphere. */
  readonly scaleNorth: number;
  /** Local area scale factor |det J| / cos φ normalized so the center point = 1.00. */
  readonly areaScale: number;
  /** Deviation of meridian-parallel intersection angle from 90°, degrees (0 = conformal). */
  readonly angleErrorDeg: number;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function wrapRad(angle: number): number {
  let r = ((angle + PI) % TWO_PI + TWO_PI) % TWO_PI - PI;
  if (r <= -PI) r += TWO_PI;
  return r === 0 ? 0 : r;
}

/** Exact spherical decomposition of (lat, lon) relative to center (lat0, lon0). */
function toObliquePolar(lat: number, lon: number, lat0: number, lon0: number): {
  alpha: number;
  cosAlpha: number;
  sinAlpha: number;
  tx: number;
  ty: number;
} {
  const dLon = wrapRad(lon - lon0);
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLat0 = Math.sin(lat0);
  const cosLat0 = Math.cos(lat0);
  const cosDLon = Math.cos(dLon);
  const sinDLon = Math.sin(dLon);
  const cosAlpha = clamp(sinLat0 * sinLat + cosLat0 * cosLat * cosDLon, -1, 1);
  const alpha = Math.acos(cosAlpha);
  // Tangent-plane unit bearing vector (tx = East, ty = North) — well-defined even at φ_c = ±90°.
  const tx = cosLat * sinDLon;
  const ty = cosLat0 * sinLat - sinLat0 * cosLat * cosDLon;
  const sinAlpha = Math.hypot(tx, ty);
  return { alpha, cosAlpha, sinAlpha, tx, ty };
}

/** Exact spherical inverse from oblique plane (x, y) given angular distance α and radius r = hypot(x, y). */
function fromObliquePolar(alpha: number, x: number, y: number, r: number, lat0: number, lon0: number): GeoRadians {
  if (r < 1e-12 || alpha < 1e-12) {
    return { latRad: lat0, lonRad: wrapRad(lon0) };
  }
  const sinC = Math.sin(alpha);
  const cosC = Math.cos(alpha);
  const sinLat0 = Math.sin(lat0);
  const cosLat0 = Math.cos(lat0);
  const latRad = Math.asin(clamp(cosC * sinLat0 + (y * sinC * cosLat0) / r, -1, 1));
  const lonRad = wrapRad(lon0 + Math.atan2(x * sinC, r * cosLat0 * cosC - y * sinLat0 * sinC));
  return { latRad, lonRad };
}

/** Solves Mollweide auxiliary angle 2ψ + sin(2ψ) = π·sin(φ) via Newton-Raphson (< 1e-12 rad). */
export function solveMollweidePsi(latRad: number): number {
  if (Math.abs(Math.abs(latRad) - HALF_PI) < 1e-12) return latRad >= 0 ? HALF_PI : -HALF_PI;
  const target = PI * Math.sin(latRad);
  let theta = latRad; // 2ψ initial guess
  for (let i = 0; i < 12; i += 1) {
    const delta = -(theta + Math.sin(theta) - target) / (1 + Math.cos(theta) + 1e-15);
    theta += delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return clamp(theta / 2, -HALF_PI, HALF_PI);
}

/** Exact Stereographic plane offset scale factor (R = 1): d = 0 → 2 (Astrolabe), d = −1 → 1 (Equatorial). */
export function stereographicScale(planeOffsetD = 0): number {
  return 2 + clamp(planeOffsetD, -1, 2);
}

/**
 * Forward projection (radians -> mathematical plane x right, y up).
 */
export function forwardProject(id: ProjectionId, latRad: number, lonRad: number, opts: ProjectionOptions = {}): ProjectedPoint {
  const lat = clamp(latRad, -HALF_PI, HALF_PI);
  const lat0 = clamp(opts.centerLatRad ?? 0, -HALF_PI, HALF_PI);
  const lon0 = wrapRad(opts.centerLonRad ?? 0);
  const dLon = wrapRad(lonRad - lon0);

  switch (id) {
    case 'equirectangular':
      return { x: dLon, y: lat, visible: true };

    case 'lambert-cylindrical':
      return { x: dLon, y: Math.sin(lat), visible: true };

    case 'mercator': {
      const visible = Math.abs(lat) <= MERCATOR_MAX_LAT_RAD + 1e-9;
      const clampedLat = clamp(lat, -MERCATOR_MAX_LAT_RAD, MERCATOR_MAX_LAT_RAD);
      return { x: dLon, y: Math.log(Math.tan(PI / 4 + clampedLat / 2)), visible };
    }

    case 'stereographic': {
      const scale = stereographicScale(opts.planeOffsetD);
      const maxAlpha = opts.maxAlphaRad ?? STEREOGRAPHIC_MAX_ALPHA_RAD;
      const { alpha, sinAlpha, tx, ty } = toObliquePolar(lat, lonRad, lat0, lon0);
      if (alpha < 1e-12) return { x: 0, y: 0, visible: true };
      if (alpha > maxAlpha + 1e-9 || PI - alpha < 1e-6) return { x: 0, y: 0, visible: false };
      const r = scale * Math.tan(alpha / 2);
      const k = r / sinAlpha;
      return { x: tx * k, y: ty * k, visible: true };
    }

    case 'gnomonic': {
      const maxAlpha = opts.maxAlphaRad ?? GNOMONIC_MAX_ALPHA_RAD;
      const { alpha, cosAlpha, sinAlpha, tx, ty } = toObliquePolar(lat, lonRad, lat0, lon0);
      if (alpha < 1e-12) return { x: 0, y: 0, visible: true };
      if (cosAlpha <= 1e-6 || alpha > maxAlpha + 1e-9) return { x: 0, y: 0, visible: false };
      const r = sinAlpha / cosAlpha;
      const k = r / sinAlpha;
      return { x: tx * k, y: ty * k, visible: true };
    }

    case 'lambert-azimuthal': {
      const maxAlpha = opts.maxAlphaRad ?? PI;
      const { alpha, cosAlpha, sinAlpha, tx, ty } = toObliquePolar(lat, lonRad, lat0, lon0);
      if (alpha < 1e-12) return { x: 0, y: 0, visible: true };
      if (alpha > maxAlpha + 1e-9) return { x: 0, y: 0, visible: false };
      if (sinAlpha < 1e-12) {
        // Antipode: maps to outer circle r = 2
        return { x: 0, y: -2, visible: true };
      }
      const r = Math.sqrt(Math.max(0, 2 * (1 - cosAlpha)));
      const k = r / sinAlpha;
      return { x: tx * k, y: ty * k, visible: true };
    }

    case 'azimuthal-equidistant': {
      const maxAlpha = opts.maxAlphaRad ?? PI;
      const { alpha, sinAlpha, tx, ty } = toObliquePolar(lat, lonRad, lat0, lon0);
      if (alpha < 1e-12) return { x: 0, y: 0, visible: true };
      if (alpha > maxAlpha + 1e-9) return { x: 0, y: 0, visible: false };
      if (sinAlpha < 1e-12) {
        return { x: 0, y: -PI, visible: true };
      }
      const k = alpha / sinAlpha;
      return { x: tx * k, y: ty * k, visible: true };
    }

    case 'orthographic': {
      const { cosAlpha, tx, ty } = toObliquePolar(lat, lonRad, lat0, lon0);
      if (cosAlpha < -1e-9) return { x: tx, y: ty, visible: false };
      return { x: tx, y: ty, visible: true };
    }

    case 'mollweide': {
      const psi = solveMollweidePsi(lat);
      const x = ((2 * SQRT2) / PI) * dLon * Math.cos(psi);
      const y = SQRT2 * Math.sin(psi);
      return { x, y, visible: true };
    }

    case 'hammer-aitoff': {
      const cosLat = Math.cos(lat);
      const halfDLon = dLon / 2;
      const z = Math.sqrt(Math.max(1e-15, 1 + cosLat * Math.cos(halfDLon)));
      const x = (2 * SQRT2 * cosLat * Math.sin(halfDLon)) / z;
      const y = (SQRT2 * Math.sin(lat)) / z;
      return { x, y, visible: true };
    }

    case 'sinusoidal':
      return { x: dLon * Math.cos(lat), y: lat, visible: true };
  }
}

/**
 * Exact inverse projection (plane x, y -> geographic radians, or null if outside domain).
 */
export function inverseProject(id: ProjectionId, x: number, y: number, opts: ProjectionOptions = {}): GeoRadians | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const lat0 = clamp(opts.centerLatRad ?? 0, -HALF_PI, HALF_PI);
  const lon0 = wrapRad(opts.centerLonRad ?? 0);

  switch (id) {
    case 'equirectangular':
      if (Math.abs(x) > PI + 1e-9 || Math.abs(y) > HALF_PI + 1e-9) return null;
      return { latRad: clamp(y, -HALF_PI, HALF_PI), lonRad: wrapRad(lon0 + clamp(x, -PI, PI)) };

    case 'lambert-cylindrical':
      if (Math.abs(x) > PI + 1e-9 || Math.abs(y) > 1 + 1e-9) return null;
      return { latRad: Math.asin(clamp(y, -1, 1)), lonRad: wrapRad(lon0 + clamp(x, -PI, PI)) };

    case 'mercator':
      if (Math.abs(x) > PI + 1e-9 || Math.abs(y) > MERCATOR_MAX_Y + 1e-9) return null;
      return { latRad: 2 * Math.atan(Math.exp(y)) - HALF_PI, lonRad: wrapRad(lon0 + clamp(x, -PI, PI)) };

    case 'stereographic': {
      const scale = stereographicScale(opts.planeOffsetD);
      const maxAlpha = opts.maxAlphaRad ?? STEREOGRAPHIC_MAX_ALPHA_RAD;
      const r = Math.hypot(x, y);
      const alpha = 2 * Math.atan(r / scale);
      if (alpha > maxAlpha + 1e-9) return null;
      return fromObliquePolar(alpha, x, y, r, lat0, lon0);
    }

    case 'gnomonic': {
      const maxAlpha = opts.maxAlphaRad ?? GNOMONIC_MAX_ALPHA_RAD;
      const r = Math.hypot(x, y);
      const alpha = Math.atan(r);
      if (alpha > maxAlpha + 1e-9) return null;
      return fromObliquePolar(alpha, x, y, r, lat0, lon0);
    }

    case 'lambert-azimuthal': {
      const maxAlpha = opts.maxAlphaRad ?? PI;
      const r = Math.hypot(x, y);
      if (r > 2 + 1e-9) return null;
      const alpha = 2 * Math.asin(clamp(r / 2, 0, 1));
      if (alpha > maxAlpha + 1e-9) return null;
      return fromObliquePolar(alpha, x, y, r, lat0, lon0);
    }

    case 'azimuthal-equidistant': {
      const maxAlpha = opts.maxAlphaRad ?? PI;
      const r = Math.hypot(x, y);
      if (r > Math.min(PI, maxAlpha) + 1e-9) return null;
      return fromObliquePolar(r, x, y, r, lat0, lon0);
    }

    case 'orthographic': {
      const r = Math.hypot(x, y);
      if (r > 1 + 1e-9) return null;
      const alpha = Math.asin(clamp(r, 0, 1));
      return fromObliquePolar(alpha, x, y, r, lat0, lon0);
    }

    case 'mollweide': {
      if ((x * x) / 8 + (y * y) / 2 > 1 + 1e-9) return null;
      const psi = Math.asin(clamp(y / SQRT2, -1, 1));
      const cosPsi = Math.cos(psi);
      const latRad = Math.asin(clamp((2 * psi + Math.sin(2 * psi)) / PI, -1, 1));
      if (Math.abs(cosPsi) < 1e-12) {
        return Math.abs(x) < 1e-6 ? { latRad, lonRad: lon0 } : null;
      }
      const dLon = (PI * x) / (2 * SQRT2 * cosPsi);
      if (Math.abs(dLon) > PI + 1e-9) return null;
      return { latRad, lonRad: wrapRad(lon0 + dLon) };
    }

    case 'hammer-aitoff': {
      if ((x * x) / 8 + (y * y) / 2 > 1 + 1e-9) return null;
      const xx = x / 4;
      const yy = y / 2;
      const zSq = 1 - xx * xx - yy * yy;
      if (zSq < 0.5 - 1e-9) return null;
      const z = Math.sqrt(Math.max(0, zSq));
      const latRad = Math.asin(clamp(2 * z * yy, -1, 1));
      const dLon = 2 * Math.atan2(2 * z * xx, 2 * z * z - 1);
      if (Math.abs(dLon) > PI + 1e-9) return null;
      return { latRad, lonRad: wrapRad(lon0 + dLon) };
    }

    case 'sinusoidal': {
      if (Math.abs(y) > HALF_PI + 1e-9) return null;
      const cosLat = Math.cos(y);
      if (Math.abs(cosLat) < 1e-12) {
        return Math.abs(x) < 1e-6 ? { latRad: clamp(y, -HALF_PI, HALF_PI), lonRad: lon0 } : null;
      }
      const dLon = x / cosLat;
      if (Math.abs(dLon) > PI + 1e-9) return null;
      return { latRad: y, lonRad: wrapRad(lon0 + dLon) };
    }
  }
}

/** Degree convenience wrapper for UI callers. */
export function forwardProjectDeg(id: ProjectionId, latDeg: number, lonDeg: number, opts: ProjectionOptions = {}): ProjectedPoint {
  return forwardProject(id, latDeg * DEG, lonDeg * DEG, opts);
}

/** Degree convenience wrapper for UI callers. */
export function inverseProjectDeg(id: ProjectionId, x: number, y: number, opts: ProjectionOptions = {}): { latDeg: number; lonDeg: number } | null {
  const res = inverseProject(id, x, y, opts);
  if (!res) return null;
  return { latDeg: res.latRad * RAD, lonDeg: res.lonRad * RAD };
}

/** Raw (unnormalized) local area scale |det J| / cos φ and tangent basis vectors via central differences. */
function rawJacobian(id: ProjectionId, latRad: number, lonRad: number, opts: ProjectionOptions): {
  ux: number; uy: number; vx: number; vy: number; det: number;
} | null {
  const safeLat = clamp(latRad, -84 * DEG, 84 * DEG);
  const cosLat = Math.cos(safeLat);
  if (cosLat < 1e-6) return null;
  const h = 1e-5;
  const e1 = forwardProject(id, safeLat, lonRad + h, opts);
  const e0 = forwardProject(id, safeLat, lonRad - h, opts);
  const n1 = forwardProject(id, Math.min(HALF_PI - 1e-6, safeLat + h), lonRad, opts);
  const n0 = forwardProject(id, Math.max(-HALF_PI + 1e-6, safeLat - h), lonRad, opts);
  if (!e1.visible || !e0.visible || !n1.visible || !n0.visible) return null;
  const dLonSpan = 2 * h * cosLat;
  const dLatSpan = Math.min(HALF_PI - 1e-6, safeLat + h) - Math.max(-HALF_PI + 1e-6, safeLat - h);
  const ux = (e1.x - e0.x) / dLonSpan;
  const uy = (e1.y - e0.y) / dLonSpan;
  const vx = (n1.x - n0.x) / dLatSpan;
  const vy = (n1.y - n0.y) / dLatSpan;
  return { ux, uy, vx, vy, det: Math.abs(ux * vy - uy * vx) };
}

/**
 * Numerically verified local scale factors and area distortion dA'/dA (normalized to 1.00 at projection center).
 */
export function localDistortion(id: ProjectionId, latRad: number, lonRad: number, opts: ProjectionOptions = {}): LocalDistortion | null {
  const j = rawJacobian(id, latRad, lonRad, opts);
  if (!j) return null;
  const ref = rawJacobian(id, opts.centerLatRad ?? 0, opts.centerLonRad ?? 0, opts);
  const norm = ref && ref.det > 1e-12 ? ref.det : 1;
  const scaleEast = Math.hypot(j.ux, j.uy);
  const scaleNorth = Math.hypot(j.vx, j.vy);
  const cosAngle = scaleEast > 1e-12 && scaleNorth > 1e-12 ? clamp((j.ux * j.vx + j.uy * j.vy) / (scaleEast * scaleNorth), -1, 1) : 0;
  const angleDeg = Math.acos(cosAngle) * RAD;
  return {
    scaleEast,
    scaleNorth,
    areaScale: j.det / norm,
    angleErrorDeg: Math.abs(90 - angleDeg),
  };
}

/**
 * Exact Stereographic circle projection formulas from "درسنامه تسطیح.pdf" (p. 19, R = 1):
 * Small circle of center angular distance α₀ and spherical radius γ → circle of radius D centered at r₀.
 */
export function stereographicSmallCircleParams(alpha0Rad: number, gammaRad: number, planeOffsetD = 0): {
  readonly r0: number;
  readonly D: number;
  readonly isLine: boolean;
} {
  const s = stereographicScale(planeOffsetD);
  const denom = Math.cos(alpha0Rad) + Math.cos(gammaRad);
  if (Math.abs(denom) < 1e-9) return { r0: Infinity, D: Infinity, isLine: true };
  return {
    r0: (s * Math.sin(alpha0Rad)) / denom,
    D: (s * Math.sin(gammaRad)) / Math.abs(denom),
    isLine: false,
  };
}

/**
 * Exact Stereographic great-circle parameters (γ = 90°) from "درسنامه تسطیح.pdf" (p. 19):
 *   r₀ = (2R + d) tan α₀,   D = (2R + d) sec α₀
 */
export function stereographicGreatCircleParams(alpha0Rad: number, planeOffsetD = 0): {
  readonly r0: number;
  readonly D: number;
  readonly isLine: boolean;
} {
  return stereographicSmallCircleParams(alpha0Rad, HALF_PI, planeOffsetD);
}
