import { expect, it } from 'vitest';
import { useConstructionStore, currentConstruction } from '../../src/state/constructionStore';
import { solveSphericalTriangle } from '../../src/core/geometry/triangleSolver';
it('adds solved vertices and triangle atomically, preserves existing objects, and supports undo/redo',()=>{
  const triangle=solveSphericalTriangle({a:Math.PI/2,b:Math.PI/2,c:Math.PI/2}).solutions[0]!;
  useConstructionStore.getState().addPointAt(triangle.vertices[0]);
  const before=currentConstruction(useConstructionStore.getState());
  expect(useConstructionStore.getState().addSolvedTriangle(triangle.vertices)).toBe(true);
  const after=currentConstruction(useConstructionStore.getState());
  expect(after.order).toHaveLength(before.order.length+4);expect(after.objects[before.order[0]!]).toEqual(before.objects[before.order[0]!]);
  expect(after.objects[useConstructionStore.getState().selection[0]!]!.kind).toBe('triangle');
  useConstructionStore.getState().undo();expect(currentConstruction(useConstructionStore.getState())).toEqual(before);
  useConstructionStore.getState().redo();expect(currentConstruction(useConstructionStore.getState())).toEqual(after);
});
