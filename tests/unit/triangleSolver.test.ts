import { describe, expect, it } from 'vitest';
import { solveSphericalTriangle, TRIANGLE_KEYS, type TriangleGivens } from '../../src/core/geometry/triangleSolver';
import { sphericalTriangle } from '../../src/core/geometry/triangle';
import { degToRad, normalizeKnownNonZero } from '../../src/core/geometry/vector';

const radians = (input: TriangleGivens): TriangleGivens => Object.fromEntries(Object.entries(input).map(([k, v]) => [k, degToRad(v)]));
describe('spherical triangle inverse solver', () => {
  it('SSS and AAA independently reproduce the octant', () => {
    for (const input of [{a:90,b:90,c:90}, {A:90,B:90,C:90}]) {
      const r = solveSphericalTriangle(radians(input)); expect(r.status).toBe('solved'); expect(r.solutions).toHaveLength(1);
      expect(r.solutions[0]!.solidAngle).toBeCloseTo(Math.PI/2, 12);
      [...r.solutions[0]!.sides, ...r.solutions[0]!.angles].forEach(v => expect(v).toBeCloseTo(Math.PI/2,12));
    }
  });
  // Forward independent Cartesian vertices -> tangent angles, for every one of the 20 triples.
  for (const vectors of [[[1,0,0],[0.4,1,0],[0.3,0.2,1]], [[1,0,0],[-0.4,1,0],[-0.5,-0.3,1]]] as const) {
    const forward = sphericalTriangle(...vectors.map(normalizeKnownNonZero) as Parameters<typeof sphericalTriangle>);
    if (!forward.ok) throw new Error('bad fixture');
    const values = [...forward.value.sides, ...forward.value.angles];
    for (let i=0;i<4;i++) for(let j=i+1;j<5;j++) for(let k=j+1;k<6;k++) {
      const keys = [i,j,k];
      it(`recovers Cartesian fixture ${vectors[1][0]} from ${keys.map(n=>TRIANGLE_KEYS[n]).join('')}`, () => {
        const input = Object.fromEntries(keys.map(n=>[TRIANGLE_KEYS[n],values[n]]));
        const r = solveSphericalTriangle(input); expect(r.status).toBe('solved');
        expect(r.solutions.some(s => s.sides.every((v,n)=>Math.abs(v-values[n]!)<1e-8))).toBe(true);
        for(const s of r.solutions) {
          const actual=[...s.sides,...s.angles]; keys.forEach(n=>expect(actual[n]).toBeCloseTo(values[n]!,7));
        }
      });
    }
  }
  it('keeps two SSA shapes; extra data selects one or rejects inconsistent input', () => {
    const input=radians({a:60,b:80,A:50}); const r=solveSphericalTriangle(input);
    expect(r.solutions).toHaveLength(2);
    expect(solveSphericalTriangle({...input,c:r.solutions[0]!.sides[2]}).solutions).toHaveLength(1);
    expect(solveSphericalTriangle({...input,c:0.01}).solutions).toHaveLength(0);
  });
  it('keeps both polar AAS shapes', () => {
    expect(solveSphericalTriangle(radians({A:120,B:100,a:130})).solutions).toHaveLength(2);
  });
  it('identifies the continuous right-right-right family, including its dual', () => {
    expect(solveSphericalTriangle(radians({a:90,b:90,A:90})).status).toBe('underdetermined');
    expect(solveSphericalTriangle(radians({A:90,B:90,a:90})).status).toBe('underdetermined');
    expect(solveSphericalTriangle(radians({a:90,b:90,A:90,c:40})).solutions).toHaveLength(1);
  });
  it('rejects impossible, degenerate, nonfinite and insufficient constraints without NaN', () => {
    for(const input of [{a:10,b:10,c:80},{a:120,b:120,c:120},{A:30,B:30,C:30},{a:10,b:20,c:30},{a:0,b:60,c:60},{a:180,b:90,c:90}]) {
      expect(solveSphericalTriangle(radians(input)).solutions).toHaveLength(0);
    }
    expect(solveSphericalTriangle({a:NaN,b:1,c:1}).status).toBe('invalid');
    expect(solveSphericalTriangle({a:1,b:1}).status).toBe('underdetermined');
  });
  it('recognizes four redundant right quantities and rejects inconsistent additions', () => {
    for (const input of [{a:90,b:90,A:90,B:90}, {a:90,c:90,A:90,C:90}, {b:90,c:90,B:90,C:90}]) {
      expect(solveSphericalTriangle(radians(input)).status).toBe('underdetermined');
    }
    expect(solveSphericalTriangle(radians({a:90,b:90,A:90,B:80})).status).toBe('impossible');
    expect(solveSphericalTriangle(radians({a:90,b:90,A:90,B:90,C:40})).solutions).toHaveLength(1);
  });
  it('checks all six constraints and handles small well-conditioned triangles', () => {
    expect(solveSphericalTriangle(radians({a:90,b:90,c:90,A:90,B:90,C:89})).solutions).toHaveLength(0);
    const r=solveSphericalTriangle(radians({a:0.01,b:0.01,c:0.01})); expect(r.solutions).toHaveLength(1);
    expect(r.solutions[0]!.angles[0]).toBeCloseTo(Math.PI/3,7);
  });
});
