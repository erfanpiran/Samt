import { applyMatrix, transpose, type Matrix3 } from '../coordinates/frames';
import { normalizeKnownNonZero, type Radians, type UnitVec3 } from '../geometry/vector';

/**
 * Typed scene-object model (P03, bindings P04). Objects reference each other by stable ids; points (and numerically
 * entered poles/normals) carry stored vectors. Every stored vector has an explicit BINDING:
 *  - 'inertial': an EQJ unit vector — fixed among the stars; time/observer changes move it in the observer's sky.
 *  - 'horizon':  a local East/North/Up unit vector of the current observer — fixed in the observer's sky (e.g. the
 *                zenith or due south); time/observer changes move it among the stars.
 *  - 'body' (points only, P05): linked to the Sun or Moon with an explicit origin (geocentric/topocentric); its
 *                direction is the body's direction at the current instant. A SNAPSHOT of a body is an ordinary
 *                inertial point carrying `snapshot` metadata (body, origin, instant, site, distance); it never moves.
 * Geometry is always evaluated on EQJ directions resolved through a `BindingContext` (see resolveVector).
 * Render-time offsets (lines drawn slightly above the sphere to avoid z-fighting) exist only in the render layer and
 * never feed back into this model.
 * Measurements are not stored: they are derived from these definitions by the P02 geometry core (see evaluate.ts),
 * so they can never go stale.
 */

export type ObjectKind = 'point' | 'arc' | 'triangle' | 'great-circle' | 'small-circle';
export type ObjectId = string;

export type Binding = 'inertial' | 'horizon';
export type PointBinding = Binding | 'body' | 'pole-of-date' | 'satellite';

export type BodyName = 'sun' | 'moon';
export type BodyOriginName = 'geocentric' | 'topocentric';

/** Current EQJ directions of the bodies for every origin (from the astronomy adapter, via the state layer). */
export type BodyDirections = Readonly<Record<BodyName, Readonly<Record<BodyOriginName, UnitVec3>>>>;

export interface BodyLink {
  readonly body: BodyName;
  readonly origin: BodyOriginName;
}

/** Provenance of a body snapshot (an inertial point that froze a body's direction). */
export interface BodySnapshot {
  readonly body: BodyName;
  readonly origin: BodyOriginName;
  readonly utcMs: number;
  /** Observer of a topocentric snapshot (geodetic latitude, east longitude, height m); null for geocentric. */
  readonly site: { readonly latitudeDeg: number; readonly longitudeDeg: number; readonly heightM: number } | null;
  readonly distanceKm: number;
}

/**
 * What resolving non-inertial vectors needs for one observer and instant: the EQJ → local ENU rotation (a
 * `FrameContext` satisfies it) and, for body-linked points, the bodies' directions. `null` = unavailable: such
 * vectors are reported as unresolved, never guessed.
 */
export interface BindingContext {
  readonly eqjToHorizontal: Matrix3 | null;
  readonly bodyDirections?: BodyDirections | null;
  /** Live EQJ unit directions of active Keplerian satellites (keyed by satellite id). */
  readonly satelliteDirections?: Readonly<Record<string, UnitVec3>> | null;
  /** P09 north rotation pole in EQJ, from the current observer frame (not an ENU snapshot). */
  readonly northPoleEqj?: UnitVec3;
  /** The instant of this context (UTC ms), recorded when a body-linked point is frozen into a snapshot. */
  readonly utcMs?: number;
}

export const NO_OBSERVER: BindingContext = { eqjToHorizontal: null };

/** Stored vector (in its binding's frame) → EQJ direction, or null when a horizon binding has no observer. */
export function resolveVector(context: BindingContext, binding: Binding, vector: UnitVec3): UnitVec3 | null {
  if (binding === 'inertial') return vector;
  if (!context.eqjToHorizontal) return null;
  return normalizeKnownNonZero(applyMatrix(transpose(context.eqjToHorizontal), vector));
}

/** EQJ direction → the vector to store for `binding` (inverse of resolveVector). */
export function storeVector(context: BindingContext, binding: Binding, eqj: UnitVec3): UnitVec3 | null {
  if (binding === 'inertial') return eqj;
  if (!context.eqjToHorizontal) return null;
  return normalizeKnownNonZero(applyMatrix(context.eqjToHorizontal, eqj));
}

