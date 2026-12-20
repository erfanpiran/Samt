import { describe, expect, it } from 'vitest';
import {
  EMPTY_CONSTRUCTION,
  addArc,
  addGreatCircle,
  addPoint,
  addSmallCircle,
  addTriangle,
  buildExample,
  deleteObjects,
  dependentsOf,
  displayName,
  evaluateConstruction,
  movePoint,
  nextPointLabel,
  renameObject,
  type Construction,
  type ObjectId,
} from '../../../src/core/construction';
import { unitVector, type UnitVec3 } from '../../../src/core/geometry';

const u = (v: readonly [number, number, number]): UnitVec3 => {
  const r = unitVector(v);
  if (!r.ok) throw new Error('bad');
  return r.value;
};

function build(): { c: Construction; a: ObjectId; b: ObjectId; cc: ObjectId; ab: ObjectId; tri: ObjectId; gc: ObjectId; sc: ObjectId } {
  let c = EMPTY_CONSTRUCTION;
  const add = (v: readonly [number, number, number]): ObjectId => {
    const r = addPoint(c, u(v));
    if (!r.ok) throw new Error('add');
    c = r.construction;
    return r.id;
  };
  const a = add([1, 0, 0]);
  const b = add([0, 1, 0]);
  const cc = add([0, 0, 1]);
  const step = (r: ReturnType<typeof addArc>): ObjectId => {
    if (!r.ok) throw new Error(r.error.code);
    c = r.construction;
    return r.id;
  };
  const ab = step(addArc(c, a, b));
  const tri = step(addTriangle(c, [a, b, cc]));
  const gc = step(addGreatCircle(c, { kind: 'points', a, b: cc, guide: null }));
  const sc = step(addSmallCircle(c, { kind: 'point', pointId: cc }, Math.PI / 4));
  return { c, a, b, cc, ab, tri, gc, sc };
}

describe('scene-object model', () => {
  it('assigns stable ids and automatic point labels A, B, C …', () => {
    const { c, a, b, cc, ab, tri, gc, sc } = build();
    expect([a, b, cc, ab, tri, gc, sc]).toEqual(['p1', 'p2', 'p3', 'a1', 't1', 'g1', 's1']);
    expect(c.order).toEqual(['p1', 'p2', 'p3', 'a1', 't1', 'g1', 's1']);
    expect(nextPointLabel(c)).toBe('D');
    expect(displayName(c, c.objects[ab]!)).toBe('AB');
    expect(displayName(c, c.objects[tri]!)).toBe('ABC');
  });

  it('labels continue A2 … after Z', () => {
    let c = EMPTY_CONSTRUCTION;
    for (let i = 0; i < 27; i += 1) {
      const r = addPoint(c, u([1, i, 1]));
      if (r.ok) c = r.construction;
    }
    const labels = c.order.map((id) => (c.objects[id] as { label: string }).label);
    expect(labels[25]).toBe('Z');
    expect(labels[26]).toBe('A2');
  });

  it('measurements are derived from the P02 core (octant: 270°, π/2 sr)', () => {
    const { c, tri } = build();
    const e = evaluateConstruction(c)[tri]!;
    expect(e.status).toBe('ok');
    if (e.status === 'ok' && e.kind === 'triangle') {
      expect((e.triangle.angleSum * 180) / Math.PI).toBeCloseTo(270, 10);
      expect(e.triangle.solidAngle).toBeCloseTo(Math.PI / 2, 14);
    }
  });

  it('moving a point updates every dependent measurement (no stale values)', () => {
    const { c, cc, tri, gc, sc } = build();
    const moved = movePoint(c, cc, u([1, 1, 1]));
    const e = evaluateConstruction(moved);
    const t = e[tri]!;
    if (t.status === 'ok' && t.kind === 'triangle') expect((t.triangle.angleSum * 180) / Math.PI).not.toBeCloseTo(270, 3);
    const s = e[sc]!;
    if (s.status === 'ok' && s.kind === 'small-circle') expect(s.circle.pole[0]).toBeCloseTo(1 / Math.sqrt(3), 14);
    const g = e[gc]!;
    expect(g.status).toBe('ok');
    expect(c.objects[cc]).not.toBe(moved.objects[cc]); // immutable update
  });

  it('an edit that makes a dependent invalid keeps the object and reports why (numbers disappear)', () => {
    const { c, cc, tri } = build();
    const collinear = movePoint(c, cc, u([1, 1, 0])); // C onto the great circle through A and B
    const t = evaluateConstruction(collinear)[tri]!;
    expect(t.status).toBe('invalid');
    if (t.status === 'invalid') expect(t.error.code).toBe('collinear-vertices');
    expect(collinear.objects[tri]).toBeDefined();
  });

  it('rename: points keep a non-empty label; shapes can clear theirs', () => {
    const { c, a, ab } = build();
    expect((renameObject(c, a, '  Vega ').objects[a] as { label: string }).label).toBe('Vega');
    expect((renameObject(c, a, '   ').objects[a] as { label: string }).label).toBe('A');
    expect(displayName(renameObject(c, ab, 'my arc'), renameObject(c, ab, 'my arc').objects[ab]!)).toBe('my arc');
    expect(displayName(renameObject(c, ab, ''), c.objects[ab]!)).toBe('AB');
  });
});

