import { describe, expect, it } from 'vitest';
import {
  angularDistanceToCircle,
  angularSeparation,
  dot,
  greatCircleArc,
  intersectArcWithCircle,
  intersectArcs,
  intersectCircles,
  isOnArc,
  smallCircle,
  type Circle,
  type UnitVec3,
} from '../../../src/core/geometry';
import { errorCode, randomUnit, rng, u, unwrap } from './testUtils';

const great = (normal: UnitVec3): Circle => ({ kind: 'great', normal });
// Crossing points of well-conditioned circles: each is on both circles to ≈ 1e-15 (angular); allow 1e-13.
const ON_CIRCLE_TOL = 1e-13;

describe('full circles', () => {
  it('two great circles cross at two antipodal points', () => {
    const r = unwrap(intersectCircles(great(u([0, 0, 1])), great(u([0, 1, 0]))));
    expect(r.kind).toBe('crossing');
    if (r.kind !== 'crossing') return;
    expect(Math.abs(Math.abs(r.points[0][0]) - 1)).toBeLessThanOrEqual(1e-15);
    expect(angularSeparation(r.points[0], r.points[1])).toBeCloseTo(Math.PI, 14);
  });

  it('random small/great circle pairs: every reported point lies on both circles (seeded)', () => {
    const next = rng(2024);
    let crossings = 0;
    for (let i = 0; i < 1000; i += 1) {
      const a = unwrap(smallCircle(randomUnit(next), 0.05 + 3 * next()));
      const b = next() < 0.3 ? great(randomUnit(next)) : unwrap(smallCircle(randomUnit(next), 0.05 + 3 * next()));
      const r = unwrap(intersectCircles(a, b));
      if (r.kind === 'crossing' || r.kind === 'tangent') {
        for (const p of r.points) {
          expect(Math.abs(angularDistanceToCircle(a, p))).toBeLessThanOrEqual(r.conditioning.level === 'well' ? ON_CIRCLE_TOL : 1e-7);
          expect(Math.abs(angularDistanceToCircle(b, p))).toBeLessThanOrEqual(r.conditioning.level === 'well' ? ON_CIRCLE_TOL : 1e-7);
        }
        crossings += 1;
      }
    }
    expect(crossings).toBeGreaterThan(300);
  });

  it('tangent, disjoint, concentric and coincident cases', () => {
    const z = u([0, 0, 1]);
    // two circles of radius π/4 whose poles are π/2 apart touch at one point
    const t = unwrap(intersectCircles(unwrap(smallCircle(z, Math.PI / 4)), unwrap(smallCircle([1, 0, 0], Math.PI / 4))));
    expect(t.kind).toBe('tangent');
    if (t.kind === 'tangent') expect(angularSeparation(t.points[0], u([1, 0, 1]))).toBeLessThanOrEqual(1e-8);
    expect(unwrap(intersectCircles(unwrap(smallCircle(z, 0.2)), unwrap(smallCircle([1, 0, 0], 0.2)))).kind).toBe('none');
    const concentric = unwrap(intersectCircles(unwrap(smallCircle(z, 0.2)), unwrap(smallCircle(z, 0.3))));
    expect(concentric).toEqual({ kind: 'none', reason: 'concentric' });
    expect(unwrap(intersectCircles(unwrap(smallCircle(z, 0.2)), unwrap(smallCircle([0, 0, -1], Math.PI - 0.2)))).kind).toBe('coincident');
    expect(unwrap(intersectCircles(great(z), great(u([0, 0, -1])))).kind).toBe('coincident');
    expect(unwrap(intersectCircles(great(z), unwrap(smallCircle(z, Math.PI / 2)))).kind).toBe('coincident');
  });

  it('point circles are rejected as degenerate', () => {
    expect(errorCode(intersectCircles(unwrap(smallCircle([0, 0, 1], 0)), great(u([1, 0, 0]))))).toBe('degenerate-circle');
  });
});

