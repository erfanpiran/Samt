import { create } from 'zustand';
import {
  EMPTY_CONSTRUCTION,
  addArc,
  addBodyLinkedPoint,
  addBodySnapshotPoint,
  addGreatCircle,
  addPoint,
  addSatelliteLinkedPoint,
  addSmallCircle,
  addTriangle,
  applyToolEvent,
  buildExample,
  canRedo,
  canUndo,
  createHistory,
  deleteObjects,
  dependsOnObserver,
  displayName,
  errorMessage,
  evaluateConstruction,
  freezeBodyPoint,
  getPoint,
  mixesOrigins,
  initialToolState,
  movePoint,
  pushHistory,
  rebindPoint,
  redo,
  renameObject,
  storeVector,
  undo,
  type Binding,
  type BindingContext,
  type BodyLink,
  type Construction,
  type Evaluation,
  type ExampleId,
  type History,
  type ObjectId,
  type PointColorId,
  type ToolEvent,
  type ToolId,
  type ToolMessage,
  type ToolState,
} from '../core/construction';
import { normalizeKnownNonZero, type Radians, type UnitVec3 } from '../core/geometry/vector';
import { propagateKepler } from '../core/orbital/kepler';
import { useAnalyticalSatelliteStore } from './analyticalSatelliteStore';
import { useObserverStore } from './observerStore';

export type LengthUnit = 'km' | 'm' | 'AU';

export interface RadiusOption {
  /** Celestial default is OFF: angles and steradians only. */
  readonly enabled: boolean;
  readonly value: number;
  readonly unit: LengthUnit;
}

export interface ConstructionState {
  history: History<Construction>;
  /** Live construction while a point is being dragged (committed as ONE history entry on release). */
  transient: Construction | null;
  /** Always the evaluation of the construction currently shown (transient ?? present). */
  evaluation: Evaluation;
  toolState: ToolState;
  selection: readonly ObjectId[];
  message: ToolMessage | null;
  farSide: boolean;
  radius: RadiusOption;
  /** Binding of new points and numerically entered poles/normals (default inertial). */
  newBinding: Binding;
  /** Selected display color swatch for newly placed points (both Exact & Click-on-sphere). */
  newPointColor: PointColorId;
  /** Session-only single interactively added arc/circle ID (for progressive reveal animation). */
  lastAddedArcId: ObjectId | null;
  addedArcSeq: number;

  setTool(tool: ToolId): void;
  cancelTool(): void;
  handleToolEvent(event: ToolEvent): void;
  select(ids: readonly ObjectId[]): void;
  beginPointDrag(id: ObjectId): void;
  dragPoint(id: ObjectId, direction: UnitVec3): void;
  endPointDrag(): void;
  /** Directions are EQJ; each object keeps (or, for new objects, gets `newBinding` as) its binding. */
  movePointTo(id: ObjectId, direction: UnitVec3): void;
  addPointAt(direction: UnitVec3, options?: { readonly label?: string; readonly color?: PointColorId }): void;
  addSolvedTriangle(vertices: readonly [UnitVec3, UnitVec3, UnitVec3]): boolean;
  addGreatCircleFromNormal(normal: UnitVec3): void;
  addArcWithNormalGuide(normal: UnitVec3): void;
  addSmallCircleNumeric(pole: { pointId: ObjectId } | { direction: UnitVec3 }, angularRadius: Radians): void;
  rebind(id: ObjectId, binding: Binding): void;
  /** P05: a point that follows the Sun/Moon (explicit origin). */
  addBodyLinkedPoint(link: BodyLink): void;
  /** Stage 3: a point dynamically anchored to a Keplerian satellite (moves live every frame). */
  addSatelliteLinkedPoint(satelliteId: string, label?: string): void;
  /** P05: an inertial point at the body's current direction, with time/origin/site/distance provenance. */
  addBodySnapshot(link: BodyLink): void;
  /** P05: turns a body-linked point into a snapshot at the current instant (does not move it now). */
  freezeBodyPoint(id: ObjectId): void;
  setNewBinding(binding: Binding): void;
  setNewPointColor(color: PointColorId): void;
  /** Re-evaluates after the observer or instant changed (inertial objects stay fixed in EQJ, horizon ones in ENU). */
  reevaluate(): void;
  rename(id: ObjectId, label: string): void;
  deleteSelection(): void;
  undo(): void;
  redo(): void;
  loadExample(id: ExampleId): void;
  setFarSide(enabled: boolean): void;
  setRadius(radius: Partial<RadiusOption>): void;
  clearMessage(): void;
  clearAll(): void;
}

