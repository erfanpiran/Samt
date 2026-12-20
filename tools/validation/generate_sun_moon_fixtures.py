#!/usr/bin/env python3
"""Independent Sun/Moon reference samples for P05 (validation tooling; never shipped).

Source of truth: JPL planetary/lunar ephemeris DE421 evaluated with Skyfield 1.55 (MIT), taken OFFLINE from the pinned
PyPI package skyfield-data 7.0.0 (MIT); Earth orientation (UT1 − UTC) and leap seconds from the IERS finals2000A.all
file in the pinned PyPI package astropy-iers-data 0.2026.9.28.0.59.37 (BSD-3-Clause; IERS data measured until
2026-09-17, predictions after). skyfield-data's own finals file stops measuring on 2025-08-21, so it is NOT used.
Direct access to JPL (ssd.jpl.nasa.gov, naif.jpl.nasa.gov) and IERS (datacenter.iers.org, maia.usno.navy.mil) was
blocked by the session proxy. Files are identified by SHA-256 in the output, and every sample records whether its
UT1 is an IERS measurement or prediction. Nothing here uses astronomy-engine (the provider under test).

Products are MATCHED to what the app computes (see src/adapters/astronomyEngine.ts):
* Sun: astrometric = light-time corrected, NO aberration, NO gravitational deflection (Skyfield `observe()`).
* Moon: geometric = instantaneous, no light-time (Skyfield `moon.at(t) - observer.at(t)`), like the provider's GeoMoon.
* Geocentric origin = Earth's centre; topocentric origin = WGS84 point (geodetic latitude, east longitude, height in
  metres above the ellipsoid. These fixture heights are explicitly ellipsoidal; the implemented P06 observer
  converts an entered MSL height H using the user-supplied geoid N, h = H + N, before calling the provider).
* Axes: Skyfield returns ICRS (GCRS) axes; they are rotated to the mean J2000 dynamical frame (the provider's EQJ)
  with the ERFA frame-bias matrix (bp06 rb) so that the ~0.02″ frame bias is not counted as an error.
* Horizontal: geometric altitude/azimuth (no refraction) from Skyfield's WGS84 frame at the sample time, with the
  REAL UT1 from finals2000A (DUT1 is part of the measured app error because the provider uses UT1 = UTC) and no
  polar motion.
* Time: samples from 1972 to the end of the IERS predictions are given in UTC (leap seconds). Samples before 1972
  and beyond the IERS predictions are given in UT1 (`timeScale` = "UT1"), because UTC with leap seconds does not
  exist then / UTC − UT1 cannot be known then; the app receives the same timestamp as its UT.
For information only (NOT an expected value) each body also carries the separation between its astrometric/geometric
direction and Skyfield's apparent direction (aberration + deflection), to show the size of the corrections the app
does not apply.

Usage (separate venv):
    python -m venv .venv-sky
    .venv-sky/bin/pip install skyfield==1.55 skyfield-data==7.0.0 jplephem==2.24 numpy==2.1.3 pyerfa==2.0.1.5 \
        astropy-iers-data==0.2026.9.28.0.59.37
    .venv-sky/bin/python tools/validation/generate_sun_moon_fixtures.py > tests/fixtures/sun-moon-references.json
"""

from __future__ import annotations

import hashlib
import json
import os
import platform
import shutil
import sys
import tempfile
from datetime import date, datetime, timedelta, timezone

import astropy_iers_data
import erfa
import jplephem
import numpy as np
import skyfield
import skyfield_data
from skyfield.api import Loader, wgs84

AU_KM = 149597870.700

# (name, time scale, Y, M, D, h, m, s, latitude, east longitude, height m)
SAMPLES = [
    ("Greenwich 1901 summer morning", "UT1", 1901, 6, 15, 6, 0, 0, 51.4769, -0.0005, 46),
    ("Quito 1987 midday (equator, high altitude)", "UTC", 1987, 11, 3, 17, 0, 0, -0.1807, -78.4678, 2850),
    ("Greenwich J2000.0", "UTC", 2000, 1, 1, 12, 0, 0, 51.4769, -0.0005, 46),
    ("Tehran 2012 night", "UTC", 2012, 6, 5, 22, 0, 0, 35.6892, 51.389, 1190),
    ("Nashville 2017-08-21 eclipse afternoon", "UTC", 2017, 8, 21, 19, 27, 0, 36.1627, -86.7816, 160),
    ("Tehran 2021-07-01 (Iran DST) morning", "UTC", 2021, 7, 1, 7, 30, 0, 35.6892, 51.389, 1190),
    ("Mazatlan 2024-04-08 eclipse", "UTC", 2024, 4, 8, 18, 18, 0, 23.2494, -106.4111, 10),
    ("Tehran 2025-03-20 evening", "UTC", 2025, 3, 20, 18, 30, 0, 35.6892, 51.389, 1190),
    ("Tromso 2025-12-21 polar night", "UTC", 2025, 12, 21, 11, 0, 0, 69.6492, 18.9553, 10),
    ("McMurdo 2026-06-21 polar night", "UTC", 2026, 6, 21, 0, 0, 0, -77.846, 166.676, 10),
    ("Cape Town 2026-10-03 morning", "UTC", 2026, 10, 3, 7, 0, 0, -33.9249, 18.4241, 10),
    # Beyond the IERS predictions UTC − UT1 is unknowable (future leap seconds are not announced, and their abolition
    # by 2035 has been decided), so this sample is given in UT1 — the app receives the same timestamp as its UT.
    ("Sydney 2049-09-01 (late range, UT1)", "UT1", 2049, 9, 1, 2, 0, 0, -33.8688, 151.2093, 40),
]


def sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def unit(v: np.ndarray) -> list[float]:
    return [float(x) for x in v / np.linalg.norm(v)]


def sep_arcsec(a: np.ndarray, b: np.ndarray) -> float:
    a = a / np.linalg.norm(a)
    b = b / np.linalg.norm(b)
    return float(np.degrees(np.arctan2(np.linalg.norm(np.cross(a, b)), np.dot(a, b))) * 3600)


def ut1_flags(finals_path: str) -> dict[date, str]:
    """IERS finals2000A column 58: 'I' = measured (IERS), 'P' = predicted."""
    flags: dict[date, str] = {}
    with open(finals_path) as f:
        for line in f:
            if len(line) >= 68 and line[7:15].strip() and line[58:68].strip():
                flags[date(1858, 11, 17) + timedelta(days=int(float(line[7:15])))] = line[57]
    return flags


def main() -> None:
    sky_dir = skyfield_data.get_skyfield_data_path()
    finals = astropy_iers_data.IERS_A_FILE
    data_dir = tempfile.mkdtemp(prefix="sal-sky-")
    shutil.copy(os.path.join(sky_dir, "de421.bsp"), data_dir)
    shutil.copy(finals, os.path.join(data_dir, "finals2000A.all"))
    flags = ut1_flags(finals)
    load = Loader(data_dir, verbose=False)
    ts = load.timescale(builtin=False)  # leap seconds + UT1 from the astropy-iers-data finals2000A.all
    eph = load("de421.bsp")
    earth, sun, moon = eph["earth"], eph["sun"], eph["moon"]
    rb, _rp, _rbp = erfa.bp06(2451545.0, 0.0)  # ICRS -> mean J2000 dynamical (frame bias), epoch-independent

    samples = []
    for name, scale, y, mo, d, h, mi, s, lat, lon, height in SAMPLES:
        t = ts.utc(y, mo, d, h, mi, s) if scale == "UTC" else ts.ut1(y, mo, d, h, mi, s)
        topos = wgs84.latlon(lat, lon, elevation_m=height)
        observer = earth + topos
        rot = topos.rotation_at(t)  # ICRS -> local (x north, y east, z up), real UT1, no polar motion
        stamp = datetime(y, mo, d, h, mi, s, tzinfo=timezone.utc)
        bodies = {}
        for body_name, target in (("sun", sun), ("moon", moon)):
            entry = {}
            for origin, obs in (("geocentric", earth), ("topocentric", observer)):
                obs_at = obs.at(t)
                if body_name == "sun":
                    astrometric = obs_at.observe(target)
                    icrs = astrometric.position.au
                    apparent = astrometric.apparent().position.au
                else:
                    icrs = target.at(t).position.au - obs_at.position.au
                    apparent = obs_at.observe(target).apparent().position.au
                eqj = rb @ icrs
                row = {
                    "eqj": unit(eqj),
                    "distanceKm": float(np.linalg.norm(icrs) * AU_KM),
                    "apparentMinusThisArcsec": sep_arcsec(apparent, icrs),
                }
                if origin == "topocentric":
                    w = rot @ icrs
                    row["altitudeDeg"] = float(np.degrees(np.arcsin(w[2] / np.linalg.norm(w))))
                    row["azimuthDeg"] = float(np.degrees(np.arctan2(w[1], w[0])) % 360.0)
                entry[origin] = row
            bodies[body_name] = entry
        samples.append(
            {
                "name": name,
                "timeScale": scale,
                "timestamp": stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
                "timestampMs": int(stamp.timestamp() * 1000),
                "latitudeDeg": lat,
                "longitudeEastDeg": lon,
                "heightM": height,
                "ttMinusUt1Seconds": float(t.delta_t),
                "ut1MinusUtcSeconds": float(t.dut1) if scale == "UTC" else None,
                "ut1Source": {"I": "IERS measured", "P": "IERS prediction"}.get(flags.get(stamp.date(), ""), "Skyfield long-term model (outside the IERS table)"),
                "sunAltitudeState": "day" if bodies["sun"]["topocentric"]["altitudeDeg"] > 0 else "night",
                "bodies": bodies,
            }
        )

    out = {
        "schema": "sal.sun-moon-references.v1",
        "provenance": {
            "generator": "tools/validation/generate_sun_moon_fixtures.py",
            "generatedUtc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "python": platform.python_version(),
            "skyfield": skyfield.__version__,
            "skyfieldData": "7.0.0",
            "astropyIersData": "0.2026.9.28.0.59.37",
            "jplephem": jplephem.__version__,
            "pyerfa": erfa.__version__,
            "numpy": np.__version__,
            "ephemeris": {"file": "de421.bsp", "sha256": sha256(os.path.join(data_dir, "de421.bsp")), "origin": "JPL DE421 (via PyPI skyfield-data 7.0.0)"},
            "earthOrientation": {
                "file": "finals2000A.all",
                "sha256": sha256(os.path.join(data_dir, "finals2000A.all")),
                "origin": "IERS finals2000A.all (via PyPI astropy-iers-data 0.2026.9.28.0.59.37)",
                "lastMeasuredUt1": max(d for d, f in flags.items() if f == "I").isoformat(),
                "lastPredictedUt1": max(flags).isoformat(),
            },
            "jplAccess": "ssd.jpl.nasa.gov, naif.jpl.nasa.gov, datacenter.iers.org and maia.usno.navy.mil were blocked through the session proxy; Horizons not used",
            "independentOf": "astronomy-engine (the provider under test)",
            "units": "distance km (AU = 149597870.700 km); angles degrees; directions unit vectors in mean J2000 (EQJ) axes",
        },
        "samples": samples,
    }
    json.dump(out, sys.stdout, indent=1)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
