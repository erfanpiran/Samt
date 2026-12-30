import type { GeometryError } from '../geometry/result';
import { CIRCLE_POINT_ANGLE } from '../geometry/tolerances';
import type { Radians, UnitVec3 } from '../geometry/vector';
import { evaluateArc, evaluateGreatCircle, evaluateSmallCircle, evaluateTriangle, type ConstructionError } from './evaluate';
import {
  NO_OBSERVER,
  getPoint,
  nextId,
  nextPointLabel,
  referencesOf,
  resolvePoint,
  storeVector,
  type ArcGuideRef,
  type Binding,
  type BindingContext,
  type BodyLink,
  type BodySnapshot,
  type Construction,
  type GreatCircleDefinition,
  type ObjectId,
  type PointColorId,
  type PoleRef,
  type SceneObject,
} from './model';

/**
 * Pure construction operations. Each returns a NEW construction (or an explanation why nothing changed).
 * Creating an object runs the same P02 validation as evaluation, so invalid objects are never created; an existing
 * object that becomes invalid after an edit (e.g. a moved vertex makes a triangle collinear) is kept and reported as
 * invalid by `evaluateConstruction` — its numbers disappear instead of going stale.
 */

export type CommandResult = { readonly ok: true; readonly construction: Construction; readonly id: ObjectId } | { readonly ok: false; readonly error: ConstructionError };

function insert(construction: Construction, object: SceneObject, counters: Construction['counters']): Construction {
  return { objects: { ...construction.objects, [object.id]: object }, order: [...construction.order, object.id], counters };
}

const missingReference = (): CommandResult => ({ ok: false, error: { code: 'missing-reference', message: 'a referenced point does not exist' } });
const noObserver = (): CommandResult => ({ ok: false, error: { code: 'no-observer', message: 'horizon binding needs an observer and an instant' } });
const geometryFailure = (error: GeometryError): CommandResult => ({ ok: false, error });

export interface PointOptions {
  /** Default 'inertial' (fixed among the stars). */
  readonly binding?: Binding;
  /** Observer context used to store a horizon-bound point; default NO_OBSERVER. */
  readonly context?: BindingContext;
  /** Optional display swatch id (CSP-safe class token). */
  readonly color?: PointColorId;
}

/** Adds a point at an EQJ direction, stored in the frame of its binding. */
export function addPoint(construction: Construction, direction: UnitVec3, label?: string, options: PointOptions = {}): CommandResult {
  const binding = options.binding ?? 'inertial';
  const vector = storeVector(options.context ?? NO_OBSERVER, binding, direction);
  if (!vector) return noObserver();
  const { id, counters } = nextId(construction, 'point');
  const name = label?.trim() || nextPointLabel(construction);
  const color = options.color && options.color !== 'default' ? options.color : undefined;
  const obj = { kind: 'point' as const, id, label: name, binding, vector, ...(color ? { color } : {}) };
  return { ok: true, id, construction: insert(construction, obj, counters) };
}

/**
 * Adds a point LINKED to a body: it follows the body's current direction for the given origin at every instant.
 * `context` must provide the body directions (the stored vector is only the creation-time record).
 */
export function addBodyLinkedPoint(construction: Construction, link: BodyLink, context: BindingContext, label?: string): CommandResult {
  const direction = context.bodyDirections?.[link.body][link.origin];
  if (!direction) return { ok: false, error: { code: 'no-ephemeris', message: 'body positions are not available' } };
  const { id, counters } = nextId(construction, 'point');
  const name = label?.trim() || nextPointLabel(construction);
  return { ok: true, id, construction: insert(construction, { kind: 'point', id, label: name, binding: 'body', vector: direction, link: { ...link } }, counters) };
}

/** Adds an inertial point that froze a body's direction, with its provenance (it never moves afterwards). */
export function addBodySnapshotPoint(construction: Construction, direction: UnitVec3, snapshot: BodySnapshot, label?: string): CommandResult {
  const { id, counters } = nextId(construction, 'point');
  const name = label?.trim() || nextPointLabel(construction);
  return { ok: true, id, construction: insert(construction, { kind: 'point', id, label: name, binding: 'inertial', vector: direction, snapshot }, counters) };
}

