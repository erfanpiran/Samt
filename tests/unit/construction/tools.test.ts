import { describe, expect, it } from 'vitest';
import { EMPTY_CONSTRUCTION, addPoint, applyToolEvent, initialToolState, toolInstruction, type Construction, type ObjectId, type ToolEvent, type ToolState } from '../../../src/core/construction';
import { unitVector, type UnitVec3 } from '../../../src/core/geometry';

const u = (v: readonly [number, number, number]): UnitVec3 => {
  const r = unitVector(v);
  if (!r.ok) throw new Error('bad');
  return r.value;
};

function run(c: Construction, state: ToolState, events: ToolEvent[]): { c: Construction; state: ToolState; messages: string[]; selection: readonly ObjectId[] } {
  const messages: string[] = [];
  let selection: readonly ObjectId[] = [];
  for (const event of events) {
    const out = applyToolEvent(c, state, event);
    if (out.construction) c = out.construction;
    state = out.toolState;
    if (out.message) messages.push(out.message.key);
    if (out.selection) selection = out.selection;
  }
  return { c, state, messages, selection };
}

function withPoints(vectors: readonly (readonly [number, number, number])[]): { c: Construction; ids: ObjectId[] } {
  let c = EMPTY_CONSTRUCTION;
  const ids: ObjectId[] = [];
  for (const v of vectors) {
    const r = addPoint(c, u(v));
    if (r.ok) {
      c = r.construction;
      ids.push(r.id);
    }
  }
  return { c, ids };
}

describe('tool state machine', () => {
  it('point tool: clicks on the sphere add points; clicks outside add nothing', () => {
    const r = run(EMPTY_CONSTRUCTION, initialToolState('point'), [
      { type: 'click-sphere', direction: u([1, 0, 0]) },
      { type: 'click-outside' },
      { type: 'click-sphere', direction: u([0, 1, 0]) },
    ]);
    expect(r.c.order).toEqual(['p1', 'p2']);
    expect(r.messages).toEqual(['msg.pointAdded', 'msg.outside', 'msg.pointAdded']);
  });

  it('arc tool: pick two existing points → arc; picking the same point twice is refused', () => {
    const { c, ids } = withPoints([[1, 0, 0], [0, 1, 0]]);
    const r = run(c, initialToolState('arc'), [
      { type: 'click-point', id: ids[0]! },
      { type: 'click-point', id: ids[0]! },
      { type: 'click-point', id: ids[1]! },
    ]);
    expect(r.messages).toEqual(['msg.picked', 'msg.samePoint', 'msg.arcAdded']);
    expect(r.c.order).toContain('a1');
    expect(r.state.picks).toEqual([]);
    expect(r.selection).toEqual(['a1']);
  });

  it('arc tool: an antipodal pair asks for a guide point instead of drawing a random arc', () => {
    const { c, ids } = withPoints([[1, 0, 0], [-1, 0, 0], [0, 0, 1]]);
    const first = run(c, initialToolState('arc'), [{ type: 'click-point', id: ids[0]! }, { type: 'click-point', id: ids[1]! }]);
    expect(first.messages.at(-1)).toBe('msg.needGuideArc');
    expect(first.state.awaitingGuide).toBe(true);
    expect(first.c.order).not.toContain('a1');
    expect(toolInstruction(first.state).key).toBe('tool.arc.guide');
    const done = run(first.c, first.state, [{ type: 'click-point', id: ids[2]! }]);
    expect(done.messages).toEqual(['msg.arcAdded']);
    const arc = done.c.objects['a1'];
    expect(arc?.kind === 'arc' && arc.guide).toEqual({ kind: 'point', pointId: ids[2] });
  });

  it('triangle tool: clicking empty sphere creates the points; a collinear set is explained and not created', () => {
    const r = run(EMPTY_CONSTRUCTION, initialToolState('triangle'), [
      { type: 'click-sphere', direction: u([1, 0, 0]) },
      { type: 'click-sphere', direction: u([0, 1, 0]) },
      { type: 'click-sphere', direction: u([0, 0, 1]) },
    ]);
    expect(r.c.order).toEqual(['p1', 'p2', 'p3', 't1']);
    const bad = run(r.c, initialToolState('triangle'), [
      { type: 'click-point', id: 'p1' },
      { type: 'click-point', id: 'p2' },
      { type: 'click-sphere', direction: u([1, 1, 0]) },
    ]);
    expect(bad.messages.at(-1)).toBe('err.collinear-vertices');
    expect(bad.c.order).toEqual(['p1', 'p2', 'p3', 't1', 'p4']); // the new point stays, no triangle
  });

  it('great-circle tool: two points → circle; antipodal → guide point', () => {
    const { c, ids } = withPoints([[1, 0, 0], [-1, 0, 0], [0, 1, 0]]);
    const r = run(c, initialToolState('great-circle'), [
      { type: 'click-point', id: ids[0]! },
      { type: 'click-point', id: ids[1]! },
      { type: 'click-point', id: ids[2]! },
    ]);
    expect(r.messages).toEqual(['msg.picked', 'msg.needGuideCircle', 'msg.greatCircleAdded']);
    expect(r.c.order).toContain('g1');
  });

  it('small-circle tool: pole, then a click sets ρ = angular distance', () => {
    const { c, ids } = withPoints([[0, 0, 1]]);
    const r = run(c, initialToolState('small-circle'), [
      { type: 'click-point', id: ids[0]! },
      { type: 'click-sphere', direction: u([1, 0, 1]) },
    ]);
    expect(r.messages).toEqual(['msg.polePicked', 'msg.smallCircleAdded']);
    const sc = r.c.objects['s1'];
    expect(sc?.kind === 'small-circle' && sc.angularRadius).toBeCloseTo(Math.PI / 4, 14);
    expect(r.c.order).not.toContain('p2'); // the radius click does not create a point
  });

  it('select tool: click selects, click on empty sphere or outside clears', () => {
    const { c, ids } = withPoints([[1, 0, 0]]);
    expect(run(c, initialToolState('select'), [{ type: 'click-point', id: ids[0]! }]).selection).toEqual([ids[0]]);
    expect(run(c, initialToolState('select'), [{ type: 'click-point', id: ids[0]! }, { type: 'click-outside' }]).selection).toEqual([]);
    expect(run(c, initialToolState('select'), [{ type: 'click-sphere', direction: u([0, 1, 0]) }]).c).toBe(c);
  });
});
