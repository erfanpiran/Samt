import { angularSeparation } from '../geometry/separation';
import type { UnitVec3 } from '../geometry/vector';
import { addArc, addGreatCircle, addPoint, addSmallCircle, addTriangle, type CommandResult, type PointOptions } from './commands';
import { NO_OBSERVER, displayName, getPoint, pointDirection, type Construction, type ObjectId } from './model';

/**
 * Interaction state machine of the construction tools (pure; the store applies its outcomes).
 * - select: click a point or shape to select it (dragging points is handled by the scene/store).
 * - point: click the sphere to add a point.
 * - arc: two points → minor arc; antipodal pair → asks for a guide point (no random arc).
 * - triangle: three points → triangle (invalid sets are explained, nothing is created).
 * - great-circle: two non-degenerate points (antipodal → guide point), or a plane normal entered numerically.
 * - small-circle: a pole point, then a click (radius = angular distance) or a numeric radius.
 * In shape tools, clicking empty sphere creates a point there and uses it.
 */

export type ToolId = 'select' | 'point' | 'arc' | 'triangle' | 'great-circle' | 'small-circle' | 'satellite';
export const TOOL_IDS: readonly ToolId[] = ['select', 'point', 'arc', 'triangle', 'great-circle', 'small-circle', 'satellite'];

export interface ToolState {
  readonly tool: ToolId;
  readonly picks: readonly ObjectId[];
  readonly awaitingGuide: boolean;
}

export const initialToolState = (tool: ToolId = 'select'): ToolState => ({ tool, picks: [], awaitingGuide: false });

export type ToolEvent =
  | { readonly type: 'click-point'; readonly id: ObjectId }
  | { readonly type: 'click-object'; readonly id: ObjectId }
  | { readonly type: 'click-sphere'; readonly direction: UnitVec3 }
  | { readonly type: 'click-outside' };

