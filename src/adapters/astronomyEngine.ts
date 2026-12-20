import {
  Body,
  Equator,
  GeoVector,
  Illumination,
  KM_PER_AU,
  MakeTime,
  Observer,
  ObserverVector,
  Refraction,
  RotateVector,
  Rotation_EQJ_ECL,
  Rotation_EQJ_EQD,
  Rotation_EQJ_GAL,
  Rotation_EQJ_HOR,
  SiderealTime,
  SearchHourAngle,
  SearchSunLongitude,
  SearchMoonPhase,
  SearchRiseSet,
  SearchLunarEclipse,
  SearchGlobalSolarEclipse,
  SearchLocalSolarEclipse,
  Vector,
  type AstroTime,
  type RotationMatrix,
} from 'astronomy-engine';
import { applyMatrix, EQJ_TO_GALACTIC, multiply, normalizeDegrees, type FrameContext, type Matrix3 } from '../core/coordinates/frames';
import { normalizeKnownNonZero, type UnitVec3, type Vec3 } from '../core/geometry/vector';
import { isSeason, validEventRequest, type AstroEvent, type EventId, type EventRequest } from '../core/experiments/events';
import { EXPERIMENT_RANGE, SEASON_IDS, type SeasonId } from '../core/experiments/schema';
import { contactVisibility, validLocalRequest, type EclipseType, type EclipseOccurrence, type EclipseContact, type LocalEclipse, type ContactId } from '../core/eclipses/model';
import { equationOfTimeFromRa, meanSunLongitudeJ2000Deg, utcMsToJulianDate, type EquationOfTimeValue } from '../core/time/equationOfTime';

/**
 * The ONLY module that talks to the astronomy provider (Astronomy Engine 2.1.19, MIT). Provider types (AstroTime,
 * Observer, RotationMatrix, Vector) never leave this file: callers get plain matrices, numbers and documented units.
 *
 * Conventions verified against the installed astronomy.d.ts / astronomy.js (2.1.19):
 * - Time: `MakeTime(Date)` reads the instant as UT (UT1 ≈ UTC, DUT1 ignored, |DUT1| < 0.9 s); TT comes from the
 *   provider's ΔT model. We pass UTC milliseconds.
 * - EQJ: mean equator and equinox of J2000.0 (no ICRS frame bias). EQD: true equator and equinox of date
 *   (IAU 2006 precession + truncated IAU 2000B nutation). SiderealTime = Greenwich APPARENT sidereal time, hours.
 * - HOR: x = North, y = West, z = Up (zenith); azimuth increases North → East. Up is the geodetic normal of the
 *   Observer's latitude; our height is metres above the ellipsoid (P06 terra audit). Height does not affect
 *   the rotation basis, but does affect topocentric positions and the P09 atmosphere proxy.
 *   There is no refraction in these rotations.
 * - `RotateVector(rot, v)` computes x' = rot[0][0]x + rot[1][0]y + rot[2][0]z, i.e. the stored array is the TRANSPOSE
 *   of our row-major matrix; we therefore read matrices by rotating the basis vectors instead of copying `rot`.
 */

export const PROVIDER_NAME = 'astronomy-engine';
export const PROVIDER_VERSION = '2.1.19';

/** Upper meridian crossings (HA=0) of the topocentric Sun in a half-open UTC interval.
 * Solar noon is not civil 12:00, sunrise, or a guarantee of above-horizon sunlight.
 * Use only event times; the provider event's refracted horizontal coordinates are deliberately ignored. */
