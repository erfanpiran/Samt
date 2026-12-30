import { eqjToScene } from '../core/coordinates/displayAxes';
import { displayName, type Construction, type Evaluation, type ObjectId, type ObjectKind } from '../core/construction';
import { sampleArc } from '../core/geometry/arcs';
import { sampleCircle } from '../core/geometry/circles';
import { triangleSides } from '../core/geometry/triangle';
import type { Vec3 } from '../core/geometry/vector';

/**
 * Display-only description of the construction, built from the EVALUATED (P02) geometry and mapped to scene axes with
 * the single EQJ → scene function. Nothing here is used for measurements.
 */
import type { PointColorId } from '../core/construction/model';

export interface RenderPoint {
  readonly id: ObjectId;
  readonly label: string;
  readonly position: Vec3;
  readonly selected: boolean;
  readonly picked: boolean;
  readonly color?: PointColorId;
}

export interface RenderPolyline {
  readonly id: ObjectId;
  readonly kind: Exclude<ObjectKind, 'point'>;
  /** Unit-sphere scene coordinates (the layer adds its display offset). */
  readonly points: readonly Vec3[];
  readonly selected: boolean;
}

export interface RenderTriangleFill {
  readonly id: ObjectId;
  readonly vertices: readonly [Vec3, Vec3, Vec3];
  readonly selected: boolean;
}

export interface ConstructionRenderModel {
  readonly points: readonly RenderPoint[];
  readonly polylines: readonly RenderPolyline[];
  readonly fills: readonly RenderTriangleFill[];
}

export const EMPTY_RENDER_MODEL: ConstructionRenderModel = { points: [], polylines: [], fills: [] };

const STEP = Math.PI / 180; // 1° display sampling

export function buildConstructionRenderModel(
  construction: Construction,
  evaluation: Evaluation,
  selection: readonly ObjectId[],
  picks: readonly ObjectId[],
): ConstructionRenderModel {
  const selected = new Set(selection);
  const picked = new Set(picks);
  const points: RenderPoint[] = [];
  const polylines: RenderPolyline[] = [];
  const fills: RenderTriangleFill[] = [];

  for (const id of construction.order) {
    const object = construction.objects[id];
    const evaluated = evaluation[id];
    if (!object || !evaluated || evaluated.status !== 'ok') continue;
    const isSelected = selected.has(id);
    switch (evaluated.kind) {
      case 'point':
        points.push({
          id,
          label: displayName(construction, object),
          position: eqjToScene(evaluated.direction),
          selected: isSelected,
          picked: picked.has(id),
          ...(object.kind === 'point' && object.color && object.color !== 'default' ? { color: object.color } : {}),
        });
        break;
      case 'arc': {
        const samples = sampleArc(evaluated.arc, { maxStep: STEP, minSegments: 2 });
        if (samples.ok) polylines.push({ id, kind: 'arc', points: samples.value.map(eqjToScene), selected: isSelected });
        break;
      }
      case 'triangle': {
        const [a, b, c] = evaluated.triangle.vertices;
        const outline: Vec3[] = [];
        // the triangle's own outline (its three minor arcs), visible even without separate arc objects
        const sides = triangleSides(evaluated.triangle);
        if (sides.ok) {
          for (const side of sides.value) {
            const samples = sampleArc(side, { maxStep: STEP, minSegments: 2 });
            if (samples.ok) outline.push(...samples.value.map(eqjToScene));
          }
        }
        polylines.push({ id, kind: 'triangle', points: outline, selected: isSelected });
        fills.push({ id, vertices: [eqjToScene(a), eqjToScene(b), eqjToScene(c)], selected: isSelected });
        break;
      }
      case 'great-circle':
      case 'small-circle': {
        const samples = sampleCircle(evaluated.circle, 360);
        if (samples.ok) polylines.push({ id, kind: evaluated.kind, points: samples.value.map(eqjToScene), selected: isSelected });
        break;
      }
    }
  }
  return { points, polylines, fills };
}

