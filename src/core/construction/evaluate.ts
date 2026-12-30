import { greatCircleArc, type ArcGuide, type GreatCircleArc } from '../geometry/arcs';
import { greatCircleFromNormal, greatCircleThrough, smallCircle, type GreatCircle, type SmallCircle } from '../geometry/circles';
import type { Conditioning, GeometryError, GeometryResult } from '../geometry/result';
import { sphericalTriangle, type SphericalTriangle } from '../geometry/triangle';
import type { UnitVec3 } from '../geometry/vector';
import { NO_OBSERVER, pointDirection, resolvePoint, resolveVector, type ArcObject, type BindingContext, type Construction, type GreatCircleObject, type ObjectId, type ObjectKind, type SceneObject, type SmallCircleObject, type TriangleObject } from './model';

/**
 * Derived state of every object, recomputed from the definitions with the P02 geometry core on every change.
 * Display geometry (samples, meshes) is built from these results — never the reverse.
 */
export type EvaluatedObject =
  | { readonly id: ObjectId; readonly kind: 'point'; readonly status: 'ok'; readonly direction: UnitVec3 }
  | { readonly id: ObjectId; readonly kind: 'arc'; readonly status: 'ok'; readonly arc: GreatCircleArc }
  | { readonly id: ObjectId; readonly kind: 'triangle'; readonly status: 'ok'; readonly triangle: SphericalTriangle }
  | { readonly id: ObjectId; readonly kind: 'great-circle'; readonly status: 'ok'; readonly circle: GreatCircle; readonly conditioning: Conditioning }
  | { readonly id: ObjectId; readonly kind: 'small-circle'; readonly status: 'ok'; readonly circle: SmallCircle }
  | { readonly id: ObjectId; readonly kind: ObjectKind; readonly status: 'invalid'; readonly error: ConstructionError };

/** Geometry error codes plus construction-level ones. */
export type ConstructionError = GeometryError | { readonly code: 'missing-reference' | 'no-observer' | 'no-ephemeris' | 'body-linked'; readonly message: string };

export type Evaluation = Readonly<Record<ObjectId, EvaluatedObject>>;

function invalid(object: SceneObject, error: ConstructionError): EvaluatedObject {
  return { id: object.id, kind: object.kind, status: 'invalid', error };
}

const missing = (object: SceneObject): EvaluatedObject =>
  invalid(object, { code: 'missing-reference', message: 'a referenced point no longer exists' });

// Every function takes the observer context that resolves horizon-bound vectors to EQJ. The default NO_OBSERVER keeps
// inertial-only callers (P03 tests, examples) unchanged; with it, horizon-bound vectors are unresolvable (null).

export function evaluateArc(
  construction: Construction,
  object: Pick<ArcObject, 'from' | 'to' | 'guide'>,
  context: BindingContext = NO_OBSERVER,
): GeometryResult<GreatCircleArc> | null {
  const from = pointDirection(construction, object.from, context);
  const to = pointDirection(construction, object.to, context);
  if (!from || !to) return null;
  let guide: ArcGuide | undefined;
  if (object.guide?.kind === 'point') {
    const point = pointDirection(construction, object.guide.pointId, context);
    if (!point) return null;
    guide = { kind: 'point', point };
  } else if (object.guide?.kind === 'normal') {
    const normal = resolveVector(context, object.guide.binding ?? 'inertial', object.guide.normal);
    if (!normal) return null;
    guide = { kind: 'normal', normal };
  }
  return greatCircleArc(from, to, guide);
}

export function evaluateTriangle(
  construction: Construction,
  object: Pick<TriangleObject, 'vertices'>,
  context: BindingContext = NO_OBSERVER,
): GeometryResult<SphericalTriangle> | null {
  const [a, b, c] = object.vertices.map((id) => pointDirection(construction, id, context));
  if (!a || !b || !c) return null;
  return sphericalTriangle(a, b, c);
}

