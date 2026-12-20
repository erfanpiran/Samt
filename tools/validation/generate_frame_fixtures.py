#!/usr/bin/env python3
"""Independent reference fixtures for the P04 coordinate frames.

Separate validation tooling (never part of the installed app). It uses Astropy and PyERFA (the
Python wrapper of ERFA, the open-source copy of IAU SOFA) — both independent of Astronomy Engine,
the provider under test. Every block states its frame, origin, epoch/equinox, time scale and what
is deliberately excluded, so the TypeScript tests compare like with like:

* galactic_fk5_j2000   EQJ treated as FK5 (equinox J2000.0) axes -> Galactic l/b, Astropy
                        (FK5 J2000 pole RA 192.8594812065348 deg, Dec 27.12825118085622 deg,
                        l of NCP 122.9319185680026 deg). Pure rotation, no epoch dependence.
* ecliptic_mean_j2000  rotation about x by the IAU 2006 mean obliquity at J2000.0 (84381.406",
                        erfa.obl06) — the value Astronomy Engine hard-codes (0.40909260059599012 rad).
                        The older IAU 1980 value (84381.448", erfa.obl80) is recorded for information.
* ecliptic_astropy_bme Astropy ICRS -> BarycentricMeanEcliptic(J2000): IAU 2006 obliquity AND the
                        ICRS frame bias. Deliberately NOT matched to EQJ; kept to measure the
                        documented model difference (tens of milliarcseconds), not as an identity.
* horizontal_rotation  geometric rotation EQJ -> local East/North/Up built from ERFA:
                        precession (IAU 2006, bp06 rp, frame bias EXCLUDED because EQJ is the mean
                        dynamical J2000 frame) -> nutation (IAU 2000A, num06a) -> Earth rotation by
                        GAST (gst06a) -> geodetic latitude/east longitude. UT1 = UTC (DUT1 = 0, the
                        same assumption the provider makes), TT from ERFA leap seconds.
                        No polar motion, no aberration, no light deflection, no refraction,
                        no parallax (directions of infinitely distant points).

Usage (outside the app; any Python >= 3.10 venv):
    python -m venv .venv-validation
    .venv-validation/bin/pip install astropy==8.0.1 pyerfa==2.0.1.5 numpy==2.1.3
    .venv-validation/bin/python tools/validation/generate_frame_fixtures.py > tests/fixtures/frame-references.json
"""

from __future__ import annotations

import json
import platform
import sys
from datetime import datetime, timezone

import astropy
import astropy.units as u
import erfa
import numpy as np
from astropy.coordinates import FK5, ICRS, BarycentricMeanEcliptic, CartesianRepresentation, Galactic, SkyCoord

ARCSEC = np.pi / (180 * 3600)

# EQJ directions given as (RA deg, Dec deg); converted to unit vectors here once.
DIRECTIONS = [
    ("x axis", 0.0, 0.0),
    ("y axis", 90.0, 0.0),
    ("-x axis", 180.0, 0.0),
    ("-y axis", 270.0, 0.0),
    ("north pole", 0.0, 90.0),
    ("south pole", 0.0, -90.0),
    ("generic 1", 45.0, 30.0),
    ("generic 2", 123.4, -56.7),
    ("near galactic centre", 266.40499, -28.93617),
    ("near galactic north pole", 192.85948, 27.12825),
    ("generic 3", 10.68, 41.27),
    ("generic 4", 83.82, -5.39),
    ("generic 5", 279.23, 38.78),
    ("generic 6", 101.287, -16.716),
    ("generic 7", 350.0, 75.0),
]

# Observer cases: UTC instant, geodetic latitude, EAST-positive longitude (degrees).
HORIZONTAL_CASES = [
    ("Tehran example 2025 equinox noon UTC", "2025-03-20T12:00:00", 35.6892, 51.3890),
    ("Tehran example 2021 (Iran DST era)", "2021-06-21T18:30:00", 35.6892, 51.3890),
    ("Greenwich J2000.0", "2000-01-01T12:00:00", 51.4769, -0.0005),
    ("Equator / prime meridian", "2025-09-23T00:00:00", 0.0, 0.0),
    ("Tromso (high latitude)", "2026-10-03T20:00:00", 69.6492, 18.9553),
    ("Cape Town (southern)", "2024-12-21T10:00:00", -33.9249, 18.4241),
    ("Geographic north pole", "2025-06-01T00:00:00", 90.0, 0.0),
    ("Geographic south pole", "2025-06-01T06:00:00", -90.0, 0.0),
]


def unit(ra_deg: float, dec_deg: float) -> np.ndarray:
    a, d = np.radians(ra_deg), np.radians(dec_deg)
    return np.array([np.cos(d) * np.cos(a), np.cos(d) * np.sin(a), np.sin(d)])


def lonlat(v: np.ndarray) -> tuple[float | None, float]:
    h = float(np.hypot(v[0], v[1]))
    lat = float(np.degrees(np.arctan2(v[2], h)))
    if h < 1e-12:
        return None, lat
    return float(np.degrees(np.arctan2(v[1], v[0])) % 360.0), lat


def frame_matrix(src, dst) -> np.ndarray:
    """Matrix M with v_dst = M v_src, built by transforming the basis vectors (rotation-only frames)."""
    cols = []
    for e in np.eye(3):
        c = SkyCoord(CartesianRepresentation(*e), frame=src).transform_to(dst)
        v = c.cartesian.xyz.value
        cols.append(v / np.linalg.norm(v))
    return np.array(cols).T


def rotation_angle(a: np.ndarray, b: np.ndarray) -> float:
    r = a @ b.T
    return float(np.arccos(np.clip((np.trace(r) - 1) / 2, -1, 1)))


