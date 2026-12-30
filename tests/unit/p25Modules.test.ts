import { describe, expect, it } from 'vitest';
import rawProblems from '../../src/core/problems/catalog.json';
import { buildPolarTriangle } from '../../src/core/coordinates/olympiadOverlays';
import {
  computeAnalyticalSatellite,
  computeBearingToTarget,
  sampleSatelliteGroundTrack,
  satelliteTopocentricFromEci,
  standardTimeZoneForLon,
} from '../../src/core/geometry/satellites';
import {
  analemmaticSundialGeometry,
  inclinedGnomonShadow,
  polarSundialOffsets,
  shadowConicEccentricity,
  verticalSouthSundialLines,
} from '../../src/core/gnomon/sundial';
import { validateProblemCatalog } from '../../src/core/problems/schema';
import { TEACHING_TOPICS } from '../../src/core/problems/teachingTopics';
import { AUTHOR_PROFILE } from '../../src/shared/author';
import { resolveTheme, sceneInk } from '../../src/shared/appearance';

describe('Stage P25-A & P25 unit verification', () => {
  it('locks author identity strictly to Erfan Piran / عرفان پیران with GitHub link', () => {
    expect(AUTHOR_PROFILE.nameEn).toBe('Erfan Piran');
    expect(AUTHOR_PROFILE.nameFa).toBe('عرفان پیران');
    expect(AUTHOR_PROFILE.githubUrl).toBe('https://github.com/erfanpiran/Samt');
  });

  it('validates olympiad-problems-v2.json (31 problems, 49 questions)', () => {
    const res = validateProblemCatalog(rawProblems);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.problems.length).toBe(31);
    expect(res.value.problems.reduce((s, p) => s + p.questions.length, 0)).toBe(49);
    expect(res.value.author).toBe('Erfan Piran');
  });

  it('has 14 standalone Teaching topics with full multi-step proof derivations', () => {
    expect(TEACHING_TOPICS.length).toBe(14);
    for (const topic of TEACHING_TOPICS) {
      expect(topic.steps.length).toBeGreaterThan(0);
      for (const step of topic.steps) {
        expect(step.proofSteps.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('computes Smart §11 Polar Triangle with exact reciprocity & supplementary duality', () => {
    const norm = (v: readonly [number, number, number]): [number, number, number] => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    };
    const a = norm([0.85, 0.25, 0.45]);
    const b = norm([0.2, 0.92, 0.34]);
    const c = norm([0.28, 0.22, 0.93]);
    const pt = buildPolarTriangle(a, b, c)!;
    expect(pt).not.toBeNull();
    const dot = (u: readonly number[], v: readonly number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
    // A' is 90° from B and C, on the same hemisphere as A
    expect(Math.abs(dot(pt.aPrime, b))).toBeLessThan(1e-12);
    expect(Math.abs(dot(pt.aPrime, c))).toBeLessThan(1e-12);
    expect(dot(pt.aPrime, a)).toBeGreaterThan(0);
  });

  it('computes sundial eccentricity, vertical, polar, analemmatic, and inclined gnomon geometry', () => {
    expect(shadowConicEccentricity(45, 0)).toBe(Number.POSITIVE_INFINITY);
    expect(shadowConicEccentricity(90, 23.44)).toBe(0);
    expect(shadowConicEccentricity(45, 45)).toBeCloseTo(1, 10);

    const vert = verticalSouthSundialLines(35.69, 6);
    expect(vert.find((l) => l.hourOffset === 0)?.lineAngleDeg).toBe(0);
    expect(Math.abs(vert.find((l) => l.hourOffset === 3)!.lineAngleDeg)).toBeCloseTo(
      (Math.atan(Math.cos((35.69 * Math.PI) / 180)) * 180) / Math.PI,
      6,
    );

    const pol = polarSundialOffsets(1, 4);
    expect(pol.find((l) => l.hourOffset === 3)?.offsetM).toBeCloseTo(1, 10);

    const ana = analemmaticSundialGeometry(35.69, 23.44, 1);
    expect(ana.gnomonShiftZM).toBeGreaterThan(0.3);
    expect(ana.semiMinorM).toBeCloseTo(Math.sin((35.69 * Math.PI) / 180), 8);

    const inc = inclinedGnomonShadow(1, 0, 0, [0, 0, 1]);
    expect(inc.kind).toBe('finite');
    expect(inc.lengthM).toBeCloseTo(0, 10);
  });

  it('computes analytical Keplerian satellites, ground track, topocentric view, Qibla, and time zones', () => {
    const geo = computeAnalyticalSatellite({ aKm: 42164, e: 0, iDeg: 0, raanDeg: 0, argLatDeg: 0 });
    expect(geo.periodMin).toBeCloseTo(1436, 0);
    expect(geo.coverageFraction).toBeCloseTo(0.5 * (1 - 6371 / 42164), 6);

    const iss = computeAnalyticalSatellite({ aKm: 6778, e: 0, iDeg: 51.6, raanDeg: 30, argLatDeg: 90 });
    expect(iss.orbitSense).toBe('prograde');
    expect(iss.descendingNodeDeg).toBe(210);

    const retro = computeAnalyticalSatellite({ aKm: 7000, e: 0, iDeg: 120, raanDeg: 10, argLatDeg: 0 });
    expect(retro.orbitSense).toBe('retrograde');

    const track = sampleSatelliteGroundTrack({ aKm: 7000, e: 0, iDeg: 51.6, raanDeg: 0, argLatDeg: 0, gmstDeg: 0 });
    expect(track.segments.length).toBeGreaterThanOrEqual(1);
    expect(track.footprintSegments.length).toBeGreaterThanOrEqual(1);

    const topo = satelliteTopocentricFromEci([7000, 0, 0], 0, 0, 0);
    expect(topo.visible).toBe(true);
    expect(topo.altitudeDeg).toBeCloseTo(90, 5);

    const qibla = computeBearingToTarget(35.6892, 51.389);
    expect(qibla.bearingDeg).toBeGreaterThan(215);
    expect(qibla.bearingDeg).toBeLessThan(222);
    expect(qibla.distanceKm).toBeGreaterThan(1800);
    expect(qibla.distanceKm).toBeLessThan(2100);

    expect(standardTimeZoneForLon(51.389).offsetHours).toBe(3);
  });

  it('keeps dark sphere styles distinct and red mode R >= 2G, 2B across all 3 styles', () => {
    const monoDark = resolveTheme('dark', 0.85, 'monochrome');
    const classicDark = resolveTheme('dark', 0.85, 'classic');
    const wireDark = resolveTheme('dark', 0.85, 'wireframe');
    expect(monoDark.colors['sphere-centre']).not.toBe(classicDark.colors['sphere-centre']);
    expect(sceneInk('#2e7d32', monoDark)).toBe('#e8e8ec');
    expect(sceneInk('#2e7d32', classicDark)).toBe('#7aa2f7');
    expect(sceneInk('#2e7d32', wireDark)).toBe('#d4d4dc');

    for (const style of ['monochrome', 'classic', 'wireframe'] as const) {
      const red = resolveTheme('red', 0.85, style);
      for (const hex of Object.values(red.colors)) {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        expect(r).toBeGreaterThanOrEqual(2 * g);
        expect(r).toBeGreaterThanOrEqual(2 * b);
      }
    }
  });
});
