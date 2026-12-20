/**
 * Session 16 — Spherical area, spherical excess, lune, and cap area (Stage P24, pure geometry core).
 *
 * All angular inputs/outputs are radians; surface areas scale as R² (steradians when R = 1).
 */

const SQ_DEG_PER_SR = (180 / Math.PI) * (180 / Math.PI);
const EPS = 1e-15;

function assertPositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be finite and > 0`);
  }
}

/**
 * Girard's theorem: spherical excess E = A + B + C − π of a convex spherical triangle (radians).
 * Throws if the interior angles are out of (0, π) or if E ≤ 0.
 */
export function sphericalExcessRad(aAngleRad: number, bAngleRad: number, cAngleRad: number): number {
  for (const [val, name] of [
    [aAngleRad, 'A'],
    [bAngleRad, 'B'],
    [cAngleRad, 'C'],
  ] as const) {
    if (!Number.isFinite(val) || val <= 0 || val >= Math.PI) {
      throw new RangeError(`angle ${name} must lie in (0, π)`);
    }
  }
  const excess = aAngleRad + bAngleRad + cAngleRad - Math.PI;
  if (!(excess > 0) || excess >= 2 * Math.PI) {
    throw new RangeError('convex spherical triangle must satisfy π < A + B + C < 3π');
  }
  return excess;
}

/**
 * L'Huilier's theorem: computes spherical excess E (radians) directly from sides a, b, c ∈ (0, π).
 */
export function sphericalExcessFromSidesRad(aRad: number, bRad: number, cRad: number): number {
  for (const [val, name] of [
    [aRad, 'a'],
    [bRad, 'b'],
    [cRad, 'c'],
  ] as const) {
    if (!Number.isFinite(val) || val <= 0 || val >= Math.PI) {
      throw new RangeError(`side ${name} must lie in (0, π)`);
    }
  }
  const s = 0.5 * (aRad + bRad + cRad);
  if (s >= Math.PI) {
    throw new RangeError('convex spherical triangle must satisfy a + b + c < 2π');
  }
  const d0 = s;
  const d1 = s - aRad;
  const d2 = s - bRad;
  const d3 = s - cRad;
  if (d1 <= EPS || d2 <= EPS || d3 <= EPS) {
    throw new RangeError('sides violate the strict spherical triangle inequality');
  }
  const prod = Math.tan(d0 / 2) * Math.tan(d1 / 2) * Math.tan(d2 / 2) * Math.tan(d3 / 2);
  if (!Number.isFinite(prod) || prod < 0) {
    throw new RangeError('degenerate spherical triangle');
  }
  return 4 * Math.atan(Math.sqrt(prod));
}

export function sphericalTriangleArea(excessRad: number, radius = 1): number {
  assertPositiveFinite(radius, 'radius');
  if (!Number.isFinite(excessRad) || excessRad < 0 || excessRad > 2 * Math.PI) {
    throw new RangeError('excessRad must lie in [0, 2π]');
  }
  return excessRad * radius * radius;
}

export function steradiansToSqDeg(sr: number): number {
  if (!Number.isFinite(sr)) throw new RangeError('sr must be finite');
  return sr * SQ_DEG_PER_SR;
}

export function luneArea(alphaRad: number, radius = 1): number {
  assertPositiveFinite(radius, 'radius');
  if (!Number.isFinite(alphaRad) || alphaRad < 0 || alphaRad > 2 * Math.PI) {
    throw new RangeError('alphaRad must lie in [0, 2π]');
  }
  return 2 * alphaRad * radius * radius;
}

export function sphericalCapArea(halfAngleRad: number, radius = 1): number {
  assertPositiveFinite(radius, 'radius');
  if (!Number.isFinite(halfAngleRad) || halfAngleRad < 0 || halfAngleRad > Math.PI) {
    throw new RangeError('halfAngleRad must lie in [0, π]');
  }
  return 2 * Math.PI * radius * radius * (1 - Math.cos(halfAngleRad));
}