describe('creation validation (invalid objects are never created)', () => {
  it('rejects coincident and antipodal arcs, collinear triangles, degenerate circles', () => {
    let c = EMPTY_CONSTRUCTION;
    const ids: ObjectId[] = [];
    for (const v of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [1, 1, 0]] as const) {
      const r = addPoint(c, u(v));
      if (r.ok) {
        c = r.construction;
        ids.push(r.id);
      }
    }
    const [x, minusX, y, xy] = ids as [ObjectId, ObjectId, ObjectId, ObjectId];
    const arcSame = addArc(c, x, x);
    expect(!arcSame.ok && arcSame.error.code).toBe('coincident-points');
    const antipodal = addArc(c, x, minusX);
    expect(!antipodal.ok && antipodal.error.code).toBe('antipodal-points');
    const guided = addArc(c, x, minusX, { kind: 'point', pointId: y });
    expect(guided.ok).toBe(true);
    const flat = addTriangle(c, [x, y, xy]);
    expect(!flat.ok && flat.error.code).toBe('collinear-vertices');
    expect(addSmallCircle(c, { kind: 'point', pointId: x }, 0).ok).toBe(false);
    expect(addSmallCircle(c, { kind: 'point', pointId: x }, Math.PI).ok).toBe(false);
    const missing = addArc(c, x, 'p99');
    expect(!missing.ok && missing.error.code).toBe('missing-reference');
    expect(addGreatCircle(c, { kind: 'normal', normal: u([0, 0, 1]) }).ok).toBe(true);
    const gcAnti = addGreatCircle(c, { kind: 'points', a: x, b: minusX, guide: null });
    expect(!gcAnti.ok && gcAnti.error.code).toBe('antipodal-points');
    expect(addGreatCircle(c, { kind: 'points', a: x, b: minusX, guide: y }).ok).toBe(true);
  });
});

describe('deletion policy: cascade, no dangling references', () => {
  it('deleting a point deletes everything that depends on it (incl. guides and poles), not unrelated objects', () => {
    const { c, a, cc, ab, tri, gc, sc } = build();
    expect(dependentsOf(c, [cc])).toEqual([tri, gc, sc]);
    const { construction, deleted } = deleteObjects(c, [cc]);
    expect(deleted).toEqual([cc, tri, gc, sc]);
    expect(construction.objects[ab]).toBeDefined();
    expect(construction.objects[a]).toBeDefined();
    // no remaining object references a missing id
    const evaluation = evaluateConstruction(construction);
    for (const e of Object.values(evaluation)) expect(e.status).toBe('ok');
  });

  it('deleting a shape never deletes its points; deleting unknown ids is a no-op', () => {
    const { c, tri, a, b } = build();
    const { construction, deleted } = deleteObjects(c, [tri]);
    expect(deleted).toEqual([tri]);
    expect(construction.objects[a] && construction.objects[b]).toBeTruthy();
    expect(deleteObjects(c, ['zz']).construction).toBe(c);
  });

  it('guide points are dependencies of guided arcs', () => {
    let c = EMPTY_CONSTRUCTION;
    const ids: ObjectId[] = [];
    for (const v of [[1, 0, 0], [-1, 0, 0], [0, 0, 1]] as const) {
      const r = addPoint(c, u(v));
      if (r.ok) {
        c = r.construction;
        ids.push(r.id);
      }
    }
    const arc = addArc(c, ids[0]!, ids[1]!, { kind: 'point', pointId: ids[2]! });
    if (!arc.ok) throw new Error('arc');
    expect(deleteObjects(arc.construction, [ids[2]!]).deleted).toEqual([ids[2], arc.id]);
  });
});

describe('examples', () => {
  it('octant example: triangle selected, angle sum 270°', () => {
    const { construction, select } = buildExample('octant');
    expect(construction.order).toHaveLength(7);
    const t = evaluateConstruction(construction)[select[0]!]!;
    expect(t.status === 'ok' && t.kind === 'triangle' && Math.round((t.triangle.angleSum * 180) / Math.PI * 1e9) / 1e9).toBe(270);
  });

  it('great vs small circle example: ρ = 45° small circle and a great circle through two of its points', () => {
    const { construction, select } = buildExample('great-vs-small');
    const e = evaluateConstruction(construction);
    const sc = e[select[0]!]!;
    expect(sc.status === 'ok' && sc.kind === 'small-circle' && sc.circle.classification).toBe('small');
    const kinds = Object.values(e).map((o) => o.kind).sort();
    expect(kinds).toEqual(['arc', 'great-circle', 'point', 'point', 'point', 'small-circle']);
    for (const o of Object.values(e)) expect(o.status).toBe('ok');
  });
});
