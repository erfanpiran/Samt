import { cross, dot, norm, normalizeKnownNonZero, scale, sub, type Vec3, type UnitVec3 } from '../geometry/vector';
import { angularSeparation } from '../geometry/separation';

/** Physical cone cross-section at a target plane. All vectors/lengths in km, one common EQJ snapshot.
 * Positive umbra radius is total shadow; negative radius denotes the antumbra beyond the cone tip.
 * This educational cone does not classify provider events or solve a totality path. */
export function shadowSection(sunFromOccluderKm: Vec3, targetFromOccluderKm: Vec3, sunRadiusKm: number, occluderRadiusKm: number) {
  if (![...sunFromOccluderKm, ...targetFromOccluderKm, sunRadiusKm, occluderRadiusKm].every(Number.isFinite) || norm(sunFromOccluderKm) === 0 || occluderRadiusKm <= 0 || sunRadiusKm <= occluderRadiusKm) throw new RangeError('invalid shadow geometry');
  const distance = norm(sunFromOccluderKm), axis = normalizeKnownNonZero(scale(sunFromOccluderKm, -1));
  const axialKm = dot(targetFromOccluderKm, axis);
  const transverse = sub(targetFromOccluderKm, scale(axis, axialKm));
  return {
    axis, axialKm, transverse, offsetKm: norm(transverse),
    umbraRadiusKm: occluderRadiusKm - axialKm * (sunRadiusKm - occluderRadiusKm) / distance,
    penumbraRadiusKm: occluderRadiusKm + axialKm * (sunRadiusKm + occluderRadiusKm) / distance,
    coneLengthKm: occluderRadiusKm * distance / (sunRadiusKm - occluderRadiusKm),
  };
}

/** Sky tangent coordinates, angular-equidistant about the target body, common angular zoom.
 * x = east on the celestial sky, y = north. At a pole choose a deterministic tangent basis. */
export function angularDisk(target: UnitVec3, other: UnitVec3, targetRadiusRad: number, otherRadiusRad: number) {
  let east = cross([0, 0, 1], target);
  if (norm(east) < 1e-12) east = cross([0, 1, 0], target);
  east = normalizeKnownNonZero(east);
  const north = cross(target, east), angle = angularSeparation(target, other);
  const tangent = sub(other, scale(target, dot(other, target))), tangentLength = norm(tangent);
  // At the antipode the position angle is undefined; choose east deterministically,
  // retaining the 180° separation instead of falsely placing the disks on top of each other.
  return { xRad: tangentLength < 1e-14 ? angle : angle * dot(tangent, east) / tangentLength,
    yRad: tangentLength < 1e-14 ? 0 : angle * dot(tangent, north) / tangentLength,
    separationRad: angle, targetRadiusRad, otherRadiusRad };
}