export function solarNoons(startUtcMs: number, endUtcMs: number, site: ObserverSite): readonly number[] {
  const times: number[] = [];
  let cursor = startUtcMs - 120_000;
  while (cursor < endUtcMs + 120_000) {
    const seed = SearchHourAngle(Body.Sun, providerObserver(site), 0, providerTime(cursor), 1).time.date.getTime();
    if (seed >= endUtcMs + 120_000) break;
    if (seed < cursor) throw new RangeError('solar transit search did not advance');
    // SearchHourAngle uses the apparent (aberrated) Sun. Refine its seed against OUR geometric,
    // no-aberration topocentric product so noon and the ground cursor agree at the meridian.
    const east = (instant: number): number => applyMatrix(eqjToEnuMatrix(instant, site), bodyState('sun', 'topocentric', instant, site).direction)[0];
    let lo = seed - 120_000, hi = seed + 120_000;
    if (east(lo) < 0 || east(hi) > 0) throw new RangeError('geometric transit not bracketed');
    while (hi - lo > 1) {
      const mid = (lo + hi) / 2;
      if (east(mid) > 0) lo = mid; else hi = mid;
    }
    const utcMs = Math.round((lo + hi) / 2);
    if (utcMs >= startUtcMs && utcMs < endUtcMs) times.push(utcMs);
    cursor = seed + 1000;
  }
  return times;
}

/** Observer on the Earth. Longitude is EAST-positive; latitude is geodetic; height is metres above the ellipsoid. */
export interface ObserverSite {
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly heightM: number;
}

export const HEIGHT_RANGE_M = { min: -500, max: 10_000 } as const;

export type SiteError = 'latitude' | 'longitude' | 'height';

/** Validates a site; longitude is accepted in [−180, 180] (east positive). */
export function validateSite(site: ObserverSite): SiteError | null {
  if (!Number.isFinite(site.latitudeDeg) || site.latitudeDeg < -90 || site.latitudeDeg > 90) return 'latitude';
  if (!Number.isFinite(site.longitudeDeg) || site.longitudeDeg < -180 || site.longitudeDeg > 180) return 'longitude';
  if (!Number.isFinite(site.heightM) || site.heightM < HEIGHT_RANGE_M.min || site.heightM > HEIGHT_RANGE_M.max) return 'height';
  return null;
}

function providerTime(utcMs: number): AstroTime {
  if (!Number.isFinite(utcMs)) throw new RangeError('UTC instant must be finite');
  return MakeTime(new Date(utcMs));
}

function providerObserver(site: ObserverSite): Observer {
  const error = validateSite(site);
  if (error) throw new RangeError(`invalid observer ${error}`);
  return new Observer(site.latitudeDeg, site.longitudeDeg, site.heightM);
}

/** Row-major matrix of a provider rotation, read column by column from rotated basis vectors. */
function toMatrix(rotation: RotationMatrix, time: AstroTime): Matrix3 {
  const column = (x: number, y: number, z: number): Vec3 => {
    const v = RotateVector(rotation, new Vector(x, y, z, time));
    return [v.x, v.y, v.z];
  };
  const c0 = column(1, 0, 0);
  const c1 = column(0, 1, 0);
  const c2 = column(0, 0, 1);
  return [
    [c0[0], c1[0], c2[0]],
    [c0[1], c1[1], c2[1]],
    [c0[2], c1[2], c2[2]],
  ];
}

/**
 * THE single mapping of the provider's horizontal basis (North, West, Up) to the project's local East/North/Up:
 *   E = −W, N = N, U = U    i.e. (e, n, u) = (−y, x, z) for a provider vector (x, y, z).
 * A proper rotation (determinant +1) — nothing is mirrored.
 */
export const NWU_TO_ENU: Matrix3 = [
  [0, -1, 0],
  [1, 0, 0],
  [0, 0, 1],
];

export function nwuToEnu(v: Vec3): Vec3 {
  return [0 - v[1], v[0], v[2]];
}

/** EQJ → local East/North/Up at `utcMs` for `site` (true equator of date, apparent sidereal time, no refraction). */
export function eqjToEnuMatrix(utcMs: number, site: ObserverSite): Matrix3 {
  const time = providerTime(utcMs);
  return multiply(NWU_TO_ENU, toMatrix(Rotation_EQJ_HOR(time, providerObserver(site)), time));
}

/** EQJ → true equator and equinox of date (precession + nutation). */
export function eqjToEqdMatrix(utcMs: number): Matrix3 {
  const time = providerTime(utcMs);
  return toMatrix(Rotation_EQJ_EQD(time), time);
}

