import { addArc, addBodyLinkedPoint, addGreatCircle, addPoint, addPoleOfDatePoint, addSmallCircle, addTriangle, type CommandResult } from '../construction/commands';
import { EMPTY_CONSTRUCTION, NO_OBSERVER, type BindingContext, type Construction } from '../construction/model';
import { applyMatrix, transpose, type Matrix3 } from '../coordinates/frames';
import { normalizeKnownNonZero, unitVector, type UnitVec3 } from '../geometry/vector';
import type { Preset } from './schema';

export interface PresetContext { readonly binding: BindingContext; readonly eqjToEqd: Matrix3; readonly latitudeDeg: number; readonly lastHours: number }
/** Materialize only declarative operations through the existing validated P03 commands.
 * The caller stages this construction and all observer products before publishing any state. */
export function buildPreset(preset: Preset, context?: PresetContext): { construction: Construction; select: string[]; ids: ReadonlyMap<string, string> } {
  let construction = EMPTY_CONSTRUCTION;
  const ids = new Map<string, string>(), binding = context?.binding ?? NO_OBSERVER;
  const ref = (id: string): string => { const value = ids.get(id); if (!value) throw new RangeError('missing preset reference'); return value; };
  for (const object of preset.objects) {
    let result: CommandResult;
    if (object.kind === 'point') {
      const s = object.source;
      if (s.kind === 'body') result = addBodyLinkedPoint(construction, { body: s.body, origin: s.origin }, binding, object.label);
      else if (s.kind === 'pole') result = addPoleOfDatePoint(construction, binding, object.label);
      else {
        let direction: UnitVec3; let horizon = false;
        if (s.kind === 'vector') {
          const v = unitVector(s.vector); if (!v.ok) throw new RangeError('invalid preset vector'); direction = v.value;
          if (s.frame === 'ENU') { if (!binding.eqjToHorizontal) throw new RangeError('no preset observer'); direction = normalizeKnownNonZero(applyMatrix(transpose(binding.eqjToHorizontal), direction)); horizon = true; }
        } else {
          if (!context || !binding.eqjToHorizontal) throw new RangeError('no preset observer');
          const rad = Math.PI / 180;
          if (s.kind === 'of-date') {
            const ra = (context.lastHours * 15 - s.hourAngleDeg) * rad, dec = s.declinationDeg * rad;
            direction = normalizeKnownNonZero(applyMatrix(transpose(context.eqjToEqd), [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]));
          } else {
            direction = normalizeKnownNonZero(applyMatrix(transpose(binding.eqjToHorizontal), [0, 0, 1]));
            horizon = true;
          }
        }
        result = addPoint(construction, direction, object.label, { binding: horizon ? 'horizon' : 'inertial', context: binding });
      }
    } else if (object.kind === 'small-circle') result = addSmallCircle(construction, { kind: 'point', pointId: ref(object.pole) }, object.radiusDeg * Math.PI / 180, binding);
    else if (object.kind === 'triangle') result = addTriangle(construction, [ref(object.points[0]), ref(object.points[1]), ref(object.points[2])], binding);
    else if (object.kind === 'arc') result = addArc(construction, ref(object.points[0]), ref(object.points[1]), null, binding);
    else result = addGreatCircle(construction, { kind: 'points', a: ref(object.points[0]), b: ref(object.points[1]), guide: null }, binding);
    if (!result.ok) throw new RangeError(`preset geometry: ${result.error.code}`);
    construction = result.construction; ids.set(object.id, result.id);
  }
  return { construction, select: preset.select === null ? [] : [ref(preset.select)], ids };
}
