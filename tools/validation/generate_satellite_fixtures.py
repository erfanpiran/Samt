"""Independent satellite references, NEVER shipped. Run in .tmp/satellite-reference-env.

sgp4 2.25 (MIT, Vallado C++), Skyfield 1.55 (MIT), SciPy 1.17.0 (BSD-3-Clause).
Inputs: Vallado AIAA 2006-6753 SGP4-VER.TLE and tcppver.out, public verification
data mirrored verbatim at https://github.com/aholinch/sgp4/tree/master/data.
No satellite.js or Astronomy Engine imports. No downloads during generation.
Skyfield DUT1=0 and no polar motion, IERS2003 observer ellipsoid to match app.
Classical: independent Cartesian IVP with DOP853, not a Kepler solver.
"""
import hashlib
import json
from pathlib import Path
import numpy as np
from scipy.integrate import solve_ivp
from scipy.optimize import brentq, minimize_scalar
from skyfield.api import load, EarthSatellite
from skyfield.toposlib import Geoid
from skyfield.sgp4lib import TEME_to_ITRF

root = Path(__file__).resolve().parents[2]
lines = (root / '.tmp/SGP4-VER.TLE').read_text().splitlines()
outlines = (root / '.tmp/tcppver.out').read_text().splitlines()
tle = {int(s[2:7]): [s[:69], lines[j + 1][:69]] for j, s in enumerate(lines) if s.startswith('1 ')}
published = {}
for line in outlines:
    if line.endswith(' xx'):
        current = int(line.split()[0]); published[current] = []
    else:
        nums = line.split()
        if len(nums) >= 7:
            published[current].append({'minutes': float(nums[0]), 'temeKm': list(map(float, nums[1:4]))})
ts = load.timescale(delta_t=64.184)  # UTC 2000: TT-UTC=64.184 s => UT1=UTC.
geoid = Geoid('IERS2003', 6378136.6, 1 / (1 - 0.996647180302104))
# Separate 2006 timescale, TT-UTC=65.184 s.
ts2006 = load.timescale(delta_t=65.184)
cases = [{'catalog': n, 'lines': tle[n], 'vectors': published[n][:4]} for n in [5, 4632, 6251]]
observations = []
for site in [{'latitudeDeg':35.6892, 'longitudeDeg':51.389, 'heightM':1190}, {'latitudeDeg':-33.9249, 'longitudeDeg':18.4241, 'heightM':100}, {'latitudeDeg':90, 'longitudeDeg':0, 'heightM':0}]:
    sat = EarthSatellite(*tle[5], ts=ts)
    observer = geoid.latlon(site['latitudeDeg'], site['longitudeDeg'], elevation_m=site['heightM'])
    for dt in [0, 3600, 21600]:
        t = ts.tt_jd(sat.epoch.tt + dt / 86400)
        alt, az, distance = (sat - observer).at(t).altaz()
        r, v = sat.model.sgp4(t.ut1, 0)[1:]
        ecf, _ = TEME_to_ITRF(t.ut1, np.array(r), np.array(v), 0, 0)
        observations.append({'site':site, 'utcMs': (t.ut1 - 2440587.5)*86400000, 'azimuthDeg':az.degrees, 'elevationDeg':alt.degrees, 'rangeKm':distance.km, 'temeKm': list(r), 'ecefKm': list(ecf), 'dut1S': t.dut1})

sat = EarthSatellite(*tle[6251], ts=ts2006)
site = {'latitudeDeg':35.6892, 'longitudeDeg':51.389, 'heightM':1190}
observer = geoid.latlon(site['latitudeDeg'], site['longitudeDeg'], elevation_m=site['heightM'])
start = (sat.epoch.ut1 - 2440587.5)*86400000
def elevation(ms):
    t = ts2006.ut1_jd(2440587.5 + ms / 86400000)
    return (sat-observer).at(t).altaz()[0].degrees
passes = []
rise = None
for a in range(0, 86400, 10):
    lo, hi = start + a*1000, start + (a+10)*1000
    if elevation(lo) < 0 <= elevation(hi): rise = brentq(elevation, lo, hi, xtol=.01)
    if elevation(lo) >= 0 > elevation(hi) and rise is not None:
        setting = brentq(elevation, lo, hi, xtol=.01)
        peak = minimize_scalar(lambda x:-elevation(rise+x), bounds=(0,setting-rise), method='bounded', options={'xatol':.01})
        passes.append({'riseUtcMs':rise, 'peakUtcMs':rise+peak.x, 'setUtcMs':setting, 'maxElevationDeg':-peak.fun}); rise=None

mu = 398600.4418
a, e, inc = 10000, .3, np.pi/3
period = 2*np.pi*np.sqrt(a**3/mu)
speed = np.sqrt(mu*(1+e)/(a*(1-e)))
initial = np.array([7000,0,0,0,speed*np.cos(inc),speed*np.sin(inc)])
def rhs(_time, state):
    r=state[:3]; return np.r_[state[3:], -mu*r/np.linalg.norm(r)**3]
ivp=solve_ivp(rhs,(0,period),initial,method='DOP853',rtol=2.3e-14,atol=1e-12,t_eval=[period/4,period/2,period])
result = {'provenance': {'date':'2026-10-09','sgp4':'2.25 C++','skyfield':'1.55','scipy':'1.17.0','numpy':np.__version__, 'source':'Vallado AIAA 2006-6753; aholinch/sgp4/data mirror', 'sha256':{n:hashlib.sha256((root/'.tmp'/n).read_bytes()).hexdigest() for n in ['SGP4-VER.TLE','tcppver.out']}, 'assumptions':'DUT1=0, xp=yp=0, IERS2003 observer, geometric no refraction; UTC ms precision'}, 'published':cases, 'observations':observations, 'passSearch':{'lines':tle[6251],'site':site,'startUtcMs':start,'passes':passes}, 'classical':{'aKm':a,'e':e,'iDeg':60,'raanDeg':0,'omegaDeg':0,'anomalyKind':'mean','anomalyDeg':0,'periodS':period,'samples':[{'seconds':float(t),'positionKm':list(ivp.y[:3,j])} for j,t in enumerate(ivp.t)]}}
(root/'tests/fixtures/satellite-references.json').write_text(json.dumps(result,indent=2)+'\n')
print(f'Wrote {len(observations)} observations, {len(passes)} passes, {sum(len(c["vectors"]) for c in cases)} published positions')