let eclipticCache: Matrix3 | null = null;

/** EQJ → mean ecliptic and equinox of J2000.0 (rotation about x by the IAU 1976 obliquity 84381.448″). */
export function eqjToEclipticMatrix(): Matrix3 {
  if (!eclipticCache) {
    const time = providerTime(Date.UTC(2000, 0, 1, 12));
    eclipticCache = toMatrix(Rotation_EQJ_ECL(), time);
  }
  return eclipticCache;
}

/**
 * The provider's own EQJ → galactic matrix. NOT used for display or readouts (see EQJ_TO_GALACTIC in
 * core/coordinates/frames.ts); exposed only so tests can measure and document the difference.
 */
export function providerGalacticMatrix(): Matrix3 {
  const time = providerTime(Date.UTC(2000, 0, 1, 12));
  return toMatrix(Rotation_EQJ_GAL(), time);
}

export interface SiderealTimes {
  /** Greenwich apparent sidereal time, hours [0, 24). */
  readonly gastHours: number;
  /** Local apparent sidereal time = GAST + east longitude, hours [0, 24). */
  readonly lastHours: number;
}

export function siderealTimes(utcMs: number, longitudeEastDeg: number): SiderealTimes {
  const gastHours = SiderealTime(providerTime(utcMs));
  return { gastHours, lastHours: normalizeDegrees(gastHours * 15 + longitudeEastDeg) / 15 };
}

/** TT − UT of the provider's ΔT model at `utcMs`, seconds (documentation/readout; DUT1 is not modelled). */
export function providerDeltaTSeconds(utcMs: number): number {
  const time = providerTime(utcMs);
  return (time.tt - time.ut) * 86_400;
}

export interface ObserverFrames extends FrameContext {
  readonly utcMs: number;
  readonly site: ObserverSite;
  readonly sidereal: SiderealTimes;
}

/** All frame rotations for one observer and instant (what the state layer stores and the core consumes). */
export function createObserverFrames(utcMs: number, site: ObserverSite): ObserverFrames {
  return {
    utcMs,
    site,
    eqjToHorizontal: eqjToEnuMatrix(utcMs, site),
    eqjToEcliptic: eqjToEclipticMatrix(),
    eqjToGalactic: EQJ_TO_GALACTIC,
    sidereal: siderealTimes(utcMs, site.longitudeDeg),
  };
}

// ---- Sun and Moon (P05) ------------------------------------------------------------------------------------------

/**
 * Corrections actually applied by the provider routes used here (read from astronomy.js 2.1.19, not inferred):
 * - Sun, geocentric: `GeoVector(Body.Sun, t, false)` — VSOP87-based heliocentric Earth, position BACKDATED for light
 *   travel time (astrometric), no aberration, no light deflection. Axes EQJ, origin Earth's centre, AU.
 * - Moon, geocentric: `GeoVector(Body.Moon, t, …)` returns `GeoMoon(t)` — the provider's lunar theory (Montenbruck &
 *   Pfleger after the Improved Lunar Ephemeris), INSTANTANEOUS geometric position (no light-time; the aberration flag
 *   is ignored for the Moon). Light-time would move the Moon by < 1″.
 * - Topocentric: `Equator(body, t, observer, false, false).vec` = the geocentric vector above minus the observer's
 *   geocentric position (`terra`: ellipsoid with the provider's flattening, latitude geodetic, height added along the
 *   normal), both in EQJ. No refraction, no aberration.
 * - Time: UT1 ≈ UTC (no DUT1); TT from the provider's ΔT model (SCIENCE_CONVENTIONS §6).
 * Physical distance is kept in the state and NEVER becomes the display radius; `direction` is the unit vector.
 */

export type BodyId = 'sun' | 'moon';
export type BodyOrigin = 'geocentric' | 'topocentric';
export const BODY_IDS: readonly BodyId[] = ['sun', 'moon'];
export const BODY_ORIGINS: readonly BodyOrigin[] = ['geocentric', 'topocentric'];

