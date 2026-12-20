import { describe, expect, it } from 'vitest';
import { createObserverFrames } from '../../../src/adapters/astronomyEngine';
import { anglesToVector, eqjToFrame, frameToEqj, vectorToAngles } from '../../../src/core/coordinates/frames';
import {
  EMPTY_CONSTRUCTION,
  NO_OBSERVER,
  addArc,
  addGreatCircle,
  addPoint,
  addTriangle,
  applyToolEvent,
  evaluateConstruction,
  getPoint,
  initialToolState,
  movePoint,
  pointDirection,
  rebindPoint,
  type Construction,
} from '../../../src/core/construction';
import { unitVector, type UnitVec3 } from '../../../src/core/geometry/vector';

const SITE = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const T0 = Date.UTC(2025, 2, 20, 18, 30);
const T1 = T0 + 3 * 3600_000; // three hours later
const F0 = createObserverFrames(T0, SITE);
const F1 = createObserverFrames(T1, SITE);

const u = (v: [number, number, number]): UnitVec3 => {
  const r = unitVector(v);
  if (!r.ok) throw new Error('bad');
  return r.value;
};
const sep = (a: readonly number[], b: readonly number[]): number => {
  const c = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  return Math.atan2(Math.hypot(c[0]!, c[1]!, c[2]!), a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!);
};
function must(r: ReturnType<typeof addPoint>): { construction: Construction; id: string } {
  if (!r.ok) throw new Error(r.error.code);
  return r;
}

