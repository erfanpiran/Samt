import { describe, expect, it } from 'vitest';
import {
  Body,
  GeoVector,
  MakeTime,
  RotateVector,
  Rotation_EQJ_ECL,
  SearchMoonPhase,
  SearchSunLongitude,
  SiderealTime,
  Vector,
} from 'astronomy-engine';
import { buildClosedMoonOrbitCircleFromCentral } from '../../src/core/coordinates/moonOrbit';
import { resolveTracePlan } from '../../src/state/ephemerisStore';
import type { Vec3 } from '../../src/core/geometry/vector';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function norm(v: Vec3): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function angleDeg(a: Vec3, b: Vec3): number {
  return Math.acos(Math.max(-1, Math.min(1, dot(norm(a), norm(b))))) * RAD;
}

function geoMoonUnit(utcMs: number): Vec3 {
  const v = GeoVector(Body.Moon, MakeTime(new Date(utcMs)), false);
  return norm([v.x, v.y, v.z]);
}

describe('SAMT v1.1 Stage 8 — Lunar 1-year orbital smoothness & ephemeris accuracy audit', () => {
  it('routes year-window Moon traces to a closed geocentric EQJ circle (no 365-day aliasing)', () => {
    for (const mode of ['horizon', 'inertial'] as const) {
      const plan = resolveTracePlan('moon', 'year', mode, 'topocentric');
      expect(plan.space).toBe('eqj');
      expect(plan.sampleOrigin).toBe('geocentric');
    }
  });

  it('produces a smooth geocentric lunar orbital normal over 365 daily steps (<0.15°/day jitter, 17°–22° nodal regression)', () => {
    const t0 = Date.UTC(2026, 0, 1, 0, 0, 0);
    const eqjToEcl = Rotation_EQJ_ECL();
    const normals: Vec3[] = [];
    const inclinations: number[] = [];
    const nodesDeg: number[] = [];

    for (let d = 0; d < 365; d += 1) {
      const ms = t0 + d * DAY_MS;
      const t = MakeTime(new Date(ms));
      const rMinus = geoMoonUnit(ms - HOUR_MS);
      const rPlus = geoMoonUnit(ms + HOUR_MS);
      const n = norm(cross(rMinus, rPlus));
      normals.push(n);

      const rot = RotateVector(eqjToEcl, new Vector(n[0], n[1], n[2], t));
      const nEcl = norm([rot.x, rot.y, rot.z]);
      inclinations.push(Math.acos(Math.max(-1, Math.min(1, nEcl[2]))) * RAD);
      nodesDeg.push(((Math.atan2(nEcl[0], -nEcl[1]) * RAD) + 360) % 360);
    }

    let maxStepDeg = 0;
    for (let i = 1; i < normals.length; i += 1) {
      maxStepDeg = Math.max(maxStepDeg, angleDeg(normals[i - 1]!, normals[i]!));
    }
    expect(maxStepDeg).toBeLessThan(0.15);

    const meanInc = inclinations.reduce((s, v) => s + v, 0) / inclinations.length;
    expect(meanInc).toBeGreaterThanOrEqual(5.0);
    expect(meanInc).toBeLessThanOrEqual(5.3);
    for (const inc of inclinations) {
      expect(inc).toBeGreaterThanOrEqual(4.95);
      expect(inc).toBeLessThanOrEqual(5.35);
    }

    const annualRegressionDeg = ((nodesDeg[0]! - nodesDeg[364]!) + 360) % 360;
    expect(annualRegressionDeg).toBeGreaterThanOrEqual(17);
    expect(annualRegressionDeg).toBeLessThanOrEqual(22);

    // Closed central-difference circle has 181 pts, 0° seam gap, and contains the live geocentric Moon.
    const rNow = geoMoonUnit(t0);
    const rMinus = geoMoonUnit(t0 - HOUR_MS);
    const rPlus = geoMoonUnit(t0 + HOUR_MS);
    const circle = buildClosedMoonOrbitCircleFromCentral(rNow, rMinus, rPlus, 180);
    expect(circle).toHaveLength(181);
    const first = circle[0]!;
    const last = circle[180]!;
    expect(Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2])).toBeLessThan(1e-12);
    expect(Math.abs(dot(rNow, norm(cross(rMinus, rPlus))))).toBeLessThan(1e-3);
  });

  it('verifies UTC leap-year stepping, J2000 JD, GMST, 2026 equinoxes/solstices, and sidereal/synodic lunar months', () => {
    // DST-free UTC leap-year boundary
    const feb28 = Date.UTC(2024, 1, 28, 12, 0, 0);
    expect(new Date(feb28 + DAY_MS).toISOString()).toBe('2024-02-29T12:00:00.000Z');
    expect(new Date(feb28 + 2 * DAY_MS).toISOString()).toBe('2024-03-01T12:00:00.000Z');

    // J2000 Julian Date & GMST
    const j2000Ms = Date.UTC(2000, 0, 1, 12, 0, 0);
    const jd = j2000Ms / DAY_MS + 2440587.5;
    expect(jd).toBe(2451545.0);
    expect(MakeTime(new Date(j2000Ms)).ut + 2451545.0).toBe(2451545.0);
    expect(SiderealTime(MakeTime(new Date(j2000Ms)))).toBeCloseTo(18.697136, 3);

    // 2026 Equinoxes & Solstices
    expect(SearchSunLongitude(0, MakeTime(new Date(Date.UTC(2026, 2, 1))), 40)!.date.toISOString().startsWith('2026-03-20')).toBe(true);
    expect(SearchSunLongitude(90, MakeTime(new Date(Date.UTC(2026, 5, 1))), 40)!.date.toISOString().startsWith('2026-06-21')).toBe(true);
    expect(SearchSunLongitude(180, MakeTime(new Date(Date.UTC(2026, 8, 1))), 40)!.date.toISOString().startsWith('2026-09-23')).toBe(true);
    expect(SearchSunLongitude(270, MakeTime(new Date(Date.UTC(2026, 11, 1))), 40)!.date.toISOString().startsWith('2026-12-21')).toBe(true);

    // Mean synodic cycle across 12 lunations (~29.53 d)
    const nm0 = SearchMoonPhase(0, MakeTime(new Date(Date.UTC(2026, 0, 1))), 40)!.date.getTime();
    let prev = nm0;
    let sumSynodic = 0;
    for (let i = 0; i < 12; i += 1) {
      const next = SearchMoonPhase(0, MakeTime(new Date(prev + 20 * DAY_MS)), 20)!.date.getTime();
      sumSynodic += (next - prev) / DAY_MS;
      prev = next;
    }
    expect(sumSynodic / 12).toBeCloseTo(29.53, 1);

    // Mean sidereal month over 12 orbits via unwrapped ecliptic longitude (~27.32 d)
    const eqjToEcl = Rotation_EQJ_ECL();
    const moonLon = (ms: number): number => {
      const t = MakeTime(new Date(ms));
      const g = GeoVector(Body.Moon, t, false);
      const r = RotateVector(eqjToEcl, new Vector(g.x, g.y, g.z, t));
      return Math.atan2(r.y, r.x) * RAD;
    };
    const startMs = Date.UTC(2026, 0, 1, 0, 0, 0);
    let unwrapped = 0;
    let prevLon = moonLon(startMs);
    let crossedMs = startMs;
    const targetDeg = 12 * 360;
    for (let h = 1; h <= 24 * 340; h += 1) {
      const ms = startMs + h * HOUR_MS;
      const cur = moonLon(ms);
      let dLon = cur - prevLon;
      if (dLon < -180) dLon += 360;
      if (dLon > 180) dLon -= 360;
      if (unwrapped + dLon >= targetDeg) {
        const frac = (targetDeg - unwrapped) / dLon;
        crossedMs = ms - HOUR_MS + frac * HOUR_MS;
        break;
      }
      unwrapped += dLon;
      prevLon = cur;
    }
    const meanSiderealDays = (crossedMs - startMs) / DAY_MS / 12;
    expect(meanSiderealDays).toBeCloseTo(27.32166, 1);
    expect(DEG * RAD).toBeCloseTo(1, 12);
  });
});
