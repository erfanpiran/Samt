---
type: astronomy-experiment
project: spherical-astronomy-lab
experiment_id: 32264ae7-0f4e-4d73-9c9a-52f20e99bc94
domain: spherical-astronomy
timestamp_utc: "2026-10-05T02:20:00.879Z"
snapshot_utc: "2026-03-20T12:02:35.160Z"
software_version: "0.1.3"
status: educational-recomputed
---

# Octant triangle

## Objective

Measure curvature on a unit sphere.

انحنای کرهٔ واحد را اندازه بگیرید.

## Inputs

Scientific snapshot: **2026-03-20T12:02:35.160Z**, local **2026-03-20 15:32:35 +03:30** (Asia/Tehran). Export time: 2026-10-05T02:20:00.879Z. Selected view: sphere. PNG scope: scientific-view. Playback is paused at capture and remains paused; imported projects open paused. 8 construction objects retain their IDs, references and binding types.

Observer: latitude 35.6892 deg, east longitude 51.389 deg; entered elevation 1190 m (ellipsoid), geoid N=0 m; provider ellipsoidal height 1190 m. MSL uses h=H+N. Zone rules are the installed ICU IANA rules.

Displayed origin: topocentric; display refraction: false; body/geometry calculations are geometric with no aberration. Camera and FOV inputs, presets, event request sites/intervals and snapshot provenance are in the linked reopenable JSON. Live body points recompute at snapshot UTC; inertial snapshots preserve their recorded vector, origin, creation UTC, site and distance. FOV uses stored aspect 1.6; a resized viewport measures its own aspect after reopening. Gnomon: height 1 m, drawing radius 5 m, analytic demo off, civil trace 2026-03-20 (24 h).

## Methods

Astronomy Engine **2.1.19**, software **0.1.3**. Recompute pure geometry from definitions and resolve bindings with observer/time matrices, not GPU meshes or rounded labels. EQJ is mean equator/equinox J2000; ecliptic is mean J2000; Galactic uses IAU 1958 on FK5 J2000. ENU azimuth increases North toward East. Angles use radians internally, degrees in coordinate rows; RA also has decimal hours (15 degrees per hour). Null means undefined, not zero. CSV values retain JavaScript double precision; each row has its UTC, frame, origin and unit.

## Assumptions

Gnomon uses a vertical rod, horizontal tangent plane and geometric topocentric Sun-centre parallel rays, no weather/terrain/refraction. Daily trace uses five-minute samples plus the last second of the actual civil day; analytic demos affect only the current shadow. Body traces use the saved origin and trace cadence. Rise/set events instead use apparent upper-limb standard refraction; phase/season events use apparent geocentric longitude. Analemma uses geometric topocentric Sun, true-of-date declination and west-positive hour angle, with DST gaps/folds retained. Eclipse classification/contacts come from the provider solver, separately from educational disk/cone geometry; global solar occurrence differs from local circumstances. Missing night-time local contacts stay absent.

## Results

