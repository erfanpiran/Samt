import catalog from '../experiments/catalog.json';
import { buildPreset } from '../experiments/build';
import { validatePreset, type Preset } from '../experiments/schema';
import { normalizeKnownNonZero, type UnitVec3 } from '../geometry/vector';
import type { Construction, ObjectId } from './model';

/** P03 API preserved; data and validation now share the P09 versioned declarative catalog. */
export type ExampleId = 'octant' | 'great-vs-small';
function example(id: ExampleId): Preset {
  const parsed = validatePreset(catalog.find(p => p.id === id));
  if (!parsed.ok) throw new Error('invalid migrated P03 example');
  return parsed.value;
}
export function exampleFocus(id: ExampleId): UnitVec3 { return normalizeKnownNonZero(example(id).camera.focusEqj); }
export function buildExample(id: ExampleId): { construction: Construction; select: ObjectId[] } { return buildPreset(example(id)); }