/** Radii used for angular disks (the provider's internal values; IAU 2015 nominal solar radius; mean lunar radius). */
export const SUN_RADIUS_KM = 695_700;
export const MOON_MEAN_RADIUS_KM = 1737.4;
/** Provider lunar eclipse shadow uses mean Earth radius plus a stated 88 km atmosphere. */
export const EARTH_ECLIPSE_RADIUS_KM = 6371 + 88;
export const PROVIDER_KM_PER_AU = KM_PER_AU;

export interface BodyProduct {
  readonly frame: 'EQJ';
  /** Position back-dated for light travel time (astrometric); false = instantaneous geometric position. */
  readonly lightTime: boolean;
  readonly aberration: false;
  readonly deflection: false;
  readonly refraction: false;
  readonly model: string;
}

export const BODY_PRODUCTS: Readonly<Record<BodyId, BodyProduct>> = {
  sun: { frame: 'EQJ', lightTime: true, aberration: false, deflection: false, refraction: false, model: 'astronomy-engine VSOP87 (truncated), light-time corrected' },
  moon: { frame: 'EQJ', lightTime: false, aberration: false, deflection: false, refraction: false, model: 'astronomy-engine lunar theory (Montenbruck & Pfleger / ILE), geometric' },
};

export interface BodyState {
  readonly body: BodyId;
  readonly origin: BodyOrigin;
  readonly utcMs: number;
  /** Observer for topocentric states; null for geocentric. */
  readonly site: ObserverSite | null;
  /** EQJ axes, from the origin to the body, astronomical units. */
  readonly vectorAu: Vec3;
  readonly distanceAu: number;
  readonly distanceKm: number;
  /** Unit vector of `vectorAu` (what the sphere displays). */
  readonly direction: UnitVec3;
  /** True angular radius of the disk, radians (asin(R / d)). */
  readonly angularRadiusRad: number;
  readonly product: BodyProduct;
}

export type BodyStates = Readonly<Record<BodyId, Readonly<Record<BodyOrigin, BodyState>>>>;

const PROVIDER_BODY: Readonly<Record<BodyId, Body>> = { sun: Body.Sun, moon: Body.Moon };
const RADIUS_KM: Readonly<Record<BodyId, number>> = { sun: SUN_RADIUS_KM, moon: MOON_MEAN_RADIUS_KM };

function makeState(body: BodyId, origin: BodyOrigin, utcMs: number, site: ObserverSite | null, v: Vec3): BodyState {
  const distanceAu = Math.hypot(v[0], v[1], v[2]);
  const distanceKm = distanceAu * KM_PER_AU;
  return {
    body,
    origin,
    utcMs,
    site,
    vectorAu: v,
    distanceAu,
    distanceKm,
    direction: normalizeKnownNonZero(v),
    angularRadiusRad: Math.asin(Math.min(1, RADIUS_KM[body] / distanceKm)),
    product: BODY_PRODUCTS[body],
  };
}

function bodyAt(time: AstroTime, utcMs: number, body: BodyId, origin: BodyOrigin, site: ObserverSite): BodyState {
  if (origin === 'geocentric') {
    const g = GeoVector(PROVIDER_BODY[body], time, false);
    return makeState(body, origin, utcMs, null, [g.x, g.y, g.z]);
  }
  const topo = Equator(PROVIDER_BODY[body], time, providerObserver(site), false, false).vec;
  return makeState(body, origin, utcMs, site, [topo.x, topo.y, topo.z]);
}

/** One body/origin state at an instant. */
export function bodyState(body: BodyId, origin: BodyOrigin, utcMs: number, site: ObserverSite): BodyState {
  return bodyAt(providerTime(utcMs), utcMs, body, origin, site);
}