export type PointColorId = 'default' | 'blue' | 'green' | 'amber' | 'violet' | 'pink';

export interface PointObject {
  readonly kind: 'point';
  readonly id: ObjectId;
  readonly label: string;
  readonly binding: PointBinding;
  /**
   * Unit vector in the binding's frame: EQJ (inertial) or local ENU (horizon). For 'body' it is the EQJ direction at
   * creation, kept only as a record — evaluation always uses the body's current direction. Use resolvePoint().
   */
  readonly vector: UnitVec3;
  /** Present exactly when binding === 'body'. */
  readonly link?: BodyLink;
  /** Present on inertial points created as a body snapshot. */
  readonly snapshot?: BodySnapshot;
  /** Present exactly when binding === 'satellite'. */
  readonly satelliteId?: string;
  /** Optional display swatch id (CSP-safe class token, defaults to theme ink). */
  readonly color?: PointColorId;
}

/** EQJ direction of a point for the context (null when it cannot be resolved: no observer / no ephemeris / missing satellite). */
export function resolvePoint(context: BindingContext, point: PointObject): UnitVec3 | null {
  if (point.binding === 'pole-of-date') return context.northPoleEqj ?? null;
  if (point.binding === 'body') {
    if (!point.link) return null;
    return context.bodyDirections?.[point.link.body][point.link.origin] ?? null;
  }
  if (point.binding === 'satellite') {
    if (!point.satelliteId) return null;
    return context.satelliteDirections?.[point.satelliteId] ?? null;
  }
  return resolveVector(context, point.binding, point.vector);
}

/** Origin of the body data behind a point (link or snapshot), or null for an ordinary point. */
export function pointOrigin(point: PointObject): BodyOriginName | null {
  return point.link?.origin ?? point.snapshot?.origin ?? null;
}

/** Numerically entered plane normal / pole: `binding` absent = inertial (EQJ, the P03 meaning). */
export type ArcGuideRef = { readonly kind: 'point'; readonly pointId: ObjectId } | { readonly kind: 'normal'; readonly normal: UnitVec3; readonly binding?: Binding };

export interface ArcObject {
  readonly kind: 'arc';
  readonly id: ObjectId;
  readonly label: string | null;
  readonly from: ObjectId;
  readonly to: ObjectId;
  /** Only for antipodal endpoints (or an explicitly chosen plane): the arc runs through the guide point / in the guide plane. */
  readonly guide: ArcGuideRef | null;
}

export interface TriangleObject {
  readonly kind: 'triangle';
  readonly id: ObjectId;
  readonly label: string | null;
  readonly vertices: readonly [ObjectId, ObjectId, ObjectId];
}

export type GreatCircleDefinition =
  /** Through two points; `guide` is required when they are antipodal (plane through a, b and the guide point). */
  | { readonly kind: 'points'; readonly a: ObjectId; readonly b: ObjectId; readonly guide: ObjectId | null }
  /** From a plane normal (pole) in its binding's frame (absent = inertial EQJ). */
  | { readonly kind: 'normal'; readonly normal: UnitVec3; readonly binding?: Binding };

export interface GreatCircleObject {
  readonly kind: 'great-circle';
  readonly id: ObjectId;
  readonly label: string | null;
  readonly definition: GreatCircleDefinition;
}

export type PoleRef =
  | { readonly kind: 'point'; readonly pointId: ObjectId }
  | { readonly kind: 'direction'; readonly direction: UnitVec3; readonly binding?: Binding };

export interface SmallCircleObject {
  readonly kind: 'small-circle';
  readonly id: ObjectId;
  readonly label: string | null;
  readonly pole: PoleRef;
  /** ρ in radians, strictly inside (0, π) at creation. */
  readonly angularRadius: Radians;
}

export type SceneObject = PointObject | ArcObject | TriangleObject | GreatCircleObject | SmallCircleObject;

export interface Construction {
  readonly objects: Readonly<Record<ObjectId, SceneObject>>;
  /** Creation order (stable listing and drawing order). */
  readonly order: readonly ObjectId[];
  /** Per-kind counters for stable ids (p1, a1, t1, g1, s1); part of the snapshot so undo/redo reproduces ids. */
  readonly counters: Readonly<Record<ObjectKind, number>>;
}

export const EMPTY_CONSTRUCTION: Construction = {
  objects: {},
  order: [],
  counters: { point: 0, arc: 0, triangle: 0, 'great-circle': 0, 'small-circle': 0 },
};