export type ToolMessageKind = 'info' | 'success' | 'warning' | 'error';
export interface ToolMessage {
  readonly kind: ToolMessageKind;
  /** i18n key, e.g. 'msg.arcAdded' or 'err.collinear-vertices'. */
  readonly key: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

export interface ToolOutcome {
  readonly toolState: ToolState;
  readonly construction?: Construction;
  readonly historyLabel?: string;
  readonly selection?: readonly ObjectId[];
  readonly message?: ToolMessage;
}

const NEEDED: Readonly<Record<ToolId, number>> = { select: 0, point: 0, arc: 2, triangle: 3, 'great-circle': 2, 'small-circle': 1, satellite: 0 };

export function errorMessage(code: string): ToolMessage {
  return { kind: 'error', key: `err.${code}` };
}

/** Instruction key for the current state (shown next to the tool buttons and on the sphere). */
export function toolInstruction(state: ToolState): { key: string; params?: Record<string, number> } {
  switch (state.tool) {
    case 'select':
      return { key: 'tool.select.hint' };
    case 'point':
      return { key: 'tool.point.hint' };
    case 'arc':
      return state.awaitingGuide ? { key: 'tool.arc.guide' } : { key: state.picks.length === 0 ? 'tool.arc.first' : 'tool.arc.second' };
    case 'triangle':
      return { key: 'tool.triangle.hint', params: { n: state.picks.length + 1 } };
    case 'great-circle':
      return state.awaitingGuide ? { key: 'tool.gc.guide' } : { key: state.picks.length === 0 ? 'tool.gc.first' : 'tool.gc.second' };
    case 'small-circle':
      return { key: state.picks.length === 0 ? 'tool.sc.pole' : 'tool.sc.radius' };
    case 'satellite':
      return { key: 'tool.satellite.hint' };
  }
}

interface Picked {
  readonly construction: Construction;
  readonly pointId: ObjectId;
  readonly created: boolean;
}

function pickOrCreate(construction: Construction, event: ToolEvent, options: PointOptions): Picked | null {
  if (event.type === 'click-point') return getPoint(construction, event.id) ? { construction, pointId: event.id, created: false } : null;
  if (event.type === 'click-sphere') {
    const added = addPoint(construction, event.direction, undefined, options);
    return added.ok ? { construction: added.construction, pointId: added.id, created: true } : null;
  }
  return null;
}

function finish(state: ToolState, picked: Picked, result: CommandResult, label: string, successKey: string): ToolOutcome {
  if (result.ok) {
    const object = result.construction.objects[result.id];
    return {
      toolState: { ...state, picks: [], awaitingGuide: false },
      construction: result.construction,
      historyLabel: picked.created ? `point + ${label}` : label,
      selection: [result.id],
      message: { kind: 'success', key: successKey, params: { name: object ? displayName(result.construction, object) : result.id } },
    };
  }
  // Keep a newly created point (it is a valid object of its own), but do not create the failed shape.
  return {
    toolState: { ...state, picks: [], awaitingGuide: false },
    ...(picked.created ? { construction: picked.construction, historyLabel: 'point' } : {}),
    message: errorMessage(result.error.code),
  };
}

/**
 * `options.binding` is the binding of points created by clicks (default inertial); `options.context` resolves
 * horizon-bound points to EQJ (default NO_OBSERVER).
 */
export function applyToolEvent(construction: Construction, state: ToolState, event: ToolEvent, options: PointOptions = {}): ToolOutcome {
  const context = options.context ?? NO_OBSERVER;
  if (event.type === 'click-outside') {
    // Clicking outside the sphere never creates anything; in select mode it clears the selection.
    return state.tool === 'select' ? { toolState: state, selection: [] } : { toolState: state, message: { kind: 'info', key: 'msg.outside' } };
  }

  switch (state.tool) {
    case 'select':
    case 'satellite': {
      if (event.type === 'click-point' || event.type === 'click-object') return { toolState: state, selection: [event.id] };
      return { toolState: state, selection: [] };
    }

    case 'point': {
      if (event.type === 'click-point') return { toolState: state, selection: [event.id], message: { kind: 'info', key: 'msg.pointExists' } };
      if (event.type !== 'click-sphere') return { toolState: state };
      const added = addPoint(construction, event.direction, undefined, options);
      if (!added.ok) return { toolState: state, message: errorMessage(added.error.code) };
      const point = getPoint(added.construction, added.id);
      return {
        toolState: state,
        construction: added.construction,
        historyLabel: 'point',
        selection: [added.id],
        message: { kind: 'success', key: 'msg.pointAdded', params: { name: point?.label ?? added.id } },
      };
    }

    case 'small-circle': {
      const poleId = state.picks[0];
      if (!poleId) {
        const picked = pickOrCreate(construction, event, options);
        if (!picked) return { toolState: state };
        return {
          toolState: { ...state, picks: [picked.pointId] },
          ...(picked.created ? { construction: picked.construction, historyLabel: 'point' } : {}),
          selection: [picked.pointId],
          message: { kind: 'info', key: 'msg.polePicked', params: { name: getPoint(picked.construction, picked.pointId)?.label ?? '' } },
        };
      }
      const pole = pointDirection(construction, poleId, context);
      if (!pole) return { toolState: initialToolState('small-circle'), message: errorMessage('missing-reference') };
      let target: UnitVec3 | null = null;
      if (event.type === 'click-sphere') target = event.direction;
      if (event.type === 'click-point') target = pointDirection(construction, event.id, context);
      if (!target) return { toolState: state };
      const rho = angularSeparation(pole, target);
      const result = addSmallCircle(construction, { kind: 'point', pointId: poleId }, rho, context);
      return finish(state, { construction, pointId: poleId, created: false }, result, 'small circle', 'msg.smallCircleAdded');
    }

    case 'arc':
    case 'triangle':
    case 'great-circle': {
      const picked = pickOrCreate(construction, event, options);
      if (!picked) return { toolState: state };
      const base = picked.construction;

      if (state.awaitingGuide) {
        const [a, b] = state.picks as [ObjectId, ObjectId];
        const result =
          state.tool === 'arc'
            ? addArc(base, a, b, { kind: 'point', pointId: picked.pointId }, context)
            : addGreatCircle(base, { kind: 'points', a, b, guide: picked.pointId }, context);
        return finish(state, picked, result, state.tool === 'arc' ? 'arc' : 'great circle', state.tool === 'arc' ? 'msg.arcAdded' : 'msg.greatCircleAdded');
      }

      if (state.picks.includes(picked.pointId)) {
        return { toolState: state, message: { kind: 'error', key: 'msg.samePoint' } };
      }
      const picks = [...state.picks, picked.pointId];
      const createdPart = picked.created ? { construction: base, historyLabel: 'point' } : {};
      if (picks.length < NEEDED[state.tool]) {
        return {
          toolState: { ...state, picks },
          ...createdPart,
          selection: picks,
          message: { kind: 'info', key: 'msg.picked', params: { name: getPoint(base, picked.pointId)?.label ?? '', count: picks.length, needed: NEEDED[state.tool] } },
        };
      }

      if (state.tool === 'triangle') {
        return finish(state, picked, addTriangle(base, picks as unknown as [ObjectId, ObjectId, ObjectId], context), 'triangle', 'msg.triangleAdded');
      }
      const [a, b] = picks as [ObjectId, ObjectId];
      const result = state.tool === 'arc' ? addArc(base, a, b, null, context) : addGreatCircle(base, { kind: 'points', a, b, guide: null }, context);
      if (!result.ok && result.error.code === 'antipodal-points') {
        // No random arc: ask for a guide point (or a numerically entered plane).
        return {
          toolState: { ...state, picks, awaitingGuide: true },
          ...createdPart,
          selection: picks,
          message: { kind: 'info', key: state.tool === 'arc' ? 'msg.needGuideArc' : 'msg.needGuideCircle' },
        };
      }
      return finish(state, picked, result, state.tool === 'arc' ? 'arc' : 'great circle', state.tool === 'arc' ? 'msg.arcAdded' : 'msg.greatCircleAdded');
    }
  }
}