export function evaluateGreatCircle(
  construction: Construction,
  object: Pick<GreatCircleObject, 'definition'>,
  context: BindingContext = NO_OBSERVER,
): GeometryResult<{ circle: GreatCircle; conditioning: Conditioning }> | null {
  const definition = object.definition;
  if (definition.kind === 'normal') {
    const normal = resolveVector(context, definition.binding ?? 'inertial', definition.normal);
    if (!normal) return null;
    const circle = greatCircleFromNormal(normal);
    return circle.ok ? { ok: true, value: { circle: circle.value, conditioning: { level: 'well', normalErrorBound: 0 } } } : circle;
  }
  const a = pointDirection(construction, definition.a, context);
  const b = pointDirection(construction, definition.b, context);
  if (!a || !b) return null;
  if (definition.guide) {
    const g = pointDirection(construction, definition.guide, context);
    if (!g) return null;
    const arc = greatCircleArc(a, b, { kind: 'point', point: g });
    if (!arc.ok) return arc;
    return { ok: true, value: { circle: { kind: 'great', normal: arc.value.normal }, conditioning: arc.value.conditioning } };
  }
  const through = greatCircleThrough(a, b);
  if (!through.ok) return through;
  return { ok: true, value: { circle: { kind: 'great', normal: through.value.normal }, conditioning: through.value.conditioning } };
}

export function evaluateSmallCircle(
  construction: Construction,
  object: Pick<SmallCircleObject, 'pole' | 'angularRadius'>,
  context: BindingContext = NO_OBSERVER,
): GeometryResult<SmallCircle> | null {
  const pole =
    object.pole.kind === 'point' ? pointDirection(construction, object.pole.pointId, context) : resolveVector(context, object.pole.binding ?? 'inertial', object.pole.direction);
  if (!pole) return null;
  const circle = smallCircle(pole, object.angularRadius);
  if (circle.ok && circle.value.classification === 'point') {
    return { ok: false, error: { code: 'degenerate-circle', message: 'the angular radius makes the circle a single point' } };
  }
  return circle;
}

export function evaluateObject(construction: Construction, object: SceneObject, context: BindingContext = NO_OBSERVER): EvaluatedObject {
  switch (object.kind) {
    case 'point': {
      const direction = resolvePoint(context, object);
      if (!direction) {
        if (object.binding === 'satellite') {
          return invalid(object, { code: 'missing-reference', message: 'the linked satellite is no longer present' });
        }
        return object.binding === 'body'
          ? invalid(object, { code: 'no-ephemeris', message: 'a body-linked point needs the body positions for the current instant' })
          : invalid(object, { code: 'no-observer', message: 'a horizon-bound point needs an observer and an instant' });
      }
      return { id: object.id, kind: 'point', status: 'ok', direction };
    }
    case 'arc': {
      const r = evaluateArc(construction, object, context);
      if (!r) return missing(object);
      return r.ok ? { id: object.id, kind: 'arc', status: 'ok', arc: r.value } : invalid(object, r.error);
    }
    case 'triangle': {
      const r = evaluateTriangle(construction, object, context);
      if (!r) return missing(object);
      return r.ok ? { id: object.id, kind: 'triangle', status: 'ok', triangle: r.value } : invalid(object, r.error);
    }
    case 'great-circle': {
      const r = evaluateGreatCircle(construction, object, context);
      if (!r) return missing(object);
      return r.ok ? { id: object.id, kind: 'great-circle', status: 'ok', ...r.value } : invalid(object, r.error);
    }
    case 'small-circle': {
      const r = evaluateSmallCircle(construction, object, context);
      if (!r) return missing(object);
      return r.ok ? { id: object.id, kind: 'small-circle', status: 'ok', circle: r.value } : invalid(object, r.error);
    }
  }
}

export function evaluateConstruction(construction: Construction, context: BindingContext = NO_OBSERVER): Evaluation {
  const result: Record<ObjectId, EvaluatedObject> = {};
  for (const id of construction.order) {
    const object = construction.objects[id];
    if (object) result[id] = evaluateObject(construction, object, context);
  }
  return result;
}