// ---- P10 eclipse API audit: all provider classes converted to plain typed records -------------------------------
/** Provider peaks/contacts are UT≈UTC Date values; delta-T is recorded separately, never silently subtracted twice. */
export function firstEclipse(type: EclipseType, startUtcMs: number): EclipseOccurrence {
  if (!['solar', 'lunar'].includes(type) || !Number.isFinite(startUtcMs) || startUtcMs < EXPERIMENT_RANGE.min || startUtcMs >= EXPERIMENT_RANGE.max) throw new RangeError('out-of-range eclipse search');
  if (type === 'lunar') {
    const e = SearchLunarEclipse(providerTime(startUtcMs));
    const contacts: { id: ContactId; utcMs: number }[] = [];
    for (const [duration, begin, end] of [[e.sd_penum, 'P1', 'P4'], [e.sd_partial, 'U1', 'U4'], [e.sd_total, 'U2', 'U3']] as const) {
      if (duration > 0) { contacts.push({ id: begin, utcMs: e.peak.AddDays(-duration / 1440).date.getTime() }); contacts.push({ id: end, utcMs: e.peak.AddDays(duration / 1440).date.getTime() }); }
    }
    contacts.push({ id: 'maximum', utcMs: e.peak.date.getTime() }); contacts.sort((a, b) => a.utcMs - b.utcMs);
    return { type, kind: e.kind, peakUtcMs: e.peak.date.getTime(), deltaTSeconds: (e.peak.tt - e.peak.ut) * 86400, obscuration: e.obscuration, peakLocation: null, contacts };
  }
  const e = SearchGlobalSolarEclipse(providerTime(startUtcMs));
  return { type, kind: e.kind, peakUtcMs: e.peak.date.getTime(), deltaTSeconds: (e.peak.tt - e.peak.ut) * 86400,
    obscuration: e.obscuration ?? null, peakLocation: e.latitude === undefined || e.longitude === undefined ? null : { latitudeDeg: e.latitude, longitudeDeg: e.longitude }, contacts: [] };
}
function eclipseAltitudes(utcMs: number, site: ObserverSite) {
  const m = eqjToEnuMatrix(utcMs, site);
  const altitude = (body: BodyId): number => Math.asin(Math.max(-1, Math.min(1, applyMatrix(m, bodyState(body, 'topocentric', utcMs, site).direction)[2]))) * 180 / Math.PI;
  return { sunAltitudeDeg: altitude('sun'), moonAltitudeDeg: altitude('moon') };
}
/** Match this occurrence, never substitute a later locally visible solar eclipse for it.
 * Installed SearchLocalSolarEclipse skips entirely night-time eclipses despite looser .d.ts language.
 * A nonmatching result means no visible local event returned (outside footprint OR provider night filter),
 * not an invented theoretical contact list. Lunar local visibility is a geometric Moon-centre check. */
export function localEclipse(event: EclipseOccurrence, site: ObserverSite): LocalEclipse {
  if (!validLocalRequest(event, site)) throw new RangeError('out-of-range eclipse observer/event');
  const contacts: EclipseContact[] = [];
  let kind = event.kind, obscuration = event.obscuration;
  if (event.type === 'lunar') {
    for (const c of event.contacts) { const alt = eclipseAltitudes(c.utcMs, site); contacts.push({ ...c, ...alt, visibilityAltitudeDeg: alt.moonAltitudeDeg, altitudeConvention: 'geometric-moon-centre', aboveHorizon: alt.moonAltitudeDeg >= 0 }); }
  } else {
    const e = SearchLocalSolarEclipse(providerTime(event.peakUtcMs - 2 * 86400000), providerObserver(site));
    if (Math.abs(e.peak.time.date.getTime() - event.peakUtcMs) > 18 * 3600000) return { event, site: { ...site }, status: 'no-visible-local-event', kind: null, obscuration: null, contacts: [], visibility: 'not-returned' };
    kind = e.kind; obscuration = e.obscuration;
    for (const [id, contact] of [['C1', e.partial_begin], ['C2', e.total_begin], ['maximum', e.peak], ['C3', e.total_end], ['C4', e.partial_end]] as const) {
      if (!contact) continue;
      const utcMs = contact.time.date.getTime(), alt = eclipseAltitudes(utcMs, site);
      contacts.push({ id, utcMs, ...alt, visibilityAltitudeDeg: contact.altitude, altitudeConvention: 'provider-refracted-sun-centre', aboveHorizon: contact.altitude >= 0 });
    }
  }
  return { event, site: { ...site }, status: 'available', kind, obscuration, contacts, visibility: contactVisibility(contacts) };
}

