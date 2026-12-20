import { describe, expect, it } from 'vitest';
import { bodyStates } from '../../../src/adapters/astronomyEngine';
import {
  EMPTY_CONSTRUCTION,
  addArc,
  addBodyLinkedPoint,
  addBodySnapshotPoint,
  addPoint,
  addTriangle,
  dependsOnObserver,
  evaluateConstruction,
  freezeBodyPoint,
  getPoint,
  mixesOrigins,
  movePoint,
  originsOf,
  pointDirection,
  type BindingContext,
  type Construction,
} from '../../../src/core/construction';
import { unitVector, type UnitVec3 } from '../../../src/core/geometry/vector';
import { deriveObserver } from '../../../src/state/observerStore';

const SITE = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const T0 = Date.UTC(2025, 2, 20, 18, 30);
const T1 = T0 + 6 * 3_600_000;
const C0: BindingContext = deriveObserver(T0, SITE).context;
const C1: BindingContext = deriveObserver(T1, SITE).context;
const must = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error('command failed');
  return r as Extract<T, { ok: true }>;
};
const u = (v: [number, number, number]): UnitVec3 => {
  const r = unitVector(v);
  if (!r.ok) throw new Error('bad');
  return r.value;
};

describe('body-linked points and snapshots', () => {
  it('a linked point follows the body; a snapshot keeps the direction of its instant', () => {
    let c: Construction = must(addBodyLinkedPoint(EMPTY_CONSTRUCTION, { body: 'moon', origin: 'topocentric' }, C0)).construction;
    const moon0 = bodyStates(T0, SITE).moon.topocentric;
    c = must(addBodySnapshotPoint(c, moon0.direction, { body: 'moon', origin: 'topocentric', utcMs: T0, site: SITE, distanceKm: moon0.distanceKm })).construction;
    expect(pointDirection(c, 'p1', C0)).toEqual(moon0.direction);
    expect(pointDirection(c, 'p1', C1)).toEqual(bodyStates(T1, SITE).moon.topocentric.direction);
    expect(pointDirection(c, 'p2', C1)).toEqual(moon0.direction); // the snapshot never moves
    expect(getPoint(c, 'p2')?.binding).toBe('inertial');
    expect(getPoint(c, 'p2')?.snapshot?.utcMs).toBe(T0);
    expect(dependsOnObserver(c)).toBe(true);
  });

  it('without body positions a linked point is reported, never guessed', () => {
    const r = addBodyLinkedPoint(EMPTY_CONSTRUCTION, { body: 'sun', origin: 'geocentric' }, { eqjToHorizontal: null });
    expect(!r.ok && r.error.code).toBe('no-ephemeris');
    const c = must(addBodyLinkedPoint(EMPTY_CONSTRUCTION, { body: 'sun', origin: 'geocentric' }, C0)).construction;
    const e = evaluateConstruction(c).p1;
    expect(e?.status === 'invalid' && e.error.code).toBe('no-ephemeris');
  });

  it('a linked point cannot be dragged; freezing turns it into a snapshot without moving it', () => {
    let c = must(addBodyLinkedPoint(EMPTY_CONSTRUCTION, { body: 'sun', origin: 'topocentric' }, C0)).construction;
    expect(movePoint(c, 'p1', u([1, 0, 0]), C0)).toBe(c);
    const sun1 = bodyStates(T1, SITE).sun.topocentric;
    c = must(freezeBodyPoint(c, 'p1', sun1.direction, { body: 'sun', origin: 'topocentric', utcMs: T1, site: SITE, distanceKm: sun1.distanceKm })).construction;
    const p = getPoint(c, 'p1')!;
    expect(p.binding).toBe('inertial');
    expect(p.link).toBeUndefined();
    expect(p.snapshot?.utcMs).toBe(T1);
    expect(pointDirection(c, 'p1', C0)).toEqual(sun1.direction);
  });

  it('moving a snapshot point drops its provenance (it is no longer the body’s direction)', () => {
    const s = bodyStates(T0, SITE).sun.geocentric;
    let c = must(addBodySnapshotPoint(EMPTY_CONSTRUCTION, s.direction, { body: 'sun', origin: 'geocentric', utcMs: T0, site: null, distanceKm: s.distanceKm })).construction;
    c = movePoint(c, 'p1', u([0, 0, 1]));
    expect(getPoint(c, 'p1')?.snapshot).toBeUndefined();
  });

  it('shapes mixing geocentric and topocentric body points are flagged, single-origin ones are not', () => {
    let c = must(addBodyLinkedPoint(EMPTY_CONSTRUCTION, { body: 'sun', origin: 'topocentric' }, C0)).construction;
    c = must(addBodyLinkedPoint(c, { body: 'moon', origin: 'geocentric' }, C0)).construction;
    c = must(addBodyLinkedPoint(c, { body: 'moon', origin: 'topocentric' }, C0)).construction;
    c = must(addPoint(c, u([0, 0, 1]), 'N')).construction;
    c = must(addArc(c, 'p1', 'p2', null, C0)).construction; // topo + geo
    c = must(addArc(c, 'p1', 'p3', null, C0)).construction; // topo + topo
    c = must(addTriangle(c, ['p1', 'p3', 'p4'], C0)).construction; // topo + plain
    expect(mixesOrigins(c, c.objects.a1!)).toBe(true);
    expect(originsOf(c, c.objects.a1!)).toEqual(['geocentric', 'topocentric']);
    expect(mixesOrigins(c, c.objects.a2!)).toBe(false);
    expect(mixesOrigins(c, c.objects.t1!)).toBe(false);
  });

  it('an arc between linked Sun and Moon measures their separation at every instant', () => {
    let c = must(addBodyLinkedPoint(EMPTY_CONSTRUCTION, { body: 'sun', origin: 'geocentric' }, C0)).construction;
    c = must(addBodyLinkedPoint(c, { body: 'moon', origin: 'geocentric' }, C0)).construction;
    c = must(addArc(c, 'p1', 'p2', null, C0)).construction;
    for (const [ctx, t] of [
      [C0, T0],
      [C1, T1],
    ] as const) {
      const e = evaluateConstruction(c, ctx).a1;
      const s = bodyStates(t, SITE);
      const expected = Math.acos(s.sun.geocentric.direction.reduce((acc, v, i) => acc + v * s.moon.geocentric.direction[i]!, 0));
      expect(e?.status === 'ok' && e.kind === 'arc' && Math.abs(e.arc.length - expected)).toBeLessThan(1e-12);
    }
  });
});
