import type { Vec3 } from '../geometry/vector';

/**
 * Earth ellipsoid geometry for the OBSERVER model (P06). Pure; separate from celestial geometry (a great circle on
 * the celestial sphere is not a terrestrial geodesic — no terrestrial distance tool exists in the app).
 *
 * Latitudes:
 *  - geodetic φ: angle between the ellipsoid normal and the equatorial plane — what maps, GPS and the observer inputs
 *    use, and what defines the local zenith (Up = ellipsoid normal);
 *  - geocentric φ′: angle of the observer's position vector from the Earth's centre — NOT the same; the difference
 *    reaches ≈ 0.19° at 45° latitude. Geodetic latitude is never reused as an Earth-centre angle.
 */

export interface Ellipsoid {
  readonly name: string;
  /** Equatorial radius, metres. */
  readonly a: number;
  /** Flattening f = (a − b) / a. */
  readonly f: number;
}

export const WGS84: Ellipsoid = { name: 'WGS84', a: 6_378_137, f: 1 / 298.257223563 };

/**
 * The ellipsoid Astronomy Engine 2.1.19 uses for observers (read from astronomy.js: EARTH_EQUATORIAL_RADIUS_KM =
 * 6378.1366, EARTH_FLATTENING = b/a = 0.996647180302104, i.e. the IERS 2003 conventional ellipsoid,
 * 1/f = 298.25642). It differs from WGS84 by 0.4 m in a and 3e-9 in f: below 1 m in any observer position.
 */
export const PROVIDER_ELLIPSOID: Ellipsoid = { name: 'IERS 2003 (astronomy-engine)', a: 6_378_136.6, f: 1 - 0.996647180302104 };

const DEG = Math.PI / 180;

/** Earth-centred, Earth-fixed position (metres) of a point given by geodetic latitude, east longitude and ellipsoidal height. */
export function geodeticToEcef(e: Ellipsoid, latitudeDeg: number, longitudeDeg: number, heightM: number): Vec3 {
  const phi = latitudeDeg * DEG;
  const lam = longitudeDeg * DEG;
  const e2 = e.f * (2 - e.f);
  const sin = Math.sin(phi);
  const n = e.a / Math.sqrt(1 - e2 * sin * sin); // prime-vertical radius of curvature
  return [(n + heightM) * Math.cos(phi) * Math.cos(lam), (n + heightM) * Math.cos(phi) * Math.sin(lam), (n * (1 - e2) + heightM) * sin];
}

/** Inverse of geodeticToEcef (Bowring-style iteration; exact to sub-millimetre for |h| < 100 km). */
export function ecefToGeodetic(e: Ellipsoid, p: Vec3): { latitudeDeg: number; longitudeDeg: number; heightM: number } {
  const [x, y, z] = p;
  const e2 = e.f * (2 - e.f);
  const r = Math.hypot(x, y);
  const longitudeDeg = r === 0 ? 0 : Math.atan2(y, x) / DEG;
  if (r < 1e-9) {
    const b = e.a * (1 - e.f);
    return { latitudeDeg: z >= 0 ? 90 : -90, longitudeDeg, heightM: Math.abs(z) - b };
  }
  let phi = Math.atan2(z, r * (1 - e2));
  let h = 0;
  for (let i = 0; i < 10; i += 1) {
    const sin = Math.sin(phi);
    const n = e.a / Math.sqrt(1 - e2 * sin * sin);
    h = r / Math.cos(phi) - n;
    const next = Math.atan2(z, r * (1 - (e2 * n) / (n + h)));
    if (Math.abs(next - phi) < 1e-15) {
      phi = next;
      break;
    }
    phi = next;
  }
  return { latitudeDeg: phi / DEG, longitudeDeg, heightM: h };
}

/** Geocentric latitude φ′ (degrees) of a point at geodetic latitude φ and ellipsoidal height h. */
export function geocentricLatitudeDeg(e: Ellipsoid, latitudeDeg: number, heightM: number): number {
  if (Math.abs(latitudeDeg) === 90) return latitudeDeg;
  const [x, y, z] = geodeticToEcef(e, latitudeDeg, 0, heightM);
  return Math.atan2(z, Math.hypot(x, y)) / DEG;
}

/** Distance of the point from the Earth's centre, metres. */
export function geocentricRadiusM(e: Ellipsoid, latitudeDeg: number, heightM: number): number {
  const [x, y, z] = geodeticToEcef(e, latitudeDeg, 0, heightM);
  return Math.hypot(x, y, z);
}

/** Wraps any finite longitude to (−180°, 180°] (east positive): 190 → −170, −180 → 180, 360 → 0. */
export function normalizeLongitude(longitudeDeg: number): number {
  let l = longitudeDeg % 360;
  if (l <= -180) l += 360;
  if (l > 180) l -= 360;
  return l === 0 ? 0 : l; // never -0
}
