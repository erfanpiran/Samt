# Science Conventions — Spherical Astronomy Lab

Satellite follow-up (2026-10-09): [model/frame/observer contract and independent verification](SATELLITES.md). Classical: fixed mean-J2000 EQJ, ideal two-body. TLE/OMM: separate SGP4 mean elements, TEME→GMST(UT1≈UTC)→PEF≈ECEF→ENU, zero polar motion. Horizon-registered drawing is not a direct TEME/J2000 identification. Physical km/ranges never become sphere radii. Existing P04–P10 science below is unchanged.

Status: P00 baseline (2026-10-03); frames, horizon basis, bindings, time and the P04 tolerance rows implemented and measured in **P04**; Sun/Moon, simulation time and the P05 rows in **P05**; the observer location model (geodetic/geocentric, height datum, world map) in **P06**. Values marked **provisional** are to be confirmed or tightened by the stage named; nothing here claims a measured accuracy that has not been measured. Facts about Astronomy Engine come from the declarations of `astronomy-engine@2.1.19` (`astronomy.d.ts`) and from the P00 probe recorded in `docs/PROGRESS.md`; anything else is marked *unverified*.

## 1. Three separate models (never mix)
1. **Sphere geometry** — directions as unit vectors, arcs, angles, areas. Pure math, double precision.
2. **Observational astronomy** — time, reference frames, body positions, observer.
3. **Earth / geodesy** — geodetic latitude, longitude, height of the observer (WGS84 ellipsoid is the reference for any terrestrial distance tool; none is planned for the MVP).

The "celestial sphere" is a display surface for **directions**. Physical distances of bodies are stored separately and never become the sphere radius. Curvature in this project is the Gaussian curvature of the sphere surface, `K = 1/R²`; no general relativity.

## 2. Frames and canonical axes
All frames are right-handed Cartesian bases of the same physical space. A basis change preserves the physical direction (§5).