/** A live north pole of date, distinct from a horizon-bound direction at fixed altitude. */
export function addPoleOfDatePoint(construction: Construction, context: BindingContext, label = 'P'): CommandResult {
  const direction = context.northPoleEqj; if (!direction) return noObserver();
  const { id, counters } = nextId(construction, 'point');
  return { ok: true, id, construction: insert(construction, { kind: 'point', id, label, binding: 'pole-of-date', vector: direction }, counters) };
}

/** Adds a point dynamically anchored to a Keplerian satellite: it moves live every frame as simulation time advances. */
export function addSatelliteLinkedPoint(construction: Construction, satelliteId: string, direction: UnitVec3, label?: string): CommandResult {
  const { id, counters } = nextId(construction, 'point');
  const name = label?.trim() || nextPointLabel(construction);
  return {
    ok: true,
    id,
    construction: insert(construction, { kind: 'point', id, label: name, binding: 'satellite', vector: direction, satelliteId }, counters),
  };
}

/**
 * Moves a point to an EQJ direction; it keeps its binding (a horizon point stores the new local direction). A
 * body-linked, pole-of-date, or satellite-linked point cannot be moved: the construction is returned unchanged.
 */
export function movePoint(construction: Construction, id: ObjectId, direction: UnitVec3, context: BindingContext = NO_OBSERVER): Construction {
  const point = getPoint(construction, id);
  if (!point || point.binding === 'body' || point.binding === 'pole-of-date' || point.binding === 'satellite') return construction;
  const { snapshot: _moved, ...rest } = point; // a moved snapshot no longer is the body's direction: drop provenance
  void _moved;
  const vector = storeVector(context, point.binding, direction);
  if (!vector) return construction;
  return { ...construction, objects: { ...construction.objects, [id]: { ...rest, vector } } };
}

/**
 * Changes a point's binding WITHOUT moving it at the current instant: its present EQJ direction is re-stored in the new
 * frame. Only later time/observer changes behave differently. Returns the same construction when nothing changes.
 */
export function rebindPoint(construction: Construction, id: ObjectId, binding: Binding, context: BindingContext): CommandResult {
  const point = getPoint(construction, id);
  if (!point) return missingReference();
  if (point.binding === binding) return { ok: true, id, construction };
  const direction = resolvePoint(context, point);
  const vector = direction ? storeVector(context, binding, direction) : null;
  if (!vector) return point.binding === 'body' || point.binding === 'satellite' ? { ok: false, error: { code: 'no-ephemeris', message: 'body positions are not available' } } : noObserver();
  const { link: _link, snapshot: _old, satelliteId: _sat, ...rest } = point;
  void _link;
  void _old;
  void _sat;
  return { ok: true, id, construction: { ...construction, objects: { ...construction.objects, [id]: { ...rest, binding, vector } } } };
}

/**
 * Freezes a body-linked point into an inertial SNAPSHOT at `direction` (the body's direction now) with full provenance.
 * Freezing never moves the point at this instant.
 */
export function freezeBodyPoint(construction: Construction, id: ObjectId, direction: UnitVec3, snapshot: BodySnapshot): CommandResult {
  const point = getPoint(construction, id);
  if (!point) return missingReference();
  if (point.binding !== 'body') return { ok: false, error: { code: 'body-linked', message: 'only a body-linked point can be frozen' } };
  const { link: _link, ...rest } = point;
  void _link;
  return { ok: true, id, construction: { ...construction, objects: { ...construction.objects, [id]: { ...rest, binding: 'inertial', vector: direction, snapshot } } } };
}

export function renameObject(construction: Construction, id: ObjectId, label: string): Construction {
  const object = construction.objects[id];
  if (!object) return construction;
  const trimmed = label.trim().slice(0, 32);
  if (object.kind === 'point') {
    if (!trimmed) return construction; // points always keep a visible label
    return { ...construction, objects: { ...construction.objects, [id]: { ...object, label: trimmed } } };
  }
  return { ...construction, objects: { ...construction.objects, [id]: { ...object, label: trimmed || null } } };
}