def vec(v: np.ndarray) -> list[float]:
    return [float(x) for x in v]


def directions_block(matrix: np.ndarray) -> list[dict]:
    rows = []
    for name, ra, dec in DIRECTIONS:
        v = unit(ra, dec)
        w = matrix @ v
        lon, lat = lonlat(w)
        rows.append({"name": name, "eqj": vec(v), "vector": vec(w), "lonDeg": lon, "latDeg": lat})
    return rows


def horizontal_case(name: str, iso: str, lat_deg: float, lon_deg: float) -> dict:
    dt = datetime.fromisoformat(iso).replace(tzinfo=timezone.utc)
    utc1, utc2 = erfa.dtf2d("UTC", dt.year, dt.month, dt.day, dt.hour, dt.minute, float(dt.second))
    tai1, tai2 = erfa.utctai(utc1, utc2)
    tt1, tt2 = erfa.taitt(tai1, tai2)
    ut11, ut12 = erfa.utcut1(utc1, utc2, 0.0)  # DUT1 = 0: UT1 = UTC, as in the provider
    rb, rp, rbp = erfa.bp06(tt1, tt2)
    rn = erfa.num06a(tt1, tt2)
    gast = float(erfa.gst06a(ut11, ut12, tt1, tt2))
    earth = erfa.rz(gast, np.eye(3))  # true equator/equinox of date -> Earth-fixed (no polar motion)
    phi, lam = np.radians(lat_deg), np.radians(lon_deg)
    local = np.array(
        [
            [-np.sin(lam), np.cos(lam), 0.0],  # East
            [-np.sin(phi) * np.cos(lam), -np.sin(phi) * np.sin(lam), np.cos(phi)],  # North
            [np.cos(phi) * np.cos(lam), np.cos(phi) * np.sin(lam), np.sin(phi)],  # Up (geodetic normal)
        ]
    )
    eqj_to_eqd = rn @ rp
    m = local @ earth @ eqj_to_eqd
    with_bias = local @ earth @ rn @ rbp
    rows = []
    for dname, ra, dec in DIRECTIONS:
        v = unit(ra, dec)
        enu = m @ v
        az = float(np.degrees(np.arctan2(enu[0], enu[1])) % 360.0) if np.hypot(enu[0], enu[1]) >= 1e-12 else None
        alt = float(np.degrees(np.arcsin(np.clip(enu[2], -1, 1))))
        rows.append({"name": dname, "eqj": vec(v), "enu": vec(enu), "azimuthDeg": az, "altitudeDeg": alt})
    utc_ms = int(dt.timestamp() * 1000)
    return {
        "name": name,
        "utc": iso + "Z",
        "utcMs": utc_ms,
        "latitudeDeg": lat_deg,
        "longitudeEastDeg": lon_deg,
        "ttMinusUtcSeconds": float(((tt1 - utc1) + (tt2 - utc2)) * 86400.0),
        "gastHours": float(np.degrees(gast) / 15.0) % 24.0,
        "eqjToEnu": [vec(r) for r in m],
        "eqjToEqd": [vec(r) for r in eqj_to_eqd],
        "frameBiasEffectArcsec": rotation_angle(m, with_bias) / ARCSEC,
        "rows": rows,
    }


def main() -> None:
    fk5 = FK5(equinox="J2000")
    gal = frame_matrix(fk5, Galactic())
    obliquity = float(erfa.obl06(2451545.0, 0.0))
    obliquity80 = float(erfa.obl80(2451545.0, 0.0))
    c, s = np.cos(obliquity), np.sin(obliquity)
    ecl = np.array([[1, 0, 0], [0, c, s], [0, -s, c]])
    bme = frame_matrix(ICRS(), BarycentricMeanEcliptic(equinox="J2000"))

    out = {
        "schema": "sal.frame-references.v1",
        "provenance": {
            "generator": "tools/validation/generate_frame_fixtures.py",
            "generatedUtc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
            "python": platform.python_version(),
            "astropy": astropy.__version__,
            "pyerfa": erfa.__version__,
            "numpy": np.__version__,
            "independentOf": "astronomy-engine (the provider under test)",
            "note": "Rotation-only references with matched frames; see the module docstring for each block.",
        },
        "galactic_fk5_j2000": {
            "definition": "Astropy FK5(equinox=J2000) -> Galactic; EQJ axes taken as FK5 J2000 axes",
            "matrix": [vec(r) for r in gal],
            "rows": directions_block(gal),
        },
        "ecliptic_mean_j2000": {
            "definition": "Rotation about x by erfa.obl06(J2000.0) = IAU 2006 mean obliquity at J2000.0",
            "obliquityRad": obliquity,
            "obliquityArcsec": obliquity / ARCSEC,
            "iau1980ObliquityArcsec": obliquity80 / ARCSEC,
            "rows": directions_block(ecl),
        },
        "ecliptic_astropy_bme": {
            "definition": "Astropy ICRS -> BarycentricMeanEcliptic(J2000): IAU 2006 obliquity and ICRS frame bias (NOT matched to EQJ)",
            "differenceFromMeanJ2000Arcsec": rotation_angle(bme, ecl) / ARCSEC,
            "rows": directions_block(bme),
        },
        "horizontal_rotation": {
            "definition": "EQJ -> ENU = local(geodetic) * Rz(GAST, gst06a) * N(num06a) * P(bp06 rp, no frame bias); UT1=UTC; no polar motion/aberration/refraction",
            "cases": [horizontal_case(*case) for case in HORIZONTAL_CASES],
        },
    }
    json.dump(out, sys.stdout, indent=1)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()