| Code | Name | x | y | z | Notes |
|---|---|---|---|---|---|
| **EQJ** | Mean equator and equinox of J2000 (Astronomy Engine name) | toward RA=0h, Dec=0 | toward RA=6h, Dec=0 | toward north celestial pole (J2000) | **Canonical inertial frame.** Not labeled ICRS (see §2.1). |
| **ECL** | Mean ecliptic and equinox of J2000 | toward mean equinox J2000 | in ecliptic plane, λ=90° | toward ecliptic north | Only ecliptic mode (P04): the provider's `Rotation_EQJ_ECL`, a rotation about x by the **IAU 2006** J2000 obliquity ε = 84381.406″ = 23.4392794° (hard-coded 0.40909260059599012 rad; 4.6e-12 rad from the exact value). Of-date/true ecliptic is a later, separately labeled mode. |
| **GAL** | Galactic, IAU 1958 system on **FK5 J2000 axes** | toward Galactic centre (l=0,b=0) | toward l=90°, b=0 | toward north Galactic pole | **P04 decision (ADR-0001 A4):** our own constant rotation `EQJ_TO_GALACTIC` (`src/core/coordinates/frames.ts`) from NGP α = 192.8594812065348°, δ = 27.12825118085622°, l(NCP) = 122.9319185680026° (Astropy's FK5→Galactic constants; Hipparcos/ESA 1997 rounded: 192.85948°, 27.12825°, l_Ω = 32.93192°). EQJ axes are taken as FK5 J2000 axes. The provider's `Rotation_EQJ_GAL` (built from B1950 constants with its own precession) differs by **8.76″** (measured) and is not used. |
| **HOR** | Local horizon of the observer. **Lab basis = ENU** | East | North | Up (geodetic zenith) | Time- and observer-dependent; true equator of date + Greenwich **apparent** sidereal time; geometric (no refraction); see §2.2. |

### 2.1 EQJ ≠ ICRS (policy)
Astronomy Engine documents EQJ as "equatorial system using the equator at the J2000 epoch". It is **not** asserted equal to ICRS. The ICRS↔mean-J2000 frame-bias offset is on the order of tens of milliarcseconds (general knowledge, *unverified here*); fixtures against Astropy/Horizons must use matched frames (e.g. Astropy `FK5(equinox=J2000)` for rotation-only checks) or include this offset in the tolerance (§9). **P04 measurement:** the ICRS frame bias the provider omits changes the EQJ → ENU rotation by 0.023″–0.025″ (ERFA `bp06` rb, all fixture cases), and Astropy's ICRS → BarycentricMeanEcliptic(J2000) differs from the provider's mean-J2000 ecliptic by 0.023″ for the same reason.

### 2.2 Horizon basis: single mapping, no mirroring
Astronomy Engine's HOR vector is **x = North, y = West, z = Zenith** (declaration of `Rotation_EQJ_HOR`, `VectorFromHorizon`), while azimuth increases **North → East** (`HorizonFromVector`). Lab convention is ENU. The one and only mapping lives in `src/adapters/astronomyEngine.ts` (`NWU_TO_ENU` / `nwuToEnu`, implemented in P04; determinant +1):

```
E = -y_AE     N = x_AE     U = z_AE
azimuth A = atan2(E, N) normalized to [0, 360°)   (N=0°, E=90°)
altitude h = asin(U)
ENU vector = ( cos h · sin A,  cos h · cos A,  sin h )
```
P00 probe confirmed with the installed package: `VectorFromHorizon(az=90°, alt=0)` → (N,W,U) = (0, −1, 0), i.e. east is −y in the provider basis, and `Horizon()` agrees with `HorizonFromVector(RotateVector(Rotation_EQJ_HOR(...), EQJ vector))` for the Sun (same az/alt to 4 decimals).
P04 tests (`tests/unit/coordinates/horizontal.test.ts`): the provider axes map explicitly N → (0,1,0), W → (−1,0,0), Up → (0,0,1); points built from of-date hour angle/declination land at azimuth 0°/90°/180°/270° (N/E/S/W) and altitude 0 for a northern (Tehran) and a southern (Cape Town) site; zenith/nadir at ±90°; the provider's own `Horizon()` agrees to < 1e-9°. The provider's local North is the projection of the true rotation axis of date: the true celestial pole of date sits at azimuth 0°, altitude φ (tested), and the meridian contains it.
Rendering must never fix a sign problem by mirroring axes. Remember that the **external** sphere is seen from outside, so the sky appears left–right mirrored relative to looking up from the ground; the first-person view (P07) is the "inside" view. Labels must make this explicit.

### 2.3 Spherical coordinates ⇄ vectors
```
EQ  (α, δ):  v = ( cosδ cosα,  cosδ sinα,  sinδ )   α increases toward east on the sky (x→y)
ECL (λ, β):  v = ( cosβ cosλ,  cosβ sinλ,  sinβ )
GAL (l, b):  v = ( cos b cos l, cos b sin l, sin b )
HOR (A, h):  ENU as in §2.2
```
Hour angle `H = LST − α` is **west-positive**. Geographic longitude is **east-positive**. Right ascension is **hours or degrees only with an explicit unit tag**; `24h = 360°`, `1h = 15°`. Astronomy Engine uses RA in hours and Dec in degrees at its API boundary — conversion happens only in the adapter.

Longitude-like angles (α, λ, l, A) normalize to `[0°, 360°)` (`[0h, 24h)` for RA) — **input is wrapped** (370° → 10°, −15° → 345°, 25 h → 1 h); latitude-like angles (δ, β, b, h) are signed in `[−90°, 90°]` and input outside that range is **rejected, never wrapped**. At the poles/zenith/nadir — horizontal component `√(x² + y²) < 1e-12` (`POLE_EPSILON`, P04) — the longitude-like angle is **undefined** and displayed as text ("undefined at the zenith / nadir / pole"), never as a fabricated number. Implementation: `src/core/coordinates/frames.ts` (`vectorToAngles`, `anglesToVector`, `normalizeDegrees`) and `frameInput.ts` (parsing, Persian digits accepted).

## 3. Units
- Geometry core: **radians** and dimensionless unit vectors; surface length = `R·θ` only when a radius is supplied (celestial default: angular measure in radians/degrees, area in steradians).
- Boundaries (UI, files, adapters) carry explicit units: `deg`, `rad`, `hour`, `m`, `km`, `AU`, `sr`. Angle/length values crossing a module boundary use a tagged type (P02 defines it).
- Provider distances are in **AU** (Astronomy Engine); `KM_PER_AU` conversion is explicit; physical distance never scales the display sphere.

## 4. Types (design contract; geometry types implemented in P02, coordinate/body types in P04/P05)
P04 implemented the binding and observer parts with these concrete shapes: `PointObject { binding: 'inertial' | 'horizon'; vector: UnitVec3 }` (§5a), `ObserverSite { latitudeDeg; longitudeDeg (east +, [−180, 180]); heightM }` with the time zone kept beside it in the observer store, and `FrameId = 'horizontal' | 'equatorial' | 'galactic' | 'ecliptic'`. Body types remain P05.
```ts
type Frame = 'EQJ' | 'ECL_J2000' | 'GAL' | 'HOR_ENU';          // bases, not bodies
type UnitVec3 = Readonly<[number, number, number]> & { readonly __unit: true }; // |v| = 1 ± 1e-14

// Binding is part of the data (never inferred):
type Binding =
  | { kind: 'inertial' }   // stored in EQJ; time/location changes do not move it
  | { kind: 'horizon' };   // stored in HOR_ENU; its EQJ direction changes with time/observer

interface AbstractDirection { id: string; frame: Frame; vec: UnitVec3; binding: Binding }

interface ObserverSite {
  latitudeDeg: number;      // geodetic, [-90, 90], north positive
  longitudeDeg: number;     // east positive, normalized [-180, 180]
  heightM: number;          // see §7: datum as defined by the provider, labeled
  timeZone: string;         // IANA id, explicit user selection (initial 'Asia/Tehran')
}

interface BodyState {       // real bodies; separate from AbstractDirection
  body: 'Sun' | 'Moon' /* later: planets */;
  origin: 'geocentric' | 'topocentric';
  frame: Frame;                     // axes the vector is expressed in
  positionAU: [number, number, number];
  distanceAU: number;               // physical distance, never the render radius
  utc: number;                      // ms since Unix epoch, UTC
  aberration: boolean;
  refraction: 'none' | 'normal';    // applies to apparent altitude only
}

interface DirectionValue { geometric: UnitVec3; apparent?: UnitVec3; apparentModel?: string } // geometric always present
```
Rules: coordinates can be re-expressed (`frame` changes); the physical direction does not. Moving an `inertial` point when time changes is a bug; a `horizon`-bound point must follow the observer's horizon. A body-derived direction is created only from a `BodyState` with its origin recorded; geocentric and topocentric products are never mixed in one measurement or triangle.

## 5. Transformation rule
Changing the displayed frame re-expresses the same direction; the renderer position of the point must not change. Time/location changes affect only (a) horizon-bound objects, (b) bodies, (c) the HOR basis itself. Round-trip `v → frame → v` must return the same direction within the tolerance in §9.

### 5a. Frame context and bindings (implemented in P04)
- `FrameContext` (core) = `{ eqjToHorizontal (EQJ→ENU), eqjToEcliptic, eqjToGalactic }`, row-major, `v_target = M·v_EQJ`, inverse = transpose. Produced for one observer and one instant by `createObserverFrames(utcMs, site)` in the adapter; the core never calls the provider. Provider matrices are read by rotating basis vectors because `RotateVector` uses the transpose of the stored array.
- Every stored construction vector has a **binding** (`src/core/construction/model.ts`): points carry `{ binding: 'inertial' | 'horizon', vector }` — EQJ for inertial, local ENU for horizon; numerically entered great-circle normals, arc-plane normals and small-circle pole directions carry an optional `binding` (absent = inertial, the P03 meaning). Geometry is always evaluated on EQJ directions resolved through the observer context; without an observer, horizon-bound vectors are reported invalid (`no-observer`), never guessed.
- Time/observer changes re-evaluate the construction: inertial vectors keep RA/Dec, horizon-bound vectors keep Az/Alt (tests: unit `bindings.test.ts`, `observerStore.test.ts`; e2e `coordinates.spec.ts`). Rebinding re-stores the current direction in the other frame, so the point does not move at that instant.
- Reference guides (ecliptic/galactic/horizon planes and grids, meridian, zenith/nadir, N/E/S/W, celestial poles of date, galactic centre) are defined in their source frames and rotated to EQJ with the same matrices (`referenceGuides.ts`).

## 6. Time
- Internal clock: a **UTC instant** (integer or float milliseconds since the Unix epoch, deterministic, no hidden wall-clock reads in calculations). Playback uses elapsed time, not frame count.
- Display: user-selected IANA timezone via `Intl.DateTimeFormat`; initial `Asia/Tehran`. Local civil time, sidereal time, solar time and equation of time are distinct quantities and are never conflated.
- P00 check (Node 22.22.0, ICU 77.1, tzdata 2025b — *not Electron's ICU*): `Asia/Tehran` offset is +03:30 on 2025-01-01 and 2025-07-01 (no DST), +04:30 on 2021-07-01 (DST). **P05: repeated inside Electron 44.5.1** (built app, Linux, Electron's own ICU): local 2021-07-01 12:00 → UTC 07:30 (+04:30), 2021-03-22 00:30 reported nonexistent, 2025-03-20 09:00 UTC → 12:30 (+03:30). Windows' Electron is the same Chromium ICU build but was not run.
- Astronomy Engine `AstroTime` carries `ut` (UT1/UTC, days since J2000) and `tt` (Terrestrial Time). **UT1−UTC (DUT1) is not applied** (the provider treats UT as UTC); |UT1−UTC| < 0.9 s (IERS convention, *general knowledge*) ⇒ up to ≈ 0.9 s × 15.04″/s ≈ **13.5″** error in Earth-rotation angle, and hence in horizontal coordinates. This is part of the provisional budget in §9. Polar motion (~0.3″) is ignored.
- ΔT (TT−UT) is the provider's internal model. P00 probe: `tt − ut` for 2025-06-01T12:00Z equals 0.00086453 d ≈ **74.7 s**, and ≈ 75.2 s at the 2026-03-20 equinox. The IERS-observed value for 2025–2026 is *believed* to be near 69 s (*unverified in P00; no IERS access in this session*). A ΔT difference of a few seconds changes Moon positions by ≈ 0.55″/s × Δ (a few arcseconds) and eclipse/event times by the same seconds — to be checked against an independent source in P05/P10 and recorded.
- Supported date range: **1900-01-01 … 2100-12-31 (provisional)**. P05: playback windows are kept inside it and the time bar warns outside it; the time fields still accept years 1–9999. Independent Sun/Moon references were measured for **1901–2049** (JPL DE421 covers 1900–2050); 2050–2100 is not validated. Before 1972 there is no UTC with leap seconds: the app's "UTC" field is then effectively UT (the references for 1901 were generated in UT1 accordingly).
- **P04 implementation:** the state holds one `utcMs`; `src/core/time/zonedTime.ts` derives wall-clock time from the IANA zone with `Intl` (never a fixed offset). Nonexistent local times (clocks set forward) are rejected with a nearby valid time; ambiguous ones (clocks set back) use the earlier instant and say so. Tests: Tehran +03:30 in 2025, +04:30 in summer 2021, the 2021-03-22 gap and the 2021-09-21 fold (Node ICU); the same conversion is exercised in Chromium and in Electron e2e.
- **P05 simulation time** (`src/core/time/playback.ts`, `src/state/playbackStore.ts`): `utc = anchorUtc + (now − anchorPerf) · speed`, clamped to a bounded window (1/7/30/365 days, inside the supported range); speeds ±1 min/s … ±1 day/s and real time; single steps (1 min, 10 min, 1 h, 1 day, 1 sidereal day); reset = window start; the slider seeks in whole minutes. Elapsed time, not frame count (unit-tested with a fake clock: 120 ticks or 1 tick give the same instant). A manual time edit re-anchors playback and recentres the window when needed.
- **P05 independent ΔT / UT1 check** (Skyfield 1.55 with IERS finals2000A, 12 samples): provider TT − UT minus true TT − UT1 = −0.64 s (1901), ≈ 0 s (1987, 2000), +1.0 s (2012), +1.5 s (2017), +3.1 s (2021), +4.8 s (2024), +5.4 s (2025), +5.9…6.3 s (2025-12…2026-10), +18.4 s (2049, both sides are models there). DUT1 in the samples reaches 0.58 s (≈ 8.7″ of Earth rotation); the measured horizontal error (≤ 9.2″) is dominated by it. The provider's ΔT drift since ~2015 is why recent Moon errors grow to ≈ 2″; no override was applied.
- **P04 independent ΔT check:** for 2025-03-20 the provider's TT − UT is 74.58 s, while TT − UTC from ERFA's leap-second table is 69.184 s (difference ≈ 5.4 s; the provider has no leap-second table and no DUT1). Effect on P04 directions: negligible (precession over 5 s); relevant for the Moon and event times in P05/P10.

## 7. Observer and Earth
- Latitude is **geodetic** (angle between the ellipsoid normal and the equatorial plane); it must not be reused as a geocentric angle. P04 UI: manual latitude, east-positive longitude ([−180°, 180°]), height [−500 m, 10 000 m]; editable example locations (Tehran 35.6892°, 51.389°, 1190 m — approximate, height not surveyed; Greenwich; equator; Tromsø; Cape Town; geographic poles). Height does not change any P04 direction. The provider's `Observer(latitude, longitude, height)` documents height as "elevation above mean sea level, in meters"; whether that maps to an ellipsoidal height is audited and labeled in P06 — never silently reinterpreted.
- **P06 audit and model** (`src/core/geodesy`, tests `tests/unit/geodesy/*`):
  - The provider's observer ellipsoid is **IERS 2003** (a = 6378.1366 km, b/a = 0.996647180302104, 1/f = 298.25642; read from astronomy.js), not WGS84 (a differs by 0.4 m; positions by < 1 m — tested).
  - Its `terra()` places the observer at geodetic latitude and adds `Observer.height` **along the ellipsoid normal**: mathematically an *ellipsoidal* height, although the provider documents "elevation above mean sea level". Verified: the provider's Earth-fixed observer position equals our ellipsoid formula to < 1 mm for four sites (incl. −100 m and 2850 m heights, near the seam).
  - Decision: the app never passes a mean-sea-level elevation silently. The location states its datum: *above mean sea level* (default for the examples) with a user-supplied geoid undulation N (default 0 = unknown, stated in the UI), giving h = H + N; or *above the ellipsoid* (e.g. GPS). No geoid model is bundled. |N| ≤ ~110 m moves the topocentric Moon by < 0.1″ (tested: 100 m → between 0 and 0.1″).
  - Geodetic latitude φ (input, map, local zenith) and geocentric latitude φ′ (angle of the position vector from the Earth's centre) are both shown; φ − φ′ ≈ 0.19° at 45°, 655.6″ at Tehran. Tested: the provider's local zenith is the geodetic normal and is |φ − φ′| away from the observer position vector.
  - Longitude input is wrapped to (−180°, 180°] (190° → −170°, −180° → 180°); latitude must be in [−90°, 90°]; decimal degrees or D°M′S″ with N/S/E/W (Persian digits accepted). Crossing ±180° is continuous (179.9999° E vs W: 0.0002°); at the poles the zenith is the celestial pole of date and North follows the longitude meridian; E × N = Up everywhere (tested).
  - Visual simplification, separate from the numeric model: the world map is a flat **plate carrée** of geodetic latitude/longitude (Natural Earth 1:110m); it is not a globe and not used for any number except the clicked latitude/longitude (rounded to 0.0001°, far finer than the map's resolution).
  - Changing the location never changes the UTC instant or the time zone (tested); examples carry only a *suggested* zone applied on an explicit click. No terrestrial distance/geodesic tool exists, so GeographicLib is not used.
- `ObserverVector(date, observer, ofdate)` gives the geocentric position of the observer. The horizon basis is defined by `Rotation_EQJ_HOR(time, observer)` ("a location near mean sea level that defines the observer's horizon").
- Visual Earth may be a sphere; the numeric observer model is not. State this simplification in the UI (P06).
- WGS84 geodesics (GeographicLib) ≠ celestial great-circle arcs; no terrestrial distance tool is in the MVP.
- Time zone is an explicit user choice, never derived from longitude alone.

## 8. Celestial bodies
- Providers' routes: `GeoVector(body, date, aberration)` (geocentric EQJ, always corrected for light-time; aberration optional) and `GeoMoon(date)` (geocentric EQJ); `Equator(body, date, observer, ofdate, aberration)` (topocentric; `ofdate=false` ⇒ J2000/EQJ); `ObserverVector(...)`.
- Lab uses `ofdate=false` (EQJ) and rotates with `Rotation_EQJ_HOR`. P00 probe verified that this route reproduces `Horizon()` (az/alt) from `Equator(..., ofdate=true, ...)` for the Sun.
- **Origin is part of the datum.** Geocentric vs topocentric vectors are expressed in the same axes but are different data products. P00 probe (Tehran, 2025-06-01T12:00Z): geocentric vs topocentric Moon directions differ by **0.4529°** (distance 0.002585 vs 0.002548 AU) — the Moon must never be treated as an infinitely distant direction.
- Moon model note: `GeoMoon` is documented as based on the Nautical Almanac Office *Improved Lunar Ephemeris* (1954) via Montenbruck & Pfleger — not a JPL numerical ephemeris. Its achieved accuracy against an independent ephemeris is measured in P05, not assumed.
- Aberration: default **off** for geometric work; if on, label the product apparent. Light-time is always included by the provider's `GeoVector`.
- Refraction: **default off**, never applied to arbitrary surface points, spherical measurements or construction geometry. If enabled (P05), both geometric and apparent altitude are stored; the provider offers `"normal"` (Meeus-based with linear taper below −1°) — validity limits documented when added. `"jplhor"` is for validation only.
- Enlarged markers are display aids; true angular disks come from physical radius/distance (P10).

### 8a. Implemented in P05 (`src/adapters/astronomyEngine.ts`)
| Product | Route (read from astronomy.js 2.1.19) | Corrections | Origin / axes / units |
|---|---|---|---|
| Sun geocentric | `GeoVector(Body.Sun, t, false)` | light-time (astrometric); no aberration, no deflection | Earth centre / EQJ / AU (+ km) |
| Sun topocentric | `Equator(Body.Sun, t, observer, false, false).vec` | as above, minus the observer's geocentric position | observer (ellipsoid, geodetic latitude, height along the normal) / EQJ / AU |
| Moon geocentric | `GeoVector(Body.Moon, t, …)` = `GeoMoon(t)` | **none**: instantaneous geometric position (light-time ≈ 1.3 s would move it < 1″; the aberration flag is ignored for the Moon) | Earth centre / EQJ / AU |
| Moon topocentric | `Equator(Body.Moon, t, observer, false, false).vec` | as above, minus the observer position | observer / EQJ / AU |
| Horizontal | EQJ direction → `eqjToEnuMatrix` (§2.2) | geometric (unrefracted) altitude — this does **not** mean the Sun is light-time free | ENU |
| Apparent altitude (optional) | `Refraction('normal', h)` added to the geometric altitude, clamped ≥ 0 | Saemundsson (Meeus ch. 16), standard atmosphere ≈ 10 °C / 1010 hPa; provider tapers it to 0 below −1°; real refraction within ~1° of the horizon varies by several arcminutes; display only | — |

- Every `BodyState` carries origin, site, the EQJ vector in AU, distance (AU and km), the unit direction, the true angular radius (Sun 695 700 km, Moon mean 1737.4 km — the provider's internal values) and the correction metadata. The sphere shows the unit direction only; distance never becomes the display radius.
- Readouts always show **both** origins with their labels; horizon visibility and day/twilight states use the topocentric direction (states from the geometric centre altitude: day ≥ 0°, civil ≥ −6°, nautical ≥ −12°, astronomical ≥ −18°; conventional sunrise at −0.833° is a different definition). The sphere shows one selected origin (default topocentric) and its marker label names it.
- Markers have a constant pixel size (Sun radius 9 px, Moon 8 px); the scene shows the enlargement factor (marker radius / true disk radius in pixels at the current zoom, typically ×5–×20) and draws the **true disk** as a thin ring of the true angular radius.
- Constructions: a body may be attached as a **snapshot** (inertial point + provenance: body, origin, UTC, site, distance; never moves; moving it drops the provenance) or as a **linked point** (binding `body` with an explicit origin; follows the body; cannot be dragged; can be frozen into a snapshot without moving). A shape whose body-derived points have different origins is flagged (message, inspector warning, list badge) — never silently mixed. Sun–Moon separation is reported per origin.
- Measured lunar parallax: geocentric vs topocentric Moon 0.4°–1.0° away from zenith/nadir (unit test over 24 h at Tehran; spherical-Earth estimate within 0.01°), and equal to the DE421 reference parallax within < 1″ in all 12 samples. Two observers (Tehran, Cape Town) see the Moon > 0.5° apart; the Sun < 18″.

## 9. Accuracy goals and tolerances (geometry rows audited in P02; the rest provisional)
Algebraic precision (our own double-precision geometry) and **model accuracy** (positions of real bodies) are different and are budgeted separately. Never use one tolerance for all metrics.

| Metric | Provisional tolerance | Justification | Confirm in |
|---|---|---|---|
| Unit-vector norm after normalization | `\|‖v‖−1\| ≤ 1e-14` (`UNIT_NORM_TOLERANCE`) | normalization achieves ≈ 2ε; checked at the input boundary | **P02: confirmed** (tests with magnitudes 1e-300 … 1.8e308) |
| Angular separation | absolute ≈ few ε for all θ; relative ≈ ε even for tiny θ and tiny π − θ | atan2(\|p×q\|, p·q) with the cancellation-free cross p×(q∓p); tests: identical 0, orthogonal π/2 ± 4ε·π, antipodal π ± 4ε·π, tiny angles down to 5e-324 relative 4ε, rotation invariance ≤ 2e-14 (≤ 1e-15 for tiny/near-π) | **P02: measured by tests** |
| Well-conditioned triangle quantities (octant, random) | octant ≤ 8ε; random rotated ≤ 1e-13 (Ω, sides), ≤ 1e-12 (angles) | rotated inputs carry ≈ 3ε | **P02: measured by tests** |
| Ω vs Girard excess cross-check | `\|(A+B+C−π) − Ω\| ≤ 1e-13` (`EXCESS_CROSS_CHECK_TOLERANCE`), divided by the sensitivity for ill-conditioned triangles | the excess has only absolute accuracy ≈ 1e-15 | **P02** |
| Small-triangle area | relative ≤ 1e-9 vs an independent side-based formula (L'Huilier), sizes 1e-2 … 1e-7 rad | Van Oosterom–Strackee with the triple product evaluated as A·((B−A)×(C−A)) | **P02: measured by tests** |
| Coincident points | θ ≤ 1e-10 rad (`COINCIDENT_ANGLE`) — **changed from the provisional 1e-9** | at the threshold the plane-normal rounding error is ≈ 4ε/1e-10 ≈ 9e-6 rad; still ≪ one pixel (≈ 1e-4 rad) | **P02** |
| Antipodal (needs a guide) | π − θ ≤ 1e-10 rad (`ANTIPODAL_ANGLE`) — **changed from the provisional 1e-6**; arcs with θ or π − θ < 1e-6 are accepted but flagged `ill` (`ILL_CONDITIONED_ANGLE`) | the endpoint is reached to ≈ ε even for π − θ = 1e-8 (tested); only the plane normal (error ≈ 4ε/sin θ) and input sensitivity degrade, which the `conditioning` field reports instead of rejecting a valid arc | **P02** |
| Collinear triangle | scale-free: largest chordal-angle sine \|det\|/(\|U−V\|·\|W−V\|) ≤ 1e-12 (`COLLINEAR_SINE`) — **replaces the provisional fixed \|A·(B×C)\| < 1e-9** | a fixed triple-product threshold rejects small valid triangles (det scales with size²): the tested thin triangle with sides 1e-5 and height 1e-8 has det ≈ 1e-13 but sine ≈ 1e-3 | **P02** |
| Guided arcs | endpoints within 1e-9 rad of the chosen plane (`GUIDE_PLANE_TOLERANCE`); start/end residuals reported | tested: in-plane near-antipode joins to ≤ 1e-15; 5e-10 off-plane accepted with residual reported; 1e-6 off-plane rejected | **P02** |
| Sampling (arcs, circles) | samples on the unit sphere and in the plane to ≤ 1e-15 | x(φ) = o·cos φ + t·sin φ with orthonormal (o, t) | **P02: measured by tests** |
| Circle intersections | well-conditioned points lie on both circles within 1e-13 rad; ill-conditioned (pole separation or crossing height < 1e-6, or tangency) flagged, tested within 1e-7 | point error ≈ ε/(sin ψ · h); near tangency the error grows like √ε | **P02** |
| Frame round trip (EQJ → frame → EQJ, and frame A → B via EQJ) | `≤ 4e-15 rad` (tested on 200 directions × 4 frames); vector ↔ angles `≤ 1e-14 rad` away from the poles | orthonormal matrices (deviation ≤ 1e-14), renormalized | **P04: measured by tests** |
| Analytic `sin h = sin φ sin δ + cos φ cos δ cos H`, H west-positive, δ/α of the **true equator of date** and H from **apparent** sidereal time (matched) | altitude and azimuth `≤ 1e-9°` (4 sites incl. southern/high latitude, 3 instants, 6 directions); provider `Horizon()` `≤ 1e-9°` | same frame and sidereal-time convention on both sides | **P04: measured by tests** |
| Galactic vs Astropy FK5(J2000) → Galactic | `≤ 1e-12 rad` (measured: 0 to double precision) | identical definition, independent implementation | **P04** |
| Ecliptic vs ERFA `obl06` rotation | `≤ 1e-11 rad` (measured 4.6e-12 rad: provider's rounded constant) | identical definition | **P04** |
| EQJ → ENU vs ERFA rotation chain (IAU 2006 precession without frame bias, IAU 2000A nutation, `gst06a`, UT1 = UTC, no polar motion/aberration/refraction) | `≤ 0.15″` per direction and for the whole rotation (measured max **0.082″** over 8 cases incl. both geographic poles); components: EQD `≤ 0.25″` (measured 0.20″), GAST `≤ 0.02 s` (measured 0.012 s) | provider uses truncated IAU 2000B nutation and its own GAST series; the shared nutation term largely cancels in ENU | **P04** |
| Real-sky horizontal coordinates (not matched; for orientation) | not a P04 tolerance | add DUT1 (≤ 13.5″), aberration (≤ 20.5″), polar motion (~0.3″), refraction (off) | P05 |
| Sun/Moon direction vs independent ephemeris (same origin, frame, time scale, aberration, observer) | **acceptance ≤ 60″** (provider's stated 1-arcminute bound vs NOVAS). **P05 measured** vs JPL DE421 (Skyfield, matched products, mean J2000 axes): Sun ≤ **1.53″**, Moon ≤ **2.04″** (geocentric and topocentric, 11 samples 1901–2026); 2049: Moon 8.7″ (ΔT models differ by 18 s). Test tolerances 3″ / 15″ (late range) | the provider's ΔT drift and series truncation dominate | **P05: measured** |
| Topocentric altitude/azimuth (IERS UT1 in the reference; app assumes UT1 = UTC) | **P05 measured** ≤ **9.2″** (1901–2026), 7.3″ in 2049 (sample given in UT1); test tolerances 12″ / 40″ | dominated by DUT1 (≤ 0.58 s in the samples) | **P05: measured** |
| Distances vs DE421 | Sun ≤ 2058 km (1.4e-5 relative); Moon −6.7…−12.0 km (provider systematically ≈ 10 km short) | — | **P05: measured** |
| Gnomon shadow math (analytic cases) | relative `≤ 1e-12` vs `g/tan(h)` across g = 1e-6/1/1e6 m, h = 1e-8°…89.99999°, five azimuths; cardinal signs and unit conversion checked separately | closed-form planar geometry; no new ephemeris accuracy claim | **P08: measured by tests** |
| Eclipse type / event identity vs NASA reference | exact kind; declared **120 s global peak / 180 s contacts or local maximum** after source TT↔UT translation; measured maxima **1.095 s / 35.657 s** | P10 report/tests are authoritative; these sampled model comparisons are separate from position accuracy | **P10: measured; stale provisional row reconciled in P12** |
| Render/picking | not scientific | mesh/screen values never feed measurements | — |

Claimed accuracy of the provider is **not** an application accuracy. The recorded measured deviations (P05, P10, P12) are.

## 10. Reference-data strategy
1. **Algebraic truth**: closed-form cases (octant triangle, poles, transit, analytic sin h relation, shadow cases) — deterministic, no external data.
2. **Independent astronomical fixtures** (P04 coordinates, P05 Sun/Moon, P10 eclipses): expected values come from a source that is **not** Astronomy Engine — JPL Horizons (`ssd.jpl.nasa.gov/horizons`), a pinned Skyfield (MIT) + JPL ephemeris validation setup, matched-frame Astropy, or NASA eclipse tables. Two outputs from the same engine are not validation.
3. **Match everything before comparing**: frame (EQJ vs ICRS/FK5), origin (geo/topocentric), time scale (UTC/UT1/TT), observer (geodetic lat/lon/height & datum), aberration, light-time, refraction, units.
4. **Provenance with each fixture** (`tests/fixtures/<name>/meta.json`): source URL, retrieval date, exact query/parameters, tool/version, frame, origin, time scale, units, observer, raw file. No fabricated fixtures; if offline, report the gap and keep the stage open.
5. Generation scripts live in a separate `tools/validation/` (Python allowed there, never shipped). Fixtures are small and committed; large ephemeris files are not.
6. Compare directions by vector separation `atan2(|a×b|, a·b)`, report max/median per metric.
7. P00 note: the P00 environment had restricted outbound network access (several hosts blocked), so **no Horizons/Skyfield/Astropy data was collected in P00**.
8. **P04 fixture:** `tests/fixtures/frame-references.json`, generated by `tools/validation/generate_frame_fixtures.py` (Astropy 8.0.1, PyERFA 2.0.1.5, NumPy 2.1.3, Python 3.11) — provenance (generator, versions, UTC time) is inside the file rather than in a separate `meta.json`. Blocks: galactic (FK5 J2000), ecliptic (IAU 2006 obliquity; plus Astropy ICRS → BME as a documented non-matched comparison), horizontal rotation (ERFA chain, 8 sites/instants × 15 directions). Compared in `tests/unit/coordinates/references.test.ts`. This validates **rotations only**, not body positions.
9. **P05 fixture:** `tests/fixtures/sun-moon-references.json`, generated by `tools/validation/generate_sun_moon_fixtures.py` with Skyfield 1.55 + JPL **DE421** (pinned PyPI package `skyfield-data` 7.0.0) + IERS **finals2000A.all** (pinned PyPI package `astropy-iers-data` 0.2026.9.28.0.59.37: UT1 measured until 2026-09-17, predicted until 2027-09-25), SHA-256 of both files recorded in the fixture, because direct JPL and IERS access was blocked by the session proxy. Each sample records whether its UT1 is measured, predicted or modelled; samples before 1972 and beyond the IERS predictions are given in UT1. 12 samples: 1901–2049, latitudes −77.8° … +69.6°, day and night, Moon above and below the horizon, two eclipse days. Matched products (Sun astrometric, Moon geometric, frame bias removed, WGS84 site, real UT1, no polar motion, no refraction); Skyfield's apparent directions are recorded only to show the size of aberration (≈ 20″ for the Sun). Compared in `tests/unit/ephemeris/references.test.ts`.

## 11. Geometry rules (implemented in P02: `src/core/geometry`)
Pure module: no Three.js, React, Electron, state or provider imports (dependency-cruiser `geometry-is-standalone`). Radians internally; directions are `UnitVec3` (branded) obtained only through `unitVector()` at the input boundary, which rejects zero, non-finite and malformed vectors. Failures are discriminated results `{ ok: false, error: { code, message, details } }` — never NaN. Codes: `non-finite`, `zero-vector`, `invalid-radius`, `invalid-angle`, `invalid-parameter`, `coincident-points`, `antipodal-points`, `guide-invalid`, `guide-inconsistent`, `repeated-vertex`, `collinear-vertices`, `antipodal-side`, `degenerate-circle`. Constructed objects carry `conditioning: { level: 'well' | 'ill', normalErrorBound }`.

- **Separation** θ = atan2(‖p×q‖, p·q) ∈ [0, π], cross evaluated as p×(q−p) (or p×(q+p) when p·q < 0) — the same vector, without cancellation; arguments are put in a canonical order so θ(p,q) and θ(q,p) are bit-identical. **Surface length** = R·θ (R finite > 0). The Euclidean **chord** 2R sin(θ/2) exists only as a labeled comparison and is never a distance on the sphere.
- **Great circle**: plane normal (from a normal, or through two points: fails for coincident/antipodal points). **Minor arc** p → q (θ < π): x(φ) = p cos φ + t sin φ, φ ∈ [0, θ], with t = normalize(d − (p·d)p), d = q ∓ p (cancellation-free); normal = p × t. The end point is reached within a few ε (`endResidual`) even when the plane is ill-conditioned.
- **Antipodal endpoints** (π − θ ≤ 1e-10): no minor arc; a guide is required — a **guide point** g (the arc runs from p *through* g to q in the plane span(p, g)) or a **plane normal** (counter-clockwise about it). The chosen plane must contain both endpoints within 1e-9 rad (`guide-inconsistent` otherwise); the start is projected into the plane and `startResidual`/`endResidual` report the joins. Guides may also select the **major** arc of ordinary endpoints (`isMinor = false`). Near-antipodal endpoints without a guide give the (unique, ill-conditioned) minor arc.
- **Small circle** {x : n·x = cos ρ}, ρ ∈ [0, π]: ρ ≤ 1e-10 → the point n; π − ρ ≤ 1e-10 → the point −n (`classification: 'point'`, sampled as one point, rejected in intersections); |cos ρ| ≤ 1e-15 → great circle (covers ρ = Math.PI/2). (n, ρ) ≡ (−n, π − ρ); `canonicalSmallCircle` gives ρ ≤ π/2. The **angular pole** n lies on the sphere; the **Euclidean centre** of the circle's plane is cos ρ·n (inside the sphere) and its Euclidean radius is sin ρ. Only great circles are geodesics.
- **Allowed triangle class (v1)**: simple, convex (Euler) triangle — distinct (> 1e-10), non-antipodal sides, minor-arc edges, not collinear. It is the intersection of three hemispheres: angles in (0, π), area in (0, 2π). **Region enforcement**: the complement (4π − Ω) is never returned and cannot be requested; nearly coplanar vertex sets — where both candidate regions approach 2π and the choice is numerically ambiguous — are rejected as `collinear-vertices` (scale-free test above) rather than guessed. Orientation: counter-clockwise seen from outside iff A·(B×C) > 0.
- **Interior angles** from vertex tangents t = (to ∓ from) − (from·(to ∓ from))·from (cancellation-free): angle = atan2(‖t₁×t₂‖, t₁·t₂).
- **Area**: the primary value is the solid angle Ω = 2·atan2(|A·(B×C)|, 1 + A·B + B·C + C·A) (Van Oosterom–Strackee), with the triple product evaluated as A·((B−A)×(C−A)) so small triangles keep relative accuracy. For the allowed class Ω equals the spherical excess E = A + B + C − π (Girard) exactly in theory; numerically E has only absolute accuracy (≈ 1e-15), so it is kept as a cross-check (`excessDiscrepancy`, `crossCheckPassed`) and Ω is used for areas: R²·Ω. Perimeter R·(a + b + c).
- **Reference test**: octant (1,0,0), (0,1,0), (0,0,1) → sides = angles = π/2, sum 270°, E = Ω = π/2, unit-sphere area π/2, radius-2 area 2π (`docs/reports/p02-geometry-report.md`).
- **Intersections** (full circles vs finite arcs are different operations):
  - `intersectCircles` (great or small): angular classification with pole separation ψ — meets iff |ρ₁ − ρ₂| ≤ ψ ≤ min(ρ₁ + ρ₂, 2π − ρ₁ − ρ₂); results `none` (`disjoint`/`concentric`), `tangent` (1 point, flagged ill), `crossing` (2 points), `coincident` (same circle, incl. (n, ρ) vs (−n, π − ρ)).
  - `intersectArcs`: candidate points ±normalize(n₁×n₂) kept only if on BOTH finite arcs (plane and parameter tolerance 1e-12); arcs on the same great circle return `overlap` sub-arcs (same or opposite direction) or touching points.
  - `intersectArcWithCircle`: full-circle points filtered to the arc; the arc's own great circle → whole-arc overlap.
- **Display rule**: sampled polylines (arcs, circles, guides) are display aids. No measurement is ever derived from samples, meshes or the camera; `core/coordinates/guides.ts` uses the geometry sampler and then the single EQJ → scene mapping.
- Deterministic demonstration: `npm run geometry:report` (writes `docs/reports/p02-geometry-report.md`; a unit test fails if the committed report drifts).

## 11a. Construction model (implemented in P03: `src/core/construction`)
- **Objects** with stable ids (`p1, a1, t1, g1, s1`; counters are part of the undo snapshot): point (EQJ unit vector, binding `inertial` — horizon binding arrives in P04), great-circle arc (from, to, optional guide point or plane normal), triangle (three point ids), great circle (two points [+ guide for antipodes] or a plane normal), small circle (pole point or pole direction + ρ). Only points carry directions; everything else references ids.
- **Measurements are never stored**: `evaluateConstruction` recomputes every object from its definition with the P02 core after every change, so values cannot go stale. Creation runs the same validation (invalid objects are not created; the reason is shown). An existing object that becomes invalid after an edit (e.g. a moved vertex makes the triangle collinear) is **kept, marked invalid with the error code/explanation, and shows no numbers**.
- **Deletion policy**: deleting an object also deletes everything that depends on it, transitively (arcs/triangles/circles using a deleted point as endpoint, vertex, guide or pole); deleting a shape never deletes its points. The UI states the number of dependents before deleting and reports it afterwards; the whole cascade is one undo step. No dangling reference can exist.
- **History**: immutable snapshots, Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z), limit 200; a whole point drag is one entry. Shortcuts are ignored while typing in any field and never use the Windows key, so OS shortcuts (PrintScreen, Win+Shift+S) are untouched.
- **Antipodal connections**: the arc and great-circle tools never pick a random plane; they ask for a guide point (or, for arcs, a numerically entered plane pole).
- **Display offset**: construction lines are drawn at radius 1.007 and triangle fills at 1.003 to avoid z-fighting — render-only; model directions stay unit vectors.
- **Picking** (`src/render/picking.ts`, unit-tested against Three's camera): orthographic ray–sphere intersection on the visible hemisphere by default; the far side only with the explicit "pick on the far side" option; constant pixel hit radii (points 10 px, lines 6 px), points take precedence. A press–release with < 5 px travel is a click (place/select); more is a drag (rotate the view, or move a point in the select tool). Clicks outside the silhouette or on panels never create objects. The clicked screen position becomes an EQJ direction through the single scene → EQJ mapping; it is user input, not a measurement.
- **Numeric input**: EQJ RA with an explicit unit (hours [0, 24) or degrees [0, 360)), Dec in degrees; Persian/Arabic digits accepted (`src/core/coordinates/eqjInput.ts`).

## 12. Visibility, picking and rendering conventions
- External view: orthographic camera, circular silhouette. With unit view direction `c` (centre → camera) a surface point `p` is on the front hemisphere iff `p·c > 0`; the limb is `p·c = 0`. Arcs/circles are split exactly at the limb: front solid, back dashed/faint.
- Click placement uses ray/sphere intersection on the visible hemisphere; far-side picking is an explicit action; a drag beyond a small pixel threshold rotates and never places a point; clicks on panels or outside the sphere create nothing.
- Scientific directions are stored without render offsets; slight outward offsets used against z-fighting exist only in render code.
- Background is `#ffffff` in every state, independent of simulated time, eclipse or lighting.

### 12.1 Scientific axes → display axes (implemented in P01)
Single contract, single place: `src/core/coordinates/displayAxes.ts` (pure, unit-tested; no Three.js import).

```
Display (Three.js scene, right-handed, Y up):   X_scene = x_eqj    Y_scene = z_eqj    Z_scene = −y_eqj
Inverse:                                        x_eqj = X_scene    y_eqj = −Z_scene   z_eqj = Y_scene
```
- It is a **proper rotation** (determinant +1): handedness and lengths are preserved, nothing is mirrored. Tests check: basis images, `ex × ey = ez` after mapping, exact round trip, no `-0`.
- North celestial pole = up on screen. Default camera on `+Z_scene` (EQJ RA 270°) looking at the origin from outside: `+X_scene` (RA 0h) is to the right, i.e. RA increases toward the right on the visible equator (east to the right, as on a globe seen from outside).
- Reference guides (equator, declination parallels, hour circles, EQJ axes) are **defined in EQJ** (`src/core/coordinates/guides.ts`) and converted once with this mapping; render code never invents axis flips.
- The inspector's "sphere point facing the camera" is derived from the camera direction through the inverse mapping and `eqjVectorToRaDec` (RA undefined exactly at the poles). It is a display readout, not a measurement.
- Camera: `yaw = 0, pitch = 0` puts the camera on `+Z_scene`; positive pitch moves the camera north; pitch is clamped to ±88° (no gimbal flip); `zoom ∈ [0.6, 6]` multiplies the orthographic frustum scale, which fits ±1.18 sphere radii into the smaller viewport dimension at zoom 1 (square pixels ⇒ round silhouette for any window shape).
- Front/back (limb) split in P01 is done with two clipping planes through the origin with normal ±`c` (`c` = unit vector from the sphere centre toward the camera): the front line is kept where `p·c ≥ 0`, the dashed back line where `p·c ≤ 0` — the same rule as §12 and exact at the limb, also for axis segments that extend beyond the sphere.
- Rendering rule retained: the scene never produces scientific values; scientific data flow only from `core`/adapters into the scene.

### 12.2 First-person observer view and field of view (implemented in P07)
Pure model: `src/core/view/skyCamera.ts` (no Three.js, unit-tested); display state: `src/state/skyViewStore.ts`; renderers: `src/render/ObserverScene.ts`, `src/render/firstPersonCamera.ts`, `src/render/FovLayer.ts`.

- **Frame**: the observer's existing horizontal basis ENU = (East, North, Up) from the adapter (`FrameContext.eqjToHorizontal`, §2.2). No other camera frame exists. The first-person scene's world axes are ENU (`displayAxes.ENU_TO_FIRST_PERSON`, identity, documented next to the EQJ contract).
- **Pointing** (A, h): azimuth from North toward East, geometric altitude (no refraction). Forward `f = (cos h sin A, cos h cos A, sin h)`; right `r = (cos A, −sin A, 0)`; up `u = (−sin h sin A, −sin h cos A, cos h)`. `(r, u, −f)` is a proper rotation (the OpenGL/Three.js camera convention): facing North, East is on the right hand, as seen from inside the sphere. No mirroring; the external sphere (seen from outside) shows the mirror image by geometry, not by a flip.
- **Zenith/nadir**: `r` and `u` are analytic in (A, h), so the basis is defined at h = ±90°. There A is the camera *heading* (the direction faced before tilting): at the zenith the top of the image is the opposite horizon direction (A + 180°), at the nadir the heading direction. A pointing derived from a vector at the zenith/nadir keeps the current heading (default North). Deterministic, no NaN; tested for continuity at 90° − 1e−7°.
- **Projection**: rectilinear perspective (gnomonic) from the observer — a pinhole camera at the centre of the sphere. Camera coordinates `(x, y, z) = (v·r, v·u, v·f)`, image plane `(x/z, y/z)`. Great circles are straight lines; seen from the centre, the chord between two curve samples projects onto the same image line as the great-circle arc, so sampled curves are exact in this view. The Three.js camera is configured from this model (`fov` = vertical FOV, `aspect`, orientation from `(r, u, −f)`) and is unit-tested to project every direction to the same pixel as the core (< 1e−6 px).
- **Rectangular FOV**: the user sets the full angle of one axis (horizontal or vertical, explicit, bounded to [1°, 120°]); the other follows the viewport aspect `a = width/height`: `tan(hFOV/2) = a · tan(vFOV/2)`. On resize the governing value stays fixed and the derived one is recomputed from the measured first-person viewport (the same aspect drives the frustum drawn on the sphere). Switching the governing axis keeps the visible region. Diagonal FOV `2·atan(√(tan²(hFOV/2) + tan²(vFOV/2)))` is a readout only.
- **Frustum inclusion**: `z > 0`, `|x| ≤ z·tan(hFOV/2)`, `|y| ≤ z·tan(vFOV/2)` (boundary inside; relative round-off tolerance 1e−12). Its sky trace on the external sphere is four great-circle arcs between the corner directions (each side is a plane through the observer) — **not a circular cap**.
- **Circular cone** (optional, separate): full angle θ ∈ [1°, 180°]; a direction is inside iff `angle(v, f) ≤ θ/2` (angle via `atan2(|v×f|, v·f)`). Its sky trace is the small circle of radius θ/2. A rectangle's corners lie outside a cone of the horizontal FOV; a cone of the diagonal FOV covers more than the rectangle (tested).
- **Horizon visibility is a separate question**: geometric altitude ≥ 0 for points; for Sun/Moon the same topocentric (refraction-aware, if enabled) flag as the sphere. The inclusion table reports rectangle, cone and horizon separately. Render near/far planes are never used as a visibility test; the ground is a translucent hemisphere drawn *over* the sky lines so below-horizon objects stay visible but faded. Body inclusion uses the centre direction (the disk radius is drawn exactly, not used for inclusion).
- **Same evaluated state in both views**: both views read the selected origin's adapter body directions, the same horizon flags, the same evaluated construction and the same traces (`src/ui/sceneModels.ts`). No eye is placed on the render sphere; parallax comes only from the adapter (topocentric vs geocentric products). If "geocentric" is selected, the first-person view shows geocentric directions too (labelled; an observer on Earth actually sees topocentric).
- **Camera ≠ science**: the sky camera lives in its own store; pointing, FOV, cone, swap and drag never change the observer, the UTC instant, playback or the construction (tested). Nothing scientific is read from the first-person scene.

### 12.3 Ideal gnomon and shadow (implemented in P08)
Pure model: `src/core/gnomon/shadow.ts`, `dailyTrace.ts`; state/scheduling: `gnomonStore.ts`, `gnomonTrace.ts`; workspace: `GnomonView.tsx`. An SVG ground view avoids a third WebGL context. The synchronized sphere remains mounted and visible.

- Vertical rod, top `(0,0,g)` on a horizontal local tangent plane; g > 0. ENU comes from the existing EQJ → ENU adapter. Always use the **topocentric** Sun, regardless of the sphere's selected origin/refraction option. The P05 Sun product includes light-time but no aberration; geometric here means unrefracted, not light-time-free.
- With normalized sunlight `s = (sE,sN,sU)`, for sU > 0 the shadow tip in metres is `(-g*sE/sU, -g*sN/sU, 0)`; length is `hypot(tipE,tipN) = g/tan(h)`. Bearing `atan2(tipE,tipN)` wraps N→E to [0°,360°). Calculations multiply before division to avoid unnecessary intermediate overflow for a small rod at extremely low altitude.
- sU < 0: `night`, no direct-Sun shadow. sU = 0: `horizon`, ideal length diverges and no finite tip is drawn. Unrepresentable positive-altitude length: `overflow`, explicitly classified. At exact zenith the length is zero; for horizontal Sun norm < 1e-12 the bearing is undefined (same pole threshold as P04); near-zenith tiny finite tips are retained.
- Rod/length units: m, cm, ft (international foot = 0.3048 m), converted at boundaries. Store height, tips, lengths and ground radius in metres. UI rod range 1e-6…1e6 m and drawing radius 1e-6…1e9 m; unit changes preserve physical values.
- The top-down ground has North up, East right. Shadow is blue, Sun horizontal direction amber, daily trace teal. The rod is marked as vertical at the origin; the elevation sketch is schematic with separate horizontal/vertical scales. A drawing radius clips the current tip radially and labels it; the numeric physical length is never clipped. Off-scale daily samples are omitted and segments split there as well as at horizon/night gaps; no artificial path along the drawing rim. Very long shadows are only an ideal planar approximation.
- Civil day = half-open UTC interval from the first existing local start of the selected date to the next civil date's start in the selected IANA zone. Midnight folds use the earlier occurrence, midnight gaps use the first existing instant, entirely skipped dates are rejected. Samples every 300000 elapsed milliseconds plus the last second inside the day. Tested: New York 23/25-hour days, Lord Howe 23.5-hour day, Tehran's historical midnight gap and Samoa's skipped day.
- Solar noon = upper meridian crossing, not civil 12:00, not sunrise, and not necessarily above the horizon. Astronomy Engine `SearchHourAngle` supplies an apparent-Sun seed; refine within ±120 s by bisecting the East component of the same no-aberration topocentric Sun used for shadows (bracket must be valid). Search within the selected civil interval; return all crossings (a long civil day can contain more than one). Equation of time is not computed/displayed in P08.
- Ideal exclusions: refraction, tilted rods/terrain, finite solar disk and penumbra. Sun-centre above/below horizon does not model the visibility of every part of the solar disk near sunrise/sunset. Samples are not exact sunrise/sunset contact solutions.
- Analytic injected sunlight (N/E/S/W at 45°, zenith, horizon, 0.1° altitude, night) is explicitly labelled. It changes only the ground experiment; the shared sky, UTC, observer and constructions stay live/unchanged. Hide the ephemeris daily path while the injected demo is selected.
- Export-ready contract **`sal.gnomon-trace.v1`** (`DailyShadowTrace`): `day { date, timeZone, startUtcMs, endUtcMs }`, provider `site { latitudeDeg, longitudeDeg, heightM }` (ellipsoidal height, east longitude), `heightM`, `stepMs`, model string `topocentric-sun-centre-geometric-parallel-rays`, `solarNoonUtcMs[]`, `samples[] { utcMs, sunEnu, shadow }`. `shadow` is a discriminated result: finite `{ tipM, lengthM, bearingDeg: number|null }`, night/horizon/overflow `{ kind }`. SI values and UTC instants are unrounded, no pixels/clipped tips; the complete contract is JSON-serializable. P11 can add file export without reading rendering buffers.

### 12.4 P09 — educational presets, event products and civil-clock analemmas
- Contract: `sal.preset`, numeric version **1**, bounded declarative JSON; full fields/limits and future named migration policy: `PRESET_SCHEMA.md`. Validate, derive frames/body context, materialize and evaluate before replacing the scene. Retain the first pre-experiment session checkpoint until explicit Restore; successive loads/resets cannot overwrite it. Loaded constructions are editable owned copies. Restore pauses playback. Recovery and edited preset copies are memory-only, not P11 project persistence.
- P–Z–S triangle: **P is the true north celestial pole of date in both hemispheres**, Z the geodetic zenith and S the chosen direction. The pole has a live `pole-of-date` binding resolved to EQJ by observer context; it is neither the fixed J2000 pole nor a fixed terrestrial Az/Alt snapshot. The zenith is horizon-bound. Of-date H/δ initialize inertial EQJ directions, not perpetually fixed H. Changing latitude/time re-evaluates bindings; explicitly rebinding the live pole freezes its current direction without moving it.
- West-positive hour angle H = LAST − RA (true equator/equinox of date). Minor sides: PZ = 90° − φ, ZS = 90° − h, PS = 90° − δ. Polar interior angle is **acos(cos H)**, unsigned 0°–180°, so it cannot distinguish east/west transit branches. `sin h = sin φ sin δ + cos φ cos δ cos H`. Readouts compare these closed forms with actual evaluated-vector distances. Transit, coincident/polar/antipodal vertices and zero-area cases are classified by the spherical-geometry policy; undefined interior angles are not fabricated.
- Ideal daily visibility uses altitude extrema from the same formula: circumpolar when the minimum is positive, never-rising when the maximum is negative, crossing when they straddle zero, tangent at zero. Use signs of φ and δ in **both** hemispheres; the north pole is below the southern horizon. Flat geometric horizon, fixed declination/no proper motion/refraction/terrain assumptions are stated. Equator and ±65° examples include δ = −60°, 0°, +60°.
- Event requests: positive **half-open UTC [start,end)** intervals, no more than **366 elapsed days**, inside `[1900-01-01,2101-01-01)`. Search at most one-day provider windows, advance after every found event, publish progress from the worker. Typed found/no-event/out-of-range/cancelled/error results; cancellation terminates work and stale generations cannot publish. Results retain the requested site/interval even if live observer settings change; Go to UTC changes the single shared instant.
- Seasons call installed Astronomy Engine 2.1.19 `SearchSunLongitude` for apparent **geocentric true ecliptic longitude of date** 0°, 90°, 180°, 270°. Preset year determines a search, never a copied annual date. Primary lunar phases call `SearchMoonPhase` for apparent geocentric Moon-minus-Sun ecliptic longitude 0°, 90°, 180°, 270°; this is not illuminated fraction.
- Sun/Moon rise/set calls `SearchRiseSet`: **upper limb**, finite provider body radius, standard **34′** refraction scaled by `Atmosphere(site.heightM)`, `metersAboveGround = 0`, hence no horizon dip. The existing site's **ellipsoidal height** affects observer position and is also used as an explicit **atmospheric altitude proxy**; no geoid conversion or measured weather/terrain is silently introduced. At high latitude no-event means no crossing in this finite interval, not a failed search or a permanently absent event. These apparent/limb contact products differ from the geometric no-aberration Sun/Moon directions plotted in P05 and used by the ideal P08 gnomon. Changing the sphere refraction checkbox does not change the event definition.
- Analemma: one sample per **proleptic Gregorian civil date**, selected year 1900–2100, hour/minute and **IANA zone**, at clock seconds 0. Convert every date separately with actual runtime ICU historical timezone rules. Ambiguous clocks choose the earlier occurrence (`earlier-fold`); nonexistent clocks/entire skipped dates have null UTC/angles (`skipped-gap`). Preserve offset seconds and break paths at gaps and offset changes. Tehran 2022 has +03:30/+04:30; 2023 has +03:30. Fixed civil clock differs from fixed UTC and apparent solar time.
- Annual positions are the same **geometric topocentric Sun** as P05/P08, displayed as ENU Az/Alt and true-of-date δ / west-positive H. Request site/clock/year/zone accompanies raw UTC/degrees, never inferred from SVG pixels. Undefined azimuth/hour angle stays null. This is an educational ephemeris, not a precision observed photograph or an explicit equation-of-time computation; orbital eccentricity/obliquity and civil-offset jumps influence the shape.
- Evidence: analytic geometry/altitude/timezone assertions are distinguished from provider internal consistency. Eight independent USNO minute-rounded 2026 event references pass a predeclared 120 s bound (30 s rounding + 90 s model allowance), largest measured difference 62.731 s; see `reports/p09-events-report.md`. No new independent rise/set or analemma position reference is claimed. Existing P04/P05 independent fixtures still pass. Screenshots only verify layout.

## 13. Eclipse events and educational geometry (P10)

### 13.1 Audited provider products

Installed `astronomy-engine@2.1.19` declarations **and implementation** were read in P10. Only the adapter imports provider APIs. `SearchGlobalSolarEclipse(start)` supplies a partial/annular/total occurrence and peak, optional central coordinates/obscuration, **no global solar contacts**; its peak is closest shadow-axis approach to Earth's centre, not every site's maximum. The API does not distinguish a hybrid kind. `SearchLunarEclipse(start)` supplies penumbral/partial/total, global peak and half-phase durations `sd_penum/sd_partial/sd_total` **in minutes**. Compute phase contacts with `peak.AddDays(±duration/1440)`, omitting zero/absent durations rather than creating zero timestamps. P1/P4 are penumbral; U1/U4 partial umbral; U2/U3 total umbral. Maximum is separate from a contact.

`SearchLocalSolarEclipse(start, Observer)` supplies C1/C4, optional C2/C3 and local maximum with **normally refracted Sun-centre altitude**. Contrary to the declaration's suggestion of theoretical night-time events, the installed implementation skips an event unless C1 or C4 has positive solar altitude. It can therefore return a later eclipse years beyond the requested occurrence. Accept local metadata only when its peak is within **18 h** of the selected global peak; otherwise return `no-visible-local-event` with no kind, obscuration or invented contacts. This status combines outside-alignment and completely night-time cases; the API cannot distinguish them here. Partial phases never acquire fake C2/C3. A negative altitude in a returned contact marks that phase below horizon, not an absent phase or failed calculation.

Provider `AstroTime.date` is UT treated as UTC by the application; ΔT = TT−UT is recorded from `tt−ut` but never subtracted from an already-UT Date. Independent NASA TD/TT/TDT inputs are converted using **that source's** ΔT; source clocks/rounding are retained. DUT1 is omitted (<0.9 s); do not claim observed UTC precision. Predeclared historical acceptance bounds: **120 s global peak / 180 s phase or local-maximum time**, independent of P05 positional arcseconds. These are model/source comparison tolerances, not guaranteed errors. See `reports/p10-eclipse-report.md` for actual deviations.

### 13.2 Local visibility, cancellation and shared state

Local records include geodetic site/ellipsoidal height, original occurrence, UTC and both geometric topocentric Sun/Moon-centre altitudes. Solar visibility separately uses the provider's refracted Sun-centre altitude; lunar visibility uses the **geometric topocentric Moon centre ≥0°** against a flat horizon. Preserve above/below for each available phase and all/some/none-above summary; no terrain, weather, horizon dip or measured atmospheric visibility. Lunar contacts remain global even when all are below the local horizon.

Finder intervals are finite half-open `[start,end)`, positive and ≤366 days, within 1900–2100. Provider eclipse APIs have no end parameter, so a bundled worker limits published peaks and scan calls (at most eight per annual request), plus **30 s wall-clock timeout** and hard Worker termination. A provider internal search is not promised to stop at the requested end. No-event, out-of-range, cancellation, missing local visibility and failure remain distinct. Independent finder/local job generations discard stale replies. Every observer edit cancels/hides old local metadata and recalculates; UTC stepping/timeline uses the single observer store. Map selects the observer; FOV uses current geometric pointing. Selection changes UTC to the occurrence; preset auto-selection preserves its explicit historical seed until a contact is chosen.

### 13.3 Physical drawings, correction flags and limits

All simultaneous P10 sphere/local disks/shadow geometry share one UTC/site/body snapshot and physical radii. The P10 sphere temporarily displays **topocentric geometric** P05 products (Sun light-time, Moon geometric, no aberration/refraction), without overwriting saved origin/refraction preferences. Incompatible-origin traces are suppressed. Local disks use actual angular radii and observer-specific EQJ directions, one angular-equidistant tangent scale with common zoom; position angle at the antipode is undefined and a deterministic east choice preserves separation. Cosmetic sphere marker sizes never determine disk overlap or event kind.

The provider event solver instead uses an aberrated/light-time Sun and its eclipse shadow model. These product differences are explicitly labeled; even a grazing disk boundary cannot reclassify the provider event. Lunar display projects Earth's umbra/penumbra at the Moon, rather than overlapping the visible Sun and Moon. The educational cross-section uses similar triangles in km: `ru = Ro − x(Rsun−Ro)/D`, `rp = Ro + x(Rsun+Ro)/D`, with positive downstream axial distance `x`; negative `ru` is antumbra beyond the cone tip. Earth effective eclipse radius = mean **6371 + 88 km** atmospheric enlargement, matching the installed shadow model. Diagrams state that body sizes/distances are not drawn to scale; a target on the sunward side is shown there, without a downstream shadow. No Earth-surface intersection/path solver is implied.

Obscuration is the provider's **area fraction** (solar at local maximum; lunar Moon area inside umbra at global peak), not covered diameter/magnitude, which is not displayed. Brown lunar coverage color is cosmetic, with no validated atmospheric transmission/brightness/Danjon-color interpolation. Smooth limbs, no lunar mountains, corona, terrain or observational accuracy guarantee. Independent regional NASA coverage supports visible New York/nonvisible Tehran cases; exact local altitudes/all-contact visibility are provider calculations, not independent measured altitude references. **Exact global totality paths remain deferred** to a separately validated Besselian/path substage. All backgrounds remain white; the sphere stays visible.

## 15. Change control

P13 boundary: explicit one-way UTCms→JD(utcMs/86400000+2440587.5), rate0 JD/s; geodetic latitude/east longitude degrees; MSL H or H=h−N, rounded integer metres; ENU(E,N,U)→South/East/Up(−N,E,U), geometric setter/no refraction. Scalar FOV not rectangular/projection equivalence. No timezone/roll/zenith heading/constructions/corrections/projects sent. Companion Sun/Moon invokes its own products. Live readbacks/screenshots do not independently validate astronomy or change existing tolerances. See STELLARIUM_COMPANION/ADR-0013.
Any change to a convention here (frame, sign, unit, tolerance, supported range) requires: an entry in `docs/PROGRESS.md`, a new/updated test, and — for architecture-level changes — an ADR.

## 14. Persisted inputs and reproducible experiment outputs (P11)

`sal.project` v1 stores EQJ/ENU-bound definitions, link/snapshot provenance, observer height datum/UTC/IANA zone and scientific/view settings, not derived caches. Validate then recompute on open; reset undo and keep playback paused. See `PROJECT_SCHEMA.md` for the exact contract and limitations. First pre-preset scene and submitted request sites are preserved separately from current observer inputs.

An export pauses playback, waits for pending calculations and freezes editing. JSON/CSV/Markdown/PNG use one owned snapshot; snapshot UTC differs from export UTC. CSV numeric values are raw doubles, not rounded labels/pixels. Every scalar row states quantity/unit/frame/origin/time; RA is degrees and decimal hours (15 deg/h), angular geometry radians, unit-sphere area steradians, physical lengths/areas explicitly scaled. Null/invalid/night/undefined products are not replaced by zero. ENU vector components are dimensionless; ideal shadow tips/heights are metres. Gnomon day boundaries/cadence and both request/current sites are retained.

Geometric construction/body/gnomon products remain distinct from apparent event/refraction/eclipse solver products (§12–13). Image appearance supplies no new scientific uncertainty bound. Existing independently matched fixtures keep their original tolerances. Same-runtime export re-evaluation is deterministic; cross-V8 last-digit transcendental differences are tested within 1e-12 scaled roundoff, without rounding the exported data. This is numerical reproduction, not an independent ephemeris reference.

The semantic Markdown report provides methods, assumptions, numerical results, limitations, sources and companion links without depending on image ingestion. No automatic GraphRAG image/CSV comprehension is claimed. UTF-8/decimal-dot CSV quotes text and guards formula-like user strings while preserving negative numeric values. Projects/logs/reports include no environment credentials; strict schema/credential-pattern guards reject common pasted secrets.

## 16. Olympiad Extensions (Stage P17)

Pure, zero-provider core modules under `src/core/` extend the laboratory with canonical IOAA / Spherical Astronomy formulas while preserving every convention above (radians internally, degrees at boundaries, Azimuth 0° = True North clockwise N → E, West-positive hour angle `H = LST − α`, East-positive longitude, refraction off by default for geometry/gnomon):

1. **Equation of Time (`src/core/time/equationOfTime.ts` + `solarEquationOfTime` in `src/adapters/astronomyEngine.ts`):**
   - Sign convention: **`EoT = AST − MST = (L₀ − α_sun) · 4 min/deg`** (positive = apparent Sun / sundial ahead of mean clock).
   - Provider-backed route pairs Meeus Eq. (28.2) geometric mean longitude `L₀(JD_UT)` with `astronomy-engine`'s apparent geocentric Sun RA of date (`ofdate = true`, `aberration = true`); residual nutation in longitude `Δψ cos ε` is ~0.07 s.
   - Analytic decomposition route (`analyticEquationOfTime`) separates the first-order orbital eccentricity term `−2e sin(M) · (720/π)` (perihelion `d₀ = 3`, `e = 0.0167086`) from the obliquity term `+tan²(ε/2) sin(2L) · (720/π)` (vernal equinox `d₀ = 79`, `ε = 23.439291°`, `Y = 365.2422 d`) for educational plotting and "what-if" `(ε, e)` exploration.

2. **Diurnal Arc, Rise/Set Azimuth & Twilight (`src/core/coordinates/diurnal.ts`):**
   - Explicit altitude thresholds `HORIZON_THRESHOLDS_DEG`: `0°` geometric, `−50′` (`−0.833333°`) apparent sunrise/sunset, `−6°` civil, `−12°` nautical, `−18°` astronomical twilight.
   - Regimes: `circumpolar` (always strictly above `h₀`, `H₀ = 180°`, 24 h), `never_rises` (always at/below `h₀`, `H₀ = 0°`, 0 h), and `normal` (`cos H₀ = (sin h₀ − sin φ sin δ) / (cos φ cos δ)`, `duration = 2 H₀ / 15 h`).
   - Rising/setting azimuth: `cos A_rise = (sin δ − sin φ sin h₀) / (cos φ cos h₀)` with `A_rise ∈ [0°, 180°]` and `A_set = 360° − A_rise` (N → E; `null` when no crossing exists).
   - Meridian culminations: `h_upper = 90° − |φ − δ|`, `h_lower = |φ + δ| − 90°`, and `meridianSide` (`'north'` when `δ > φ`, `'south'` when `δ < φ`, `'zenith'` when `|δ − φ| < 1e-12`).

3. **Parallactic Angle & Horizon Dip (`src/core/coordinates/observational.ts`):**
   - Parallactic angle `q ∈ (−π, π]` at object `X` in `P–Z–X` uses the pole-safe multiplied form `atan2(sin H cos φ, sin φ cos δ − cos φ sin δ cos H)` (equivalent to `tan q = sin H / (tan φ cos δ − sin δ cos H)` since `cos φ ≥ 0` on `[−π/2, π/2]`). Positive West of meridian, negative East, `0°` South of zenith at upper culmination, `180°` North of zenith; returns `null` at zenith/nadir or celestial pole degeneracy.
   - Horizon dip uses conventional mean Earth radius `R_E = 6,371,000 m`: `θ_geom = acos(R_E / (R_E + h))` and approximate terrestrial-refracted dip `θ_refr ≈ 0.92 · θ_geom` (`k ≈ 0.08`, explicitly distinct from `astronomy-engine` sky Saemundsson refraction).

4. **Shadow-Tip Conics, Horizontal Sundial & Inverse Gnomon (`src/core/gnomon/sundial.ts`):**
   - Geometric cone-plane locus on a flat horizontal tangent plane (`ε = 1e-4°` tolerance): `|δ| ≈ 0° → straight_line`, `|φ| ≈ 90° → circle`, `|φ| + |δ| < 90° → hyperbola`, `|φ| + |δ| ≈ 90° → parabola`, `|φ| + |δ| > 90° → ellipse`. Note: polar winter (`φ·δ < 0`) is still classified geometrically even though the Sun stays below the horizon.
   - Horizontal sundial hour lines: `tan X = sin φ · tan H` for `H ∈ [−6h, +6h]`.
   - Inverse gnomon solver recovers geometric topocentric `(h, A)` from `(d, L, A_s)` via `h = atan2(d, L)` and `A = (A_s + 180°) mod 360°` (`null` azimuth when `L = 0`).

## 17. Course Companion Extensions: Area, Rates, Almucantar, Precession, Geodesics (Stage P24)

Five pure core modules under `src/core/` support Sessions 16–20 (`src/core/lessons/course-sessions-5-20.json`, `sal.course.v1`) while maintaining all conventions above:

1. **Spherical Area & Excess (`src/core/geometry/sphericalArea.ts`):**
   - Girard's theorem: `E = A + B + C − π` (radians; convex triangles require `0 < E < 2π`).
   - L'Huilier's theorem: `tan(E/4) = √(tan(s/2)·tan((s−a)/2)·tan((s−b)/2)·tan((s−c)/2))` with `s = (a+b+c)/2`.
   - Areas scale as `R²`: triangle `E·R²` (steradians for `R = 1`; `1 sr = (180/π)² deg²`), lune `2α·R²`, cap `2πR²(1 − cos θ)`.

2. **Horizontal Rates of Change (`src/core/coordinates/rates.ts`):**
   - Sidereal angular rate `ω_sid = 2π / 86164.0905 rad/s ≈ 7.2921159e-5 rad/s`.
   - Under `A = 0°` True North clockwise `N → E` and West-positive `H`:
     - `dh/dt = +cos(φ)·sin(A)·ω_sid` (positive rising in East `A = 90°`, negative setting in West `A = 270°`, zero on meridian).
     - `dA/dt = (sin(φ) − cos(φ)·tan(h)·cos(A))·ω_sid` (`null` at zenith/nadir where `|cos h| < 1e-12`; positive at southern upper culmination `A = 180°`).
   - *(Note: supersedes the minus-sign typo in the staged display string of Session 17's `keyFormula`.)*

3. **Almucantar & Equal-Azimuth (`src/core/coordinates/almucantar.ts`):**
   - Samples the constant-altitude small circle `h = altDeg` directly in ENU (`[cos h sin A, cos h cos A, sin h]`).
   - Delegates crossing regimes, semi-hour angles `±H`, and East/West azimuths directly to `diurnalArc`.

4. **Long-Epoch Precession Cone (`src/core/coordinates/precession.ts`):**
   - Educational constant-obliquity model (`ε = 23.439291°`, `T = 25,772 yr`, epoch clamped `[−13000, +15000]`).
   - Rotates J2000 NCP `(0, 0, 1)` around the J2000 North Ecliptic Pole (`RA = 270°`, `Dec = 66.560709°`) by `θ = −2π(year − 2000)/25772` (retrograde along the ecliptic) and identifies the closest historical pole star (Thuban, Kochab, Polaris, Errai, Alderamin, Deneb, Vega) by J2000 angular proximity.

5. **Great-Circle Shortest Path & Vertex (`src/core/geodesy/greatCirclePath.ts`):**
   - Spherical Earth geodesic model (`R = 6,371 km`, distinct from the WGS84 ellipsoidal datum used for observer site coordinates).
   - Computes angular distance (Haversine `atan2`), surface distance `distRad·R`, initial bearing (`0° = North`, clockwise `N → E`), midpoint, singularity-free vertex (maximum latitude along the great circle via pole-normal projection, equivalent to Clairaut's `cos φ_max = |cos φ₁ sin A₁|`), and constant-latitude parallel comparison (`|Δφ| ≤ 0.05°`, enabling Tehran `35.69°N` ↔ Tokyo `35.68°N`).
   - `sampleGreatCirclePath` splits polylines cleanly at the `±180°` antimeridian for plate carrée SVG rendering.