/** Sun and Moon, geocentric and topocentric, for one instant and site (4 provider evaluations). */
export function bodyStates(utcMs: number, site: ObserverSite): BodyStates {
  const time = providerTime(utcMs);
  const both = (body: BodyId) => ({ geocentric: bodyAt(time, utcMs, body, 'geocentric', site), topocentric: bodyAt(time, utcMs, body, 'topocentric', site) });
  return { sun: both('sun'), moon: both('moon') };
}

/** EQJ unit directions of a body at the given UTC instants (trace sampling). */
export function sampleBodyDirections(body: BodyId, origin: BodyOrigin, site: ObserverSite, times: readonly number[]): UnitVec3[] {
  return times.map((t) => bodyState(body, origin, t, site).direction);
}

/**
 * Atmospheric refraction ("normal" option): Saemundsson's formula (Meeus, Astronomical Algorithms, ch. 16) for a
 * standard atmosphere (≈ 10 °C, 1010 hPa), returning the LIFT in degrees for a GEOMETRIC altitude. Below −1° the
 * provider tapers it linearly to 0 at the nadir; tiny negative values near the zenith are clamped to 0. Real refraction near the horizon varies by several arcminutes with
 * temperature and pressure; above ~15° the formula is good to a fraction of an arcminute.
 */
export function refractionLiftDeg(geometricAltitudeDeg: number): number {
  // The formula dips to ≈ −0.009′ near the zenith; a negative lift is not physical, so it is clamped to 0.
  return Math.max(0, Refraction('normal', geometricAltitudeDeg));
}

/** Illuminated fraction of the Moon's disk (0–1) and phase angle (degrees, Sun–Moon–Earth). */
export function moonIllumination(utcMs: number): { fraction: number; phaseAngleDeg: number } {
  const info = Illumination(Body.Moon, providerTime(utcMs));
  return { fraction: info.phase_fraction, phaseAngleDeg: info.phase_angle };
}

// P09 event products deliberately differ from the unrefracted, no-aberration P05 display product.
const PHASE_IDS: readonly EventId[] = ['new-moon', 'first-quarter', 'full-moon', 'last-quarter'];
/** First event in a bounded half-open UTC interval. SearchRiseSet uses the upper limb, standard
 * 34 arcmin refraction scaled by atmosphere at site.heightM, and metersAboveGround=0 (no horizon dip).
 * Our site.heightM is the existing ellipsoidal height: used for observer position AND as an atmosphere
 * elevation proxy. No geoid/terrain/weather adjustment; this proxy is explicit rather than silently changing datum. */
export function nextEvent(request: EventRequest): AstroEvent | null {
  if (!validEventRequest(request)) throw new RangeError('invalid event search interval');
  const { event, startUtcMs, endUtcMs, site } = request, days = (endUtcMs - startUtcMs) / 86400000;
  let instant: AstroTime | null;
  let definition: AstroEvent['definition'];
  if (isSeason(event)) {
    instant = SearchSunLongitude(SEASON_IDS.indexOf(event) * 90, providerTime(startUtcMs), days);
    definition = 'apparent-geocentric-solar-longitude-of-date';
  } else if (PHASE_IDS.includes(event)) {
    instant = SearchMoonPhase(PHASE_IDS.indexOf(event) * 90, providerTime(startUtcMs), days);
    definition = 'apparent-geocentric-moon-minus-sun-longitude';
  } else {
    instant = SearchRiseSet(event.startsWith('sun') ? Body.Sun : Body.Moon, providerObserver(site), event.endsWith('rise') ? 1 : -1, providerTime(startUtcMs), days, 0);
    definition = 'upper-limb-standard-refraction';
  }
  const utcMs = instant?.date.getTime();
  return utcMs !== undefined && utcMs >= startUtcMs && utcMs < endUtcMs ? { event, utcMs, definition, site: definition === 'upper-limb-standard-refraction' ? { ...site } : null } : null;
}

