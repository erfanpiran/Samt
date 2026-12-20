import { EARTH_ECLIPSE_RADIUS_KM, SUN_RADIUS_KM, MOON_MEAN_RADIUS_KM, type BodyStates } from '../adapters/astronomyEngine';
import { scale, sub, norm, normalizeKnownNonZero } from '../core/geometry/vector';
import { angularDisk, shadowSection } from '../core/eclipses/geometry';
import type { Site } from '../core/experiments/schema';
import type { EclipseType } from '../core/eclipses/model';
/** All simultaneous panels consume this single UTC/site/product/radius snapshot from observer state.
 * Uses unchanged P05 no-aberration body products; does not pretend to be the provider contact solver. */
export function eclipseSnapshot(type: EclipseType, utcMs: number, site: Site, bodies: BodyStates) {
  for (const body of ['sun', 'moon'] as const) {
    const s = bodies[body].topocentric;
    if (s.utcMs !== utcMs || bodies[body].geocentric.utcMs !== utcMs || !s.site || s.site.latitudeDeg !== site.latitudeDeg || s.site.longitudeDeg !== site.longitudeDeg || s.site.heightM !== site.heightM) throw new RangeError('mismatched eclipse snapshot');
  }
  const sunGeo = scale(bodies.sun.geocentric.vectorAu, bodies.sun.geocentric.distanceKm / bodies.sun.geocentric.distanceAu);
  const moonGeo = scale(bodies.moon.geocentric.vectorAu, bodies.moon.geocentric.distanceKm / bodies.moon.geocentric.distanceAu);
  const lunarShadow = shadowSection(sunGeo, moonGeo, SUN_RADIUS_KM, EARTH_ECLIPSE_RADIUS_KM);
  const solarShadow = shadowSection(sub(sunGeo, moonGeo), scale(moonGeo, -1), SUN_RADIUS_KM, MOON_MEAN_RADIUS_KM);
  const sun = bodies.sun.topocentric, moon = bodies.moon.topocentric;
  const solarDisk = angularDisk(sun.direction, moon.direction, sun.angularRadiusRad, moon.angularRadiusRad);
  const observerGeo = sub(moonGeo, scale(moon.vectorAu, moon.distanceKm / moon.distanceAu));
  const shadowFromObserver = sub(scale(lunarShadow.axis, lunarShadow.axialKm), observerGeo);
  const lunarDisk = angularDisk(moon.direction, normalizeKnownNonZero(shadowFromObserver), moon.angularRadiusRad, Math.atan2(Math.max(0, lunarShadow.umbraRadiusKm), norm(shadowFromObserver)));
  const lunarPenumbraRad = Math.atan2(Math.max(0, lunarShadow.penumbraRadiusKm), norm(shadowFromObserver));
  return { type, utcMs, site: { ...site }, origin: 'topocentric' as const, sunProduct: sun.product, moonProduct: moon.product,
    radiiKm: { sun: SUN_RADIUS_KM, moon: MOON_MEAN_RADIUS_KM, earthShadow: EARTH_ECLIPSE_RADIUS_KM },
    solarDisk, lunarDisk, lunarPenumbraRad, lunarShadow, solarShadow, moonRadiusKm: MOON_MEAN_RADIUS_KM, sun, moon, moonDistanceKm: norm(moonGeo), sunDistanceKm: norm(sunGeo) };
}