const ID_PREFIX: Readonly<Record<ObjectKind, string>> = { point: 'p', arc: 'a', triangle: 't', 'great-circle': 'g', 'small-circle': 's' };

export function nextId(construction: Construction, kind: ObjectKind): { id: ObjectId; counters: Construction['counters'] } {
  const n = construction.counters[kind] + 1;
  return { id: `${ID_PREFIX[kind]}${n}`, counters: { ...construction.counters, [kind]: n } };
}

/** Ids directly referenced by an object (points, guides, poles). */
export function referencesOf(object: SceneObject): ObjectId[] {
  switch (object.kind) {
    case 'point':
      return [];
    case 'arc':
      return [object.from, object.to, ...(object.guide?.kind === 'point' ? [object.guide.pointId] : [])];
    case 'triangle':
      return [...object.vertices];
    case 'great-circle':
      return object.definition.kind === 'points' ? [object.definition.a, object.definition.b, ...(object.definition.guide ? [object.definition.guide] : [])] : [];
    case 'small-circle':
      return object.pole.kind === 'point' ? [object.pole.pointId] : [];
  }
}

export function getPoint(construction: Construction, id: ObjectId): PointObject | undefined {
  const object = construction.objects[id];
  return object?.kind === 'point' ? object : undefined;
}

/** EQJ direction of a point for the given observer context (null: missing point, or horizon point without observer). */
export function pointDirection(construction: Construction, id: ObjectId, context: BindingContext): UnitVec3 | null {
  const point = getPoint(construction, id);
  return point ? resolvePoint(context, point) : null;
}

/** Next free point label: A … Z, then A2 … Z2, … */
export function nextPointLabel(construction: Construction): string {
  const used = new Set(Object.values(construction.objects).filter((o) => o.kind === 'point').map((o) => (o as PointObject).label));
  for (let round = 1; ; round += 1) {
    for (let code = 65; code <= 90; code += 1) {
      const label = round === 1 ? String.fromCharCode(code) : `${String.fromCharCode(code)}${round}`;
      if (!used.has(label)) return label;
    }
  }
}

/** Display name: the user's label, or one derived from the referenced points (language neutral). */
export function displayName(construction: Construction, object: SceneObject): string {
  if (object.kind === 'point') return object.label;
  if (object.label) return object.label;
  const name = (id: ObjectId): string => getPoint(construction, id)?.label ?? '?';
  const number = object.id.slice(1);
  switch (object.kind) {
    case 'arc':
      return `${name(object.from)}${name(object.to)}`;
    case 'triangle':
      return object.vertices.map(name).join('');
    case 'great-circle':
      return object.definition.kind === 'points' ? `GC(${name(object.definition.a)}${name(object.definition.b)})` : `GC${number}`;
    case 'small-circle':
      return object.pole.kind === 'point' ? `SC(${name(object.pole.pointId)})` : `SC${number}`;
  }
}

/**
 * Origins of the body-derived points an object is built from. More than one origin means the object mixes geocentric
 * and topocentric data products — allowed but always flagged (never silently mixed).
 */
export function originsOf(construction: Construction, object: SceneObject): BodyOriginName[] {
  const ids = object.kind === 'point' ? [object.id] : referencesOf(object);
  const origins = new Set<BodyOriginName>();
  for (const id of ids) {
    const point = getPoint(construction, id);
    const origin = point ? pointOrigin(point) : null;
    if (origin) origins.add(origin);
  }
  return [...origins].sort();
}

export function mixesOrigins(construction: Construction, object: SceneObject): boolean {
  return originsOf(construction, object).length > 1;
}

/** Whether any stored vector is horizon-bound or body-linked (then time/observer changes alter the evaluation). */
export function dependsOnObserver(construction: Construction): boolean {
  for (const id of construction.order) {
    const o = construction.objects[id];
    if (!o) continue;
    if (o.kind === 'point' && o.binding !== 'inertial') return true;
    if (o.kind === 'arc' && o.guide?.kind === 'normal' && o.guide.binding === 'horizon') return true;
    if (o.kind === 'great-circle' && o.definition.kind === 'normal' && o.definition.binding === 'horizon') return true;
    if (o.kind === 'small-circle' && o.pole.kind === 'direction' && o.pole.binding === 'horizon') return true;
  }
  return false;
}
