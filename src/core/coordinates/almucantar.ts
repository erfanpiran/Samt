/**
 * Session 18 — Almucantar (equal-altitude small circle) helpers (Stage P24, pure core).
 *
 * Uses the observer's ENU frame (East = +x, North = +y, Up = +z) and delegates crossing math
 * to `diurnalArc` (single source of truth for threshold crossings, rise/set azimuths, and regimes).
 */

import type { Vec3 } from '../geometry/vector';
import { diurnalArc, type DiurnalRegime } from './diurnal';

const DEG_TO_RAD = Math.PI / 180;

export interface AlmucantarCrossingResult {
  readonly regime: DiurnalRegime;
  /** Crossing semi-hour angle in degrees [0, 180] (east = −H, west = +H). */
  readonly hourAngleDeg: number;
  /** Crossing azimuth in the eastern sky (degrees [0, 360), N → E), or null if no crossing. */
  readonly eastAzimuthDeg: number | null;
  /** Crossing azimuth in the western sky (degrees [0, 360), N → E), or null if no crossing. */
  readonly westAzimuthDeg: number | null;
}

/** Samples unit ENU vectors around the constant-altitude small circle `h = altDeg`. */
export function sampleAlmucantarEnu(altDeg: number, segments = 128): Vec3[] {
  if (!Number.isFinite(altDeg) || altDeg < -90 || altDeg > 90) {
    throw new RangeError('altDeg must lie in [-90, 90]');
  }
  const count = Math.max(12, Math.floor(segments));
  const altRad = altDeg * DEG_TO_RAD;
  const cosAlt = Math.cos(altRad);
  const sinAlt = Math.sin(altRad);
  const points: Vec3[] = [];
  for (let i = 0; i <= count; i += 1) {
    const az = (i / count) * 2 * Math.PI;
    points.push([cosAlt * Math.sin(az), cosAlt * Math.cos(az), sinAlt]);
  }
  return points;
}

/** Computes when a body of declination δ crosses the almucantar circle h = altDeg at latitude φ. */
export function almucantarCrossings(params: {
  readonly phiDeg: number;
  readonly deltaDeg: number;
  readonly altDeg: number;
}): AlmucantarCrossingResult {
  const result = diurnalArc(params.phiDeg, params.deltaDeg, params.altDeg);
  return {
    regime: result.regime,
    hourAngleDeg: result.h0Deg,
    eastAzimuthDeg: result.riseAzimuthDeg,
    westAzimuthDeg: result.setAzimuthDeg,
  };
}