export const currentConstruction = (state: Pick<ConstructionState, 'history' | 'transient'>): Construction => state.transient ?? state.history.present;

function filterSelection(construction: Construction, selection: readonly ObjectId[]): ObjectId[] {
  return selection.filter((id) => construction.objects[id]);
}

/** Observer context of the current site and instant (resolves horizon-bound & live satellite vectors). */
const observerContext = (): BindingContext => {
  const obs = useObserverStore.getState();
  const sats = useAnalyticalSatelliteStore.getState().satellites;
  if (sats.length === 0) return obs.context;
  const satelliteDirections: Record<string, UnitVec3> = {};
  for (const sat of sats) {
    const st = propagateKepler(sat, obs.utcMs);
    satelliteDirections[sat.id] = normalizeKnownNonZero([st.unitEqj[0], st.unitEqj[1], st.unitEqj[2]]);
  }
  return { ...obs.context, satelliteDirections };
};

export const useConstructionStore = create<ConstructionState>()((set, get) => {
  /** Records a committed change, re-evaluates, and keeps selection/picks free of deleted ids. */
  const commit = (next: Construction, label: string, extra: Partial<ConstructionState> = {}): void => {
    // Never mix geocentric and topocentric body data silently: a new or changed object that does so is flagged.
    const added = next.order.filter((id) => !get().history.present.objects[id]);
    const mixed = added.map((id) => next.objects[id]).find((o) => o && o.kind !== 'point' && mixesOrigins(next, o));
    if (mixed) extra = { ...extra, message: { kind: 'warning', key: 'msg.mixedOrigins', params: { name: displayName(next, mixed) } } };
    const history = pushHistory(get().history, next, label);
    const toolState = extra.toolState ?? get().toolState;
    const addedCurves =
      label === 'arc' || label === 'great circle' || label === 'small circle'
        ? added.filter((id) => {
            const kind = next.objects[id]?.kind;
            return kind === 'arc' || kind === 'great-circle' || kind === 'small-circle';
          })
        : [];
    const singleArcId = addedCurves.length === 1 ? addedCurves[0]! : null;
    set({
      ...extra,
      history,
      transient: null,
      evaluation: evaluateConstruction(history.present, observerContext()),
      selection: filterSelection(history.present, extra.selection ?? get().selection),
      toolState: { ...toolState, picks: toolState.picks.filter((id) => history.present.objects[id]) },
      lastAddedArcId: singleArcId,
      addedArcSeq: singleArcId ? get().addedArcSeq + 1 : get().addedArcSeq,
    });
  };

  const fail = (code: string): void => set({ message: errorMessage(code) });
  /** EQJ direction → vector stored for the binding of new numeric poles/normals. */
  const stored = (direction: UnitVec3): { vector: UnitVec3; binding: Binding } | null => {
    const binding = get().newBinding;
    const vector = storeVector(observerContext(), binding, direction);
    return vector ? { vector, binding } : null;
  };

  return {
    history: createHistory(EMPTY_CONSTRUCTION),
    transient: null,
    evaluation: {},
    toolState: initialToolState('select'),
    selection: [],
    message: null,
    farSide: false,
    radius: { enabled: false, value: 1, unit: 'km' },
    newBinding: 'inertial',
    newPointColor: 'default',
    lastAddedArcId: null,
    addedArcSeq: 0,

    setTool: (tool) => set({ toolState: initialToolState(tool), message: null }),
    cancelTool: () => {
      const { toolState } = get();
      if (toolState.picks.length > 0 || toolState.awaitingGuide) set({ toolState: initialToolState(toolState.tool), message: null });
      else set({ toolState: initialToolState('select'), message: null });
    },

    handleToolEvent: (event) => {
      const state = get();
      const outcome = applyToolEvent(currentConstruction(state), state.toolState, event, {
        binding: state.newBinding,
        context: observerContext(),
        ...(state.newPointColor !== 'default' ? { color: state.newPointColor } : {}),
      });
      if (outcome.construction) {
        commit(outcome.construction, outcome.historyLabel ?? 'change', {
          toolState: outcome.toolState,
          message: outcome.message ?? null,
          ...(outcome.selection ? { selection: outcome.selection } : {}),
        });
      } else {
        set({
          toolState: outcome.toolState,
          message: outcome.message ?? (event.type === 'click-outside' ? null : state.message),
          ...(outcome.selection ? { selection: outcome.selection } : {}),
        });
      }
    },

    select: (ids) => set({ selection: filterSelection(currentConstruction(get()), ids) }),

    beginPointDrag: (id) => {
      const present = get().history.present;
      const point = getPoint(present, id);
      if (!point) return;
      if (point.binding === 'body') {
        set({ selection: [id], message: { kind: 'info', key: 'msg.bodyLinkedNoDrag', params: { name: point.label } } });
        return;
      }
      if (point.binding === 'satellite') {
        set({ selection: [id], message: { kind: 'info', key: 'msg.satelliteLinkedNoDrag', params: { name: point.label } } });
        return;
      }
      if (point.binding === 'pole-of-date') { set({ selection: [id], message: { kind: 'info', key: 'msg.poleNoDrag' } }); return; }
      set({ transient: present, selection: [id], message: null });
    },
    dragPoint: (id, direction) => {
      const base = get().transient;
      if (!base) return;
      const next = movePoint(base, id, direction, observerContext());
      set({ transient: next, evaluation: evaluateConstruction(next, observerContext()) });
    },
    endPointDrag: () => {
      const { transient, history } = get();
      if (!transient) return;
      if (transient === history.present) {
        set({ transient: null });
        return;
      }
      commit(transient, 'move point');
    },

    movePointTo: (id, direction) => {
      const present = get().history.present;
      if (!getPoint(present, id)) return;
      commit(movePoint(present, id, direction, observerContext()), 'move point', { message: { kind: 'success', key: 'msg.moved', params: { name: getPoint(present, id)?.label ?? id } } });
    },

    addPointAt: (direction, options) => {
      const color = options?.color ?? get().newPointColor;
      const result = addPoint(get().history.present, direction, options?.label, {
        binding: get().newBinding,
        context: observerContext(),
        ...(color && color !== 'default' ? { color } : {}),
      });
      if (!result.ok) return fail(result.error.code);
      commit(result.construction, 'point', {
        selection: [result.id],
        message: { kind: 'success', key: 'msg.pointAdded', params: { name: getPoint(result.construction, result.id)?.label ?? '' } },
      });
    },

    addSolvedTriangle: (vertices) => {
      let next = get().history.present;
      const ids: ObjectId[] = [];
      for (const [index, direction] of vertices.entries()) {
        const point = addPoint(next, direction, ['A', 'B', 'C'][index], { binding: 'inertial', context: observerContext() });
        if (!point.ok) { fail(point.error.code); return false; }
        next = point.construction; ids.push(point.id);
      }
      const triangle = addTriangle(next, ids as [ObjectId, ObjectId, ObjectId], observerContext());
      if (!triangle.ok) { fail(triangle.error.code); return false; }
      commit(triangle.construction, 'solved triangle', { selection: [triangle.id], toolState: initialToolState('select'), message: null });
      return true;
    },

    addGreatCircleFromNormal: (normal) => {
      const anchor = stored(normal);
      if (!anchor) return fail('no-observer');
      const result = addGreatCircle(get().history.present, { kind: 'normal', normal: anchor.vector, binding: anchor.binding }, observerContext());
      if (!result.ok) return fail(result.error.code);
      const object = result.construction.objects[result.id];
      commit(result.construction, 'great circle', {
        selection: [result.id],
        toolState: initialToolState(get().toolState.tool),
        message: { kind: 'success', key: 'msg.greatCircleAdded', params: { name: object ? displayName(result.construction, object) : '' } },
      });
    },

    addArcWithNormalGuide: (normal) => {
      const { toolState, history } = get();
      const [a, b] = toolState.picks;
      if (toolState.tool !== 'arc' || !toolState.awaitingGuide || !a || !b) return;
      const anchor = stored(normal);
      if (!anchor) return fail('no-observer');
      const result = addArc(history.present, a, b, { kind: 'normal', normal: anchor.vector, binding: anchor.binding }, observerContext());
      if (!result.ok) return fail(result.error.code);
      const object = result.construction.objects[result.id];
      commit(result.construction, 'arc', {
        selection: [result.id],
        toolState: initialToolState('arc'),
        message: { kind: 'success', key: 'msg.arcAdded', params: { name: object ? displayName(result.construction, object) : '' } },
      });
    },

    addSmallCircleNumeric: (pole, angularRadius) => {
      let ref: { kind: 'point'; pointId: ObjectId } | { kind: 'direction'; direction: UnitVec3; binding: Binding };
      if ('pointId' in pole) ref = { kind: 'point', pointId: pole.pointId };
      else {
        const anchor = stored(pole.direction);
        if (!anchor) return fail('no-observer');
        ref = { kind: 'direction', direction: anchor.vector, binding: anchor.binding };
      }
      const result = addSmallCircle(get().history.present, ref, angularRadius, observerContext());
      if (!result.ok) return fail(result.error.code);
      const object = result.construction.objects[result.id];
      commit(result.construction, 'small circle', {
        selection: [result.id],
        toolState: initialToolState(get().toolState.tool),
        message: { kind: 'success', key: 'msg.smallCircleAdded', params: { name: object ? displayName(result.construction, object) : '' } },
      });
    },

    rebind: (id, binding) => {
      const present = get().history.present;
      const result = rebindPoint(present, id, binding, observerContext());
      if (!result.ok) return fail(result.error.code);
      if (result.construction === present) return;
      commit(result.construction, binding === 'horizon' ? 'bind to horizon' : 'bind to sky', {
        message: { kind: 'success', key: binding === 'horizon' ? 'msg.boundHorizon' : 'msg.boundInertial', params: { name: getPoint(present, id)?.label ?? id } },
      });
    },

    setNewBinding: (binding) => set({ newBinding: binding }),
    setNewPointColor: (newPointColor) => set({ newPointColor }),

    addBodyLinkedPoint: (link) => {
      const result = addBodyLinkedPoint(get().history.present, link, observerContext());
      if (!result.ok) return fail(result.error.code);
      commit(result.construction, 'body-linked point', {
        selection: [result.id],
        message: { kind: 'success', key: 'msg.bodyLinkedAdded', params: { name: getPoint(result.construction, result.id)?.label ?? '' } },
      });
    },

    addSatelliteLinkedPoint: (satelliteId, label) => {
      const ctx = observerContext();
      const dir = ctx.satelliteDirections?.[satelliteId];
      if (!dir) return fail('missing-reference');
      const result = addSatelliteLinkedPoint(get().history.present, satelliteId, dir, label);
      if (!result.ok) return fail(result.error.code);
      commit(result.construction, 'satellite-linked point', {
        selection: [result.id],
        message: { kind: 'success', key: 'msg.satelliteLinkedAdded', params: { name: getPoint(result.construction, result.id)?.label ?? '' } },
      });
    },

    addBodySnapshot: (link) => {
      const observer = useObserverStore.getState();
      const state = observer.bodies[link.body][link.origin];
      const snapshot = { body: link.body, origin: link.origin, utcMs: observer.utcMs, site: link.origin === 'topocentric' ? { ...observer.site } : null, distanceKm: state.distanceKm };
      const result = addBodySnapshotPoint(get().history.present, state.direction, snapshot);
      if (!result.ok) return fail(result.error.code);
      commit(result.construction, 'body snapshot', {
        selection: [result.id],
        message: { kind: 'success', key: 'msg.snapshotAdded', params: { name: getPoint(result.construction, result.id)?.label ?? '' } },
      });
    },

    freezeBodyPoint: (id) => {
      const present = get().history.present;
      const point = getPoint(present, id);
      if (!point?.link) return;
      const observer = useObserverStore.getState();
      const state = observer.bodies[point.link.body][point.link.origin];
      const snapshot = { ...point.link, utcMs: observer.utcMs, site: point.link.origin === 'topocentric' ? { ...observer.site } : null, distanceKm: state.distanceKm };
      const result = freezeBodyPoint(present, id, state.direction, snapshot);
      if (!result.ok) return fail(result.error.code);
      commit(result.construction, 'freeze body point', { message: { kind: 'success', key: 'msg.frozen', params: { name: point.label } } });
    },

    reevaluate: () => {
      // Inertial-only constructions do not depend on the observer or instant: keep the evaluation (and the drawing).
      const construction = currentConstruction(get());
      if (!dependsOnObserver(construction)) return;
      set({ evaluation: evaluateConstruction(construction, observerContext()) });
    },

    rename: (id, label) => {
      const present = get().history.present;
      const next = renameObject(present, id, label);
      if (next !== present) commit(next, 'rename');
    },

    deleteSelection: () => {
      const { selection, history } = get();
      if (selection.length === 0) return;
      const { construction, deleted } = deleteObjects(history.present, selection);
      if (deleted.length === 0) return;
      const first = history.present.objects[deleted[0]!];
      commit(construction, 'delete', {
        selection: [],
        message: {
          kind: 'info',
          key: deleted.length > selection.length ? 'msg.deletedWithDependents' : 'msg.deleted',
          params: { name: first ? displayName(history.present, first) : '', count: deleted.length - selection.length },
        },
      });
    },

    undo: () => {
      const { history, transient } = get();
      if (transient || !canUndo(history)) return;
      const next = undo(history);
      set({
        history: next,
        evaluation: evaluateConstruction(next.present, observerContext()),
        selection: filterSelection(next.present, get().selection),
        toolState: initialToolState(get().toolState.tool),
        message: { kind: 'info', key: 'msg.undone', params: { what: history.past[history.past.length - 1]?.label ?? '' } },
        lastAddedArcId: null,
      });
    },

    redo: () => {
      const { history, transient } = get();
      if (transient || !canRedo(history)) return;
      const next = redo(history);
      set({
        history: next,
        evaluation: evaluateConstruction(next.present, observerContext()),
        selection: filterSelection(next.present, get().selection),
        toolState: initialToolState(get().toolState.tool),
        message: { kind: 'info', key: 'msg.redone', params: { what: history.future[0]?.label ?? '' } },
        lastAddedArcId: null,
      });
    },

    loadExample: (id) => {
      const example = buildExample(id);
      commit(example.construction, id === 'octant' ? 'octant example' : 'great vs small circle example', {
        selection: example.select,
        toolState: initialToolState('select'),
        message: { kind: 'success', key: id === 'octant' ? 'msg.exampleOctant' : 'msg.exampleGreatSmall' },
      });
    },

    setFarSide: (enabled) => set({ farSide: enabled }),
    setRadius: (radius) => set({ radius: { ...get().radius, ...radius } }),
    clearMessage: () => set({ message: null }),
    clearAll: () => {
      if (get().history.present.order.length === 0) {
        set({ selection: [], transient: null, toolState: initialToolState('select'), farSide: false, message: null, lastAddedArcId: null });
        return;
      }
      commit(EMPTY_CONSTRUCTION, 'reset all', { selection: [], toolState: initialToolState('select'), farSide: false, message: null });
    },
  };
});

// Time/observer changes re-evaluate the construction: inertial vectors stay fixed in EQJ, horizon-bound ones in ENU.
useObserverStore.subscribe((next, previous) => {
  if (next.context !== previous.context) useConstructionStore.getState().reevaluate();
});
