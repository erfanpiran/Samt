/**
 * Session 17 — Instantaneous horizontal rates of change dh/dt and dA/dt (Stage P24, pure core).
 *
 * Conventions (docs/SCIENCE_CONVENTIONS.md):
 *   - Azimuth A: 0° = True North, clockwise N → E (E = 90°, S = 180°, W = 270°).
 *   - Hour angle H: West-positive (dH/dt = +ω_sid).
 *   - Therefore:
 *       dh/dt = +cos(φ) · sin(A) · ω_sid        (> 0 rising in East, < 0 setting in West)
 *       dA/dt = (sin(φ) − cos(φ) · tan(h) · cos(A)) · ω_sid   (null at zenith/nadir)
 */

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const ARCSEC_PER_RAD = (180 * 3600) / Math.PI;
const EPS = 1e-12;

/** Earth sidereal angular rotation rate (2π / 86164.0905 s ≈ 7.2921159e-5 rad/s). */
export const SIDEREAL_OMEGA_RAD_PER_SEC = (2 * Math.PI) / 86164.0905;

export interface HorizontalRatesInput {
  readonly phiDeg: number;
  readonly hDeg: number;
  readonly azDeg: number;
}

export interface HorizontalRatesResult {
  readonly dhDtRadPerSec: number;
  readonly dhDtArcsecPerSec: number;
  readonly dhDtDegPerMin: number;
  readonly dAzDtRadPerSec: number | null;
  readonly dAzDtArcsecPerSec: number | null;
  readonly dAzDtDegPerMin: number | null;
}

export function horizontalRates({ phiDeg, hDeg, azDeg }: HorizontalRatesInput): HorizontalRatesResult {
  if (!Number.isFinite(phiDeg) || !Number.isFinite(hDeg) || !Number.isFinite(azDeg)) {
    throw new RangeError('phiDeg, hDeg, and azDeg must be finite');
  }
  const phi = phiDeg * DEG_TO_RAD;
  const h = hDeg * DEG_TO_RAD;
  const az = azDeg * DEG_TO_RAD;

  const dhDtRadPerSec = Math.cos(phi) * Math.sin(az) * SIDEREAL_OMEGA_RAD_PER_SEC;
  const cosH = Math.cos(h);
  const dAzDtRadPerSec =
    Math.abs(cosH) < EPS
      ? null
      : (Math.sin(phi) - Math.cos(phi) * Math.tan(h) * Math.cos(az)) * SIDEREAL_OMEGA_RAD_PER_SEC;

  return {
    dhDtRadPerSec,
    dhDtArcsecPerSec: dhDtRadPerSec * ARCSEC_PER_RAD,
    dhDtDegPerMin: dhDtRadPerSec * RAD_TO_DEG * 60,
    dAzDtRadPerSec,
    dAzDtArcsecPerSec: dAzDtRadPerSec === null ? null : dAzDtRadPerSec * ARCSEC_PER_RAD,
    dAzDtDegPerMin: dAzDtRadPerSec === null ? null : dAzDtRadPerSec * RAD_TO_DEG * 60,
  };
}
