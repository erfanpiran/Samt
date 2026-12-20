import { describe, expect, it } from 'vitest';
import { bodyState, createObserverFrames } from '../../../src/adapters/astronomyEngine';
import { applyMatrix, vectorToAngles } from '../../../src/core/coordinates/frames';
import { frustumTest, skyCamera, toCamera, type FovAxis } from '../../../src/core/view/skyCamera';
import fixture from '../../fixtures/p07-checklist-scenarios.json';

// The fixed acceptance scenarios of docs/HANDOFF.md (P07): the expected screen position comes from the computed
// topocentric Sun direction projected through the core camera model — never from an assumed direction of motion.

const utcMs = (text: string): number => Date.parse(`${text.replace(' ', 'T')}Z`);

describe('P07 fixed checklist scenarios (adapter direction → core camera projection)', () => {
  for (const scenario of fixture.scenarios) {
    it(`${scenario.id}: Sun direction and image-plane position match the documented values`, () => {
      for (const sample of scenario.samples) {
        const t = utcMs(sample.utc);
        const frames = createObserverFrames(t, scenario.site);
        const sun = bodyState('sun', 'topocentric', t, scenario.site);
        const enu = applyMatrix(frames.eqjToHorizontal, sun.direction);
        const angles = vectorToAngles('horizontal', enu);
        expect(Math.abs(angles.lonDeg! - sample.sun.azimuthDeg)).toBeLessThan(6e-4);
        expect(Math.abs(angles.latDeg - sample.sun.altitudeDeg)).toBeLessThan(6e-4);
        // any aspect ratio: with the horizontal axis governing, x/z and y/z do not depend on it
        for (const aspect of [0.8, 1.6, 2.4]) {
          const camera = skyCamera(scenario.pointing, { axis: fixture.fovAxis as FovAxis, degrees: fixture.fovDeg }, aspect);
          const [x, y, z] = toCamera(camera.basis, enu);
          expect(z).toBeGreaterThan(0);
          expect(Math.abs(x / z - sample.sun.planeX)).toBeLessThan(6e-5);
          expect(Math.abs(y / z - sample.sun.planeY)).toBeLessThan(6e-5);
          expect(frustumTest(camera, enu).inside).toBe(Math.abs(y / z) <= camera.fov.tanHalfV);
        }
      }
    });
  }

  it('the direction of apparent motion differs between the scenarios (it is computed, not assumed)', () => {
    const dx = fixture.scenarios.map((s) => s.samples[1]!.sun.planeX - s.samples[0]!.sun.planeX);
    expect(dx[0]).toBeGreaterThan(0); // Tehran facing south: to the right (west)
    expect(dx[1]).toBeLessThan(0); // Cape Town facing north: to the left (west)
  });
});