| Object | Quantity | Value | Unit |
| --- | --- | ---: | --- |
| a1 (a1) | arc.start[0] | 1 | 1 |
| a1 (a1) | arc.start[1] | 0 | 1 |
| a1 (a1) | arc.start[2] | 0 | 1 |
| a1 (a1) | arc.end[0] | 0 | 1 |
| a1 (a1) | arc.end[1] | 1 | 1 |
| a1 (a1) | arc.end[2] | 0 | 1 |
| a1 (a1) | arc.origin[0] | 1 | 1 |
| a1 (a1) | arc.origin[1] | 0 | 1 |
| a1 (a1) | arc.origin[2] | 0 | 1 |
| a1 (a1) | arc.tangent[0] | 0 | 1 |
| a1 (a1) | arc.tangent[1] | 1 | 1 |
| a1 (a1) | arc.tangent[2] | 0 | 1 |
| a1 (a1) | arc.length | 1.5707963267948966 | rad |
| a1 (a1) | arc.startResidual | 0 | rad |
| a1 (a1) | arc.endResidual | 6.123233995736766e-17 | rad |
| a2 (a2) | arc.start[0] | 0 | 1 |
| a2 (a2) | arc.start[1] | 1 | 1 |
| a2 (a2) | arc.start[2] | 0 | 1 |
| a2 (a2) | arc.end[0] | 0 | 1 |
| a2 (a2) | arc.end[1] | 0 | 1 |
| a2 (a2) | arc.end[2] | 1 | 1 |
| a2 (a2) | arc.origin[0] | 0 | 1 |
| a2 (a2) | arc.origin[1] | 1 | 1 |
| a2 (a2) | arc.origin[2] | 0 | 1 |
| a2 (a2) | arc.tangent[0] | 0 | 1 |
| a2 (a2) | arc.tangent[1] | 0 | 1 |
| a2 (a2) | arc.tangent[2] | 1 | 1 |
| a2 (a2) | arc.length | 1.5707963267948966 | rad |
| a2 (a2) | arc.startResidual | 0 | rad |
| a2 (a2) | arc.endResidual | 6.123233995736766e-17 | rad |
| a3 (a3) | arc.start[0] | 0 | 1 |
| a3 (a3) | arc.start[1] | 0 | 1 |
| a3 (a3) | arc.start[2] | 1 | 1 |
| a3 (a3) | arc.end[0] | 1 | 1 |
| a3 (a3) | arc.end[1] | 0 | 1 |
| a3 (a3) | arc.end[2] | 0 | 1 |
| a3 (a3) | arc.origin[0] | 0 | 1 |
| a3 (a3) | arc.origin[1] | 0 | 1 |
| a3 (a3) | arc.origin[2] | 1 | 1 |
| a3 (a3) | arc.tangent[0] | 1 | 1 |
| a3 (a3) | arc.tangent[1] | 0 | 1 |
| a3 (a3) | arc.tangent[2] | 0 | 1 |
| a3 (a3) | arc.length | 1.5707963267948966 | rad |
| a3 (a3) | arc.startResidual | 0 | rad |
| a3 (a3) | arc.endResidual | 6.123233995736766e-17 | rad |
| t1 (t1) | triangle.sides[0] | 1.5707963267948966 | rad |
| t1 (t1) | triangle.sides[1] | 1.5707963267948966 | rad |
| t1 (t1) | triangle.sides[2] | 1.5707963267948966 | rad |
| t1 (t1) | triangle.angles[0] | 1.5707963267948966 | rad |
| t1 (t1) | triangle.angles[1] | 1.5707963267948966 | rad |
| t1 (t1) | triangle.angles[2] | 1.5707963267948966 | rad |
| t1 (t1) | triangle.angleSum | 4.71238898038469 | rad |
| t1 (t1) | triangle.solidAngle | 1.5707963267948966 | sr |
| t1 (t1) | triangle.excessFromAngles | 1.5707963267948966 | rad |
| t1 (t1) | triangle.excessDiscrepancy | 0 | rad |
| t1 (t1) | triangle.perimeter | 4.71238898038469 | rad |
| t1 (t1) | triangle.collinearitySine | 0.4999999999999999 | 1 |
| t1 (t1) | triangle.tripleProduct | 1 | 1 |

289 raw gnomon trace samples; 0 body trace directions. 2483 typed measurement rows in the CSV. Current shadow: {"kind":"finite","tipM":[1.4776036188801769,0.720099527130906,0],"lengthM":1.6437322724525274,"bearingDeg":64.01804292534501}.

No event/analemma request was selected.

No eclipse occurrence was selected.

## Limitations

Educational model; this export creates no new independently measured uncertainty bound. Existing P04/P05 coordinate/body fixtures, P09 event references and P10 eclipse references have their own matched products and tolerances; provider consistency is not an independent reference. No exact totality path, terrain horizon or validated lunar brightness model. Screenshot verifies appearance only. A text knowledge pipeline can ingest this explanation and tables; images/raw CSV are companions and are not automatically understood by GraphRAG.

## Sources

- [Astronomy Engine source and product documentation](https://github.com/cosinekitty/astronomy) (2.1.19).
- Repository SCIENCE_CONVENTIONS sections 2, 12, 13, 14 and P04–P10 validation reports document conventions and evidence.
- Rob Johnson: Spherical Trigonometry (UCLA-hosted): https://math.ucla.edu/~robjohn/math/spheretrig.pdf
- Astronomy Engine: model and API: https://github.com/cosinekitty/astronomy

## Linked output files

- [Reopenable scientific inputs](experiment.sal.json)
- [Raw measurements and traces](measurements.csv)
- [White-background companion PNG](view.png)

CSV policy: UTF-8, decimal point, CRLF, quoted text with doubled quotes. User text beginning with whitespace/control or = + - @ receives an apostrophe guard; negative numeric scientific values remain numeric. No remote assets are fetched on load.

P14 acceptance annotation: this report was explicitly published and re-published with the same experiment identity. Upload alone does not demonstrate n8n synchronization or GraphRAG indexing.