/** Calendar boundaries are fixed; event dates are determined by the provider, never by annual dates. */
export function seasonInstant(year: number, event: SeasonId): number {
  const result = nextEvent({ event, startUtcMs: Date.UTC(year, 0, 1), endUtcMs: Date.UTC(year + 1, 0, 1), site: { latitudeDeg: 0, longitudeDeg: 0, heightM: 0 } });
  if (!result) throw new RangeError('no seasonal event in requested year');
  return result.utcMs;
}

// ---- Observer position (P06 audit) ---------------------------------------------------------------------------------

/**
 * The provider's geocentric position of the observer, metres. `frame: 'earth-fixed'` removes the Earth rotation
 * (true equator of date rotated by −GAST about the pole) so it can be compared with an ellipsoid formula; 'eqj' is
 * the mean-J2000 vector used for topocentric corrections. Read from astronomy.js: `terra()` places the observer on its
 * IERS-2003 ellipsoid at geodetic latitude and adds `height` along the ellipsoid normal.
 */
export function observerPositionM(utcMs: number, site: ObserverSite, frame: 'earth-fixed' | 'eqj'): Vec3 {
  const time = providerTime(utcMs);
  const observer = providerObserver(site);
  const toM = (v: { x: number; y: number; z: number }): Vec3 => [v.x * KM_PER_AU * 1000, v.y * KM_PER_AU * 1000, v.z * KM_PER_AU * 1000];
  if (frame === 'eqj') return toM(ObserverVector(time, observer, false));
  const [x, y, z] = toM(ObserverVector(time, observer, true));
  const theta = (-SiderealTime(time) * 15 * Math.PI) / 180;
  return [x * Math.cos(theta) - y * Math.sin(theta), x * Math.sin(theta) + y * Math.cos(theta), z];
}

/**
 * Geocentric sub-point of a GEOCENTRIC EQJ direction (where the body is at the zenith of a spherical Earth):
 * latitude = declination of date, east longitude = RA of date − GAST. Display aid for the world map only (the
 * geodetic sub-point differs by up to ≈ 0.19°).
 */
export function geocentricSubPoint(utcMs: number, eqjDirection: Vec3): { latitudeDeg: number; longitudeDeg: number } {
  const time = providerTime(utcMs);
  const m = toMatrix(Rotation_EQJ_EQD(time), time);
  const x = m[0][0] * eqjDirection[0] + m[0][1] * eqjDirection[1] + m[0][2] * eqjDirection[2];
  const y = m[1][0] * eqjDirection[0] + m[1][1] * eqjDirection[1] + m[1][2] * eqjDirection[2];
  const z = m[2][0] * eqjDirection[0] + m[2][1] * eqjDirection[1] + m[2][2] * eqjDirection[2];
  const raDeg = (Math.atan2(y, x) * 180) / Math.PI;
  let lon = (raDeg - SiderealTime(time) * 15) % 360;
  if (lon <= -180) lon += 360;
  if (lon > 180) lon -= 360;
  return { latitudeDeg: (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI, longitudeDeg: lon };
}

/**
 * Exact Equation of Time (AST − MST) from the provider's apparent geocentric Sun RA of date
 * (`ofdate = true`, `aberration = true`) minus Meeus Eq. (28.2) mean Sun longitude L₀(JD_UT).
 * Keeps `astronomy-engine` encapsulated inside `src/adapters`.
 */
export function solarEquationOfTime(utcMs: number): EquationOfTimeValue {
  const time = providerTime(utcMs);
  const sun = Equator(Body.Sun, time, new Observer(0, 0, 0), true, true);
  const meanLonDeg = meanSunLongitudeJ2000Deg(utcMsToJulianDate(utcMs));
  return equationOfTimeFromRa(meanLonDeg, sun.ra * 15);
}
