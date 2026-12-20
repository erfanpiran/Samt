import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createObserverFrames } from '../../src/adapters/astronomyEngine';
import { eqjToScene } from '../../src/core/coordinates/displayAxes';
import { applyMatrix, transpose } from '../../src/core/coordinates/frames';
import { frameToSceneMatrix } from '../../src/render/ReferenceLayer';

describe('reference/trace object transform', () => {
  it('maps a source-frame vector exactly like EQJ → scene of Mᵀ·v (no mirror, no extra rotation)', () => {
    const frames = createObserverFrames(Date.UTC(2025, 2, 20, 18, 30), { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 0 });
    for (const m of [frames.eqjToHorizontal, frames.eqjToEcliptic, frames.eqjToGalactic]) {
      const object = frameToSceneMatrix(m);
      expect(object.determinant()).toBeCloseTo(1, 12);
      for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.2, -0.4, 0.89]] as const) {
        const viaMatrix = new Vector3(...v).applyMatrix4(object);
        const expected = eqjToScene(applyMatrix(transpose(m), v));
        expect(viaMatrix.x).toBeCloseTo(expected[0], 12);
        expect(viaMatrix.y).toBeCloseTo(expected[1], 12);
        expect(viaMatrix.z).toBeCloseTo(expected[2], 12);
      }
    }
  });
});