export function addArc(construction: Construction, from: ObjectId, to: ObjectId, guide: ArcGuideRef | null = null, context: BindingContext = NO_OBSERVER): CommandResult {
  const result = evaluateArc(construction, { from, to, guide }, context);
  if (!result) return missingReference();
  if (!result.ok) return geometryFailure(result.error);
  const { id, counters } = nextId(construction, 'arc');
  return { ok: true, id, construction: insert(construction, { kind: 'arc', id, label: null, from, to, guide }, counters) };
}

export function addTriangle(construction: Construction, vertices: readonly [ObjectId, ObjectId, ObjectId], context: BindingContext = NO_OBSERVER): CommandResult {
  const result = evaluateTriangle(construction, { vertices }, context);
  if (!result) return missingReference();
  if (!result.ok) return geometryFailure(result.error);
  const { id, counters } = nextId(construction, 'triangle');
  return { ok: true, id, construction: insert(construction, { kind: 'triangle', id, label: null, vertices }, counters) };
}

export function addGreatCircle(construction: Construction, definition: GreatCircleDefinition, context: BindingContext = NO_OBSERVER): CommandResult {
  const result = evaluateGreatCircle(construction, { definition }, context);
  if (!result) return missingReference();
  if (!result.ok) return geometryFailure(result.error);
  const { id, counters } = nextId(construction, 'great-circle');
  return { ok: true, id, construction: insert(construction, { kind: 'great-circle', id, label: null, definition }, counters) };
}

export function addSmallCircle(construction: Construction, pole: PoleRef, angularRadius: Radians, context: BindingContext = NO_OBSERVER): CommandResult {
  if (!Number.isFinite(angularRadius) || angularRadius <= CIRCLE_POINT_ANGLE || angularRadius >= Math.PI - CIRCLE_POINT_ANGLE) {
    return { ok: false, error: { code: 'degenerate-circle', message: 'the angular radius must be strictly between 0 and 180 degrees' } };
  }
  const result = evaluateSmallCircle(construction, { pole, angularRadius }, context);
  if (!result) return missingReference();
  if (!result.ok) return geometryFailure(result.error);
  const { id, counters } = nextId(construction, 'small-circle');
  return { ok: true, id, construction: insert(construction, { kind: 'small-circle', id, label: null, pole, angularRadius }, counters) };
}

/** All objects that (transitively) depend on any of `ids`, excluding `ids` themselves, in creation order. */
export function dependentsOf(construction: Construction, ids: readonly ObjectId[]): ObjectId[] {
  const doomed = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    for (const id of construction.order) {
      if (doomed.has(id)) continue;
      const object = construction.objects[id];
      if (object && referencesOf(object).some((ref) => doomed.has(ref))) {
        doomed.add(id);
        changed = true;
      }
    }
  }
  return construction.order.filter((id) => doomed.has(id) && !ids.includes(id));
}

/**
 * Deletion policy: deleting an object also deletes every object that depends on it (an arc, triangle or circle cannot
 * exist without its points, guide or pole point). Deleting a shape never deletes its points. The cascade is reported so
 * the UI can say what else was removed; the whole operation is one undoable step. No dangling reference can remain.
 */
export function deleteObjects(construction: Construction, ids: readonly ObjectId[]): { construction: Construction; deleted: ObjectId[] } {
  const existing = ids.filter((id) => construction.objects[id]);
  if (existing.length === 0) return { construction, deleted: [] };
  const deleted = [...existing, ...dependentsOf(construction, existing)];
  const remove = new Set(deleted);
  const objects: Record<ObjectId, SceneObject> = {};
  for (const [id, object] of Object.entries(construction.objects)) if (!remove.has(id)) objects[id] = object;
  return { construction: { ...construction, objects, order: construction.order.filter((id) => !remove.has(id)) }, deleted };
}