describe('finite arcs (not full circles)', () => {
  const x = u([1, 0, 0]);
  it('crossing arcs meet at one point; the same circles with arcs elsewhere do not', () => {
    const a = unwrap(greatCircleArc(u([1, -1, 0]), u([1, 1, 0])));
    const b = unwrap(greatCircleArc(u([1, 0, -1]), u([1, 0, 1])));
    const r = unwrap(intersectArcs(a, b));
    expect(r.kind).toBe('points');
    if (r.kind === 'points') {
      expect(r.points).toHaveLength(1);
      expect(angularSeparation(r.points[0]!, x)).toBeLessThanOrEqual(1e-15);
    }
    const far = unwrap(greatCircleArc(u([-1, 0, -1]), u([-1, 0, 1])));
    expect(unwrap(intersectArcs(a, far)).kind).toBe('none'); // the full circles cross at ±x, but these arcs do not reach it
    const full = unwrap(intersectCircles(great(a.normal), great(far.normal)));
    expect(full.kind).toBe('crossing');
  });

  it('arcs sharing an endpoint touch at that point', () => {
    const a = unwrap(greatCircleArc(x, u([0, 1, 0])));
    const b = unwrap(greatCircleArc(x, u([0, 0, 1])));
    const r = unwrap(intersectArcs(a, b));
    expect(r.kind).toBe('points');
    if (r.kind === 'points') expect(angularSeparation(r.points[0]!, x)).toBeLessThanOrEqual(1e-15);
  });

  it('overlapping arcs on the same great circle (same and opposite direction) return the common sub-arc', () => {
    const a = unwrap(greatCircleArc(x, u([0, 1, 0]))); // 0° → 90° on the equator
    const b = unwrap(greatCircleArc(u([1, 1, 0]), u([-1, 1, 0]))); // 45° → 135°
    const r = unwrap(intersectArcs(a, b));
    expect(r.kind).toBe('overlap');
    if (r.kind === 'overlap') {
      expect(r.segments).toHaveLength(1);
      expect(r.segments[0]!.length).toBeCloseTo(Math.PI / 4, 14);
      expect(angularSeparation(r.segments[0]!.start, u([1, 1, 0]))).toBeLessThanOrEqual(1e-15);
    }
    const reversed = unwrap(greatCircleArc(u([-1, 1, 0]), u([1, 1, 0]))); // 135° → 45°
    const rr = unwrap(intersectArcs(a, reversed));
    expect(rr.kind).toBe('overlap');
    if (rr.kind === 'overlap') expect(rr.segments[0]!.length).toBeCloseTo(Math.PI / 4, 14);
    // touching end to end on the same circle → a single point, no segment
    const next = unwrap(greatCircleArc(u([0, 1, 0]), u([-1, 0, 0])));
    const touch = unwrap(intersectArcs(a, next));
    expect(touch.kind).toBe('points');
    // disjoint arcs on the same circle
    const away = unwrap(greatCircleArc(u([-1, -0.1, 0]), u([-0.1, -1, 0])));
    expect(unwrap(intersectArcs(a, away)).kind).toBe('none');
  });

  it('arc ∩ small circle: only points inside the arc; arc on its own great circle → whole-arc overlap', () => {
    const meridian = unwrap(greatCircleArc(x, u([0, 0, 1]))); // from the equator up to the pole along RA 0
    const lat30 = unwrap(smallCircle([0, 0, 1], Math.PI / 3));
    const r = unwrap(intersectArcWithCircle(meridian, lat30));
    expect(r.kind).toBe('points');
    if (r.kind === 'points') {
      expect(r.points).toHaveLength(1);
      expect(r.points[0]![2]).toBeCloseTo(0.5, 14);
      expect(isOnArc(meridian, r.points[0]!)).toBe(true);
    }
    const southern = unwrap(smallCircle([0, 0, -1], Math.PI / 3)); // dec −30°: the full circle meets the great circle, the arc does not
    expect(unwrap(intersectArcWithCircle(meridian, southern)).kind).toBe('none');
    const own = unwrap(intersectArcWithCircle(meridian, great(meridian.normal)));
    expect(own.kind).toBe('overlap');
  });

  it('arc ∩ arc points lie on both arcs (seeded)', () => {
    const next = rng(77);
    let found = 0;
    for (let i = 0; i < 2000; i += 1) {
      const a = greatCircleArc(randomUnit(next), randomUnit(next));
      const b = greatCircleArc(randomUnit(next), randomUnit(next));
      if (!a.ok || !b.ok) continue;
      const r = unwrap(intersectArcs(a.value, b.value));
      if (r.kind !== 'points') continue;
      for (const p of r.points) {
        expect(Math.abs(dot(a.value.normal, p))).toBeLessThanOrEqual(1e-14);
        expect(Math.abs(dot(b.value.normal, p))).toBeLessThanOrEqual(1e-14);
        expect(isOnArc(a.value, p)).toBe(true);
        expect(isOnArc(b.value, p)).toBe(true);
      }
      found += 1;
    }
    expect(found).toBeGreaterThan(100);
  });
});