describe('point bindings', () => {
  it('a horizon-bound point keeps its azimuth/altitude when time changes; its RA/Dec changes', () => {
    const south30 = frameToEqj(F0, 'horizontal', anglesToVector('horizontal', 180, 30));
    const { construction, id } = must(addPoint(EMPTY_CONSTRUCTION, south30, 'H', { binding: 'horizon', context: F0 }));
    expect(getPoint(construction, id)?.binding).toBe('horizon');
    const d0 = pointDirection(construction, id, F0)!;
    const d1 = pointDirection(construction, id, F1)!;
    expect(sep(d0, south30)).toBeLessThan(1e-14);
    const h1 = vectorToAngles('horizontal', eqjToFrame(F1, 'horizontal', d1));
    expect(h1.lonDeg).toBeCloseTo(180, 10);
    expect(h1.latDeg).toBeCloseTo(30, 10);
    expect(sep(d0, d1)).toBeGreaterThan(0.5); // ≈ 45° of sky rotation in three hours
  });

  it('an inertial point keeps its EQJ direction when time changes; its azimuth/altitude changes', () => {
    const star = anglesToVector('equatorial', 83.82, -5.39);
    const { construction, id } = must(addPoint(EMPTY_CONSTRUCTION, star, 'S', { context: F0 }));
    expect(getPoint(construction, id)?.binding).toBe('inertial');
    expect(pointDirection(construction, id, F1)).toEqual(star);
    const a0 = vectorToAngles('horizontal', eqjToFrame(F0, 'horizontal', star));
    const a1 = vectorToAngles('horizontal', eqjToFrame(F1, 'horizontal', star));
    expect(Math.abs(a0.latDeg - a1.latDeg) + Math.abs(a0.lonDeg! - a1.lonDeg!)).toBeGreaterThan(1);
  });

  it('switching the displayed frame never moves an inertial point (re-expression only)', () => {
    const star = anglesToVector('equatorial', 123.4, -56.7);
    for (const frame of ['horizontal', 'galactic', 'ecliptic', 'equatorial'] as const) {
      const shown = vectorToAngles(frame, eqjToFrame(F0, frame, star));
      const back = frameToEqj(F0, frame, anglesToVector(frame, shown.lonDeg!, shown.latDeg));
      expect(sep(back, star)).toBeLessThan(1e-13);
    }
  });

  it('a horizon point at the zenith stays at the zenith for every time and site change', () => {
    const zenith = frameToEqj(F0, 'horizontal', u([0, 0, 1]));
    const { construction, id } = must(addPoint(EMPTY_CONSTRUCTION, zenith, 'Z', { binding: 'horizon', context: F0 }));
    const southern = createObserverFrames(T1, { latitudeDeg: -33.9, longitudeDeg: 18.4, heightM: 0 });
    for (const frames of [F0, F1, southern]) {
      const d = pointDirection(construction, id, frames)!;
      const h = vectorToAngles('horizontal', eqjToFrame(frames, 'horizontal', d));
      expect(h.latDeg).toBeCloseTo(90, 9);
      expect(h.lonDeg).toBeUndefined();
    }
  });

  it('rebinding does not move the point now, only later', () => {
    const star = anglesToVector('equatorial', 10, 20);
    let c = must(addPoint(EMPTY_CONSTRUCTION, star, 'P', { context: F0 })).construction;
    const r = rebindPoint(c, 'p1', 'horizon', F0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    c = r.construction;
    expect(sep(pointDirection(c, 'p1', F0)!, star)).toBeLessThan(1e-14);
    expect(sep(pointDirection(c, 'p1', F1)!, star)).toBeGreaterThan(0.1);
    const back = rebindPoint(c, 'p1', 'inertial', F1);
    expect(back.ok && sep(pointDirection(back.construction, 'p1', F0)!, pointDirection(c, 'p1', F1)!)).toBeLessThan(1e-14);
    const same = rebindPoint(c, 'p1', 'horizon', F0);
    expect(same.ok && same.construction).toBe(c);
  });

  it('moving a horizon point stores the new local direction', () => {
    const c = must(addPoint(EMPTY_CONSTRUCTION, frameToEqj(F0, 'horizontal', u([0, 1, 0])), 'N', { binding: 'horizon', context: F0 })).construction;
    const target = frameToEqj(F0, 'horizontal', anglesToVector('horizontal', 90, 10));
    const moved = movePoint(c, 'p1', target, F0);
    const h = vectorToAngles('horizontal', getPoint(moved, 'p1')!.vector);
    expect(h.lonDeg).toBeCloseTo(90, 10);
    expect(h.latDeg).toBeCloseTo(10, 10);
  });

  it('without an observer horizon bindings are refused or reported, never guessed', () => {
    const r = addPoint(EMPTY_CONSTRUCTION, u([1, 0, 0]), 'X', { binding: 'horizon' });
    expect(!r.ok && r.error.code).toBe('no-observer');
    let c = must(addPoint(EMPTY_CONSTRUCTION, u([1, 0, 0]), 'H', { binding: 'horizon', context: F0 })).construction;
    c = must(addPoint(c, u([0, 1, 0]), 'B')).construction;
    c = must(addArc(c, 'p1', 'p2', null, F0)).construction;
    const evaluation = evaluateConstruction(c, NO_OBSERVER);
    expect(evaluation.p1?.status).toBe('invalid');
    expect(evaluation.p1?.status === 'invalid' && evaluation.p1.error.code).toBe('no-observer');
    expect(evaluation.a1?.status).toBe('invalid');
    expect(evaluateConstruction(c, F0).a1?.status).toBe('ok');
  });

  it('a triangle with a horizon-bound vertex changes shape with time; an inertial triangle does not', () => {
    let c = must(addPoint(EMPTY_CONSTRUCTION, anglesToVector('equatorial', 0, 10), 'A', { context: F0 })).construction;
    c = must(addPoint(c, anglesToVector('equatorial', 40, 10), 'B', { context: F0 })).construction;
    c = must(addPoint(c, frameToEqj(F0, 'horizontal', anglesToVector('horizontal', 200, 50)), 'C', { binding: 'horizon', context: F0 })).construction;
    c = must(addPoint(c, anglesToVector('equatorial', 20, 40), 'D', { context: F0 })).construction;
    c = must(addTriangle(c, ['p1', 'p2', 'p3'], F0)).construction;
    c = must(addTriangle(c, ['p1', 'p2', 'p4'], F0)).construction;
    const area = (frames: typeof F0, id: string): number => {
      const e = evaluateConstruction(c, frames)[id];
      return e?.status === 'ok' && e.kind === 'triangle' ? e.triangle.solidAngle : Number.NaN;
    };
    expect(Math.abs(area(F0, 't1') - area(F1, 't1'))).toBeGreaterThan(1e-3);
    expect(area(F0, 't2')).toBe(area(F1, 't2'));
  });

  it('a horizon-bound great-circle normal at the zenith is the horizon at every instant', () => {
    const c = must(addGreatCircle(EMPTY_CONSTRUCTION, { kind: 'normal', normal: u([0, 0, 1]), binding: 'horizon' }, F0)).construction;
    for (const frames of [F0, F1]) {
      const e = evaluateConstruction(c, frames).g1;
      expect(e?.status === 'ok' && e.kind === 'great-circle').toBe(true);
      if (e?.status === 'ok' && e.kind === 'great-circle') expect(sep(e.circle.normal, frameToEqj(frames, 'horizontal', u([0, 0, 1])))).toBeLessThan(1e-14);
    }
  });

  it('tool clicks create points with the requested binding', () => {
    const out = applyToolEvent(EMPTY_CONSTRUCTION, initialToolState('point'), { type: 'click-sphere', direction: u([0, 0, 1]) }, { binding: 'horizon', context: F0 });
    expect(out.construction && getPoint(out.construction, 'p1')?.binding).toBe('horizon');
  });
});
