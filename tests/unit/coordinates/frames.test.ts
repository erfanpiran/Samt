import { describe, expect, it } from 'vitest';
import { createObserverFrames } from '../../../src/adapters/astronomyEngine';
import {
  EQJ_TO_GALACTIC,
  FRAME_IDS,
  IDENTITY,
  allFrameAngles,
  anglesToVector,
  applyMatrix,
  axisRotation,
  eqjToFrame,
  frameToEqj,
  multiply,
  normalizeDegrees,
  orthonormalityError,
  transpose,
  vectorToAngles,
  type FrameId,
} from '../../../src/core/coordinates/frames';
import { anglesToInputText, parseFrameInput } from '../../../src/core/coordinates/frameInput';
import { unitVector, type UnitVec3 } from '../../../src/core/geometry/vector';

const unit = (v: [number, number, number]): UnitVec3 => {
  const r = unitVector(v);
  if (!r.ok) throw new Error('bad vector');
  return r.value;
};
const angleBetween = (a: readonly number[], b: readonly number[]): number => {
  const cross = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  return Math.atan2(Math.hypot(cross[0]!, cross[1]!, cross[2]!), a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!);
};

const TEHRAN = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const FRAMES = createObserverFrames(Date.UTC(2025, 2, 20, 18, 30), TEHRAN);

/** Deterministic pseudo-random directions (no Math.random: reproducible). */
function sampleDirections(n: number): UnitVec3[] {
  const out: UnitVec3[] = [];
  let seed = 12345;
  const next = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < n; i += 1) out.push(unit([next() * 2 - 1, next() * 2 - 1, next() * 2 - 1]));
  return out;
}

describe('matrix helpers', () => {
  it('axis rotations are proper rotations and compose with their transposes to identity', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      const r = axisRotation(axis, 0.7);
      const { maxDeviation, determinant } = orthonormalityError(r);
      expect(maxDeviation).toBeLessThan(1e-15);
      expect(determinant).toBeCloseTo(1, 15);
      const p = multiply(r, transpose(r));
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) expect(p[i]![j]!).toBeCloseTo(IDENTITY[i]![j]!, 15);
    }
  });

  it('every frame matrix in the context is a proper rotation (no mirror anywhere)', () => {
    for (const m of [FRAMES.eqjToHorizontal, FRAMES.eqjToEcliptic, FRAMES.eqjToGalactic]) {
      const { maxDeviation, determinant } = orthonormalityError(m);
      expect(maxDeviation).toBeLessThan(1e-14);
      expect(determinant).toBeCloseTo(1, 13);
    }
  });
});

describe('frame round trips', () => {
  it.each(FRAME_IDS)('EQJ → %s → EQJ returns the same direction (< 1e-15 rad)', (frame) => {
    for (const v of sampleDirections(200)) {
      const back = frameToEqj(FRAMES, frame, eqjToFrame(FRAMES, frame, v));
      expect(angleBetween(back, v)).toBeLessThan(1e-15 * 4);
    }
  });

  it.each(FRAME_IDS)('vector → angles → vector in %s (< 1e-14 rad, away from the poles)', (frame) => {
    for (const v of sampleDirections(200)) {
      const angles = vectorToAngles(frame, v);
      expect(angles.lonDeg).toBeDefined();
      const back = anglesToVector(frame, angles.lonDeg!, angles.latDeg);
      expect(angleBetween(back, v)).toBeLessThan(1e-14);
    }
  });

  it('frame A → frame B via EQJ preserves the direction (inspector frame switch never moves a point)', () => {
    for (const v of sampleDirections(50)) {
      for (const a of FRAME_IDS) {
        for (const b of FRAME_IDS) {
          const inA = eqjToFrame(FRAMES, a, v);
          const inB = eqjToFrame(FRAMES, b, frameToEqj(FRAMES, a, inA));
          expect(angleBetween(frameToEqj(FRAMES, b, inB), v)).toBeLessThan(1e-14);
        }
      }
    }
  });
});

describe('angle wrapping and units', () => {
  it('wraps longitudes to [0, 360) and never returns -0 or 360', () => {
    expect(normalizeDegrees(370)).toBeCloseTo(10, 12);
    expect(normalizeDegrees(-15)).toBe(345);
    expect(normalizeDegrees(720)).toBe(0);
    expect(Object.is(normalizeDegrees(-0), 0)).toBe(true);
    expect(Object.is(normalizeDegrees(-360), 0)).toBe(true);
    expect(normalizeDegrees(-1e-17)).toBeLessThan(360);
    expect(normalizeDegrees(359.9999999)).toBeCloseTo(359.9999999, 9);
  });

  it('RA in hours and degrees: 24 h = 360°, 1 h = 15°, and 25 h wraps to 1 h', () => {
    const hours = parseFrameInput({ frame: 'equatorial', lon: '6', lonUnit: 'hours', lat: '0' });
    const degrees = parseFrameInput({ frame: 'equatorial', lon: '90', lonUnit: 'degrees', lat: '0' });
    expect(hours.ok && degrees.ok).toBe(true);
    if (!hours.ok || !degrees.ok) return;
    expect(angleBetween(hours.value.direction, [0, 1, 0])).toBeLessThan(1e-15);
    expect(angleBetween(degrees.value.direction, [0, 1, 0])).toBeLessThan(1e-15);
    const wrapped = parseFrameInput({ frame: 'equatorial', lon: '25', lonUnit: 'hours', lat: '10' });
    expect(wrapped.ok && wrapped.value.lonDeg).toBeCloseTo(15, 12);
    const full = parseFrameInput({ frame: 'equatorial', lon: '24', lonUnit: 'hours', lat: '0' });
    expect(full.ok && full.value.lonDeg).toBe(0);
  });

  it('hours apply only to RA: the other frames always read degrees', () => {
    const r = parseFrameInput({ frame: 'galactic', lon: '6', lonUnit: 'hours', lat: '0' });
    expect(r.ok && r.value.lonDeg).toBe(6);
  });

  it('latitudes are signed, limited to [−90, 90] and never wrapped', () => {
    for (const frame of FRAME_IDS) {
      expect(parseFrameInput({ frame, lon: '0', lonUnit: 'degrees', lat: '90.0001' }).ok).toBe(false);
      expect(parseFrameInput({ frame, lon: '0', lonUnit: 'degrees', lat: '-91' }).ok).toBe(false);
      expect(parseFrameInput({ frame, lon: '0', lonUnit: 'degrees', lat: '-90' }).ok).toBe(true);
      expect(parseFrameInput({ frame, lon: 'abc', lonUnit: 'degrees', lat: '0' }).ok).toBe(false);
    }
    const south = parseFrameInput({ frame: 'equatorial', lon: '0', lonUnit: 'degrees', lat: '-30' });
    expect(south.ok && south.value.direction[2]).toBeCloseTo(-0.5, 15);
  });

  it('accepts Persian digits and a Persian decimal separator', () => {
    const r = parseFrameInput({ frame: 'equatorial', lon: '۱۲٫۵', lonUnit: 'hours', lat: '−۱۰' });
    expect(r.ok && r.value.lonDeg).toBeCloseTo(187.5, 12);
    expect(r.ok && r.value.latDeg).toBe(-10);
  });

  it('formats input text in the requested unit', () => {
    expect(anglesToInputText('equatorial', { lonDeg: 90, latDeg: -5 }, 'hours')).toEqual({ lon: '6.0000000', lat: '-5.000000' });
    expect(anglesToInputText('equatorial', { lonDeg: 90, latDeg: -5 }, 'degrees')).toEqual({ lon: '90.000000', lat: '-5.000000' });
    expect(anglesToInputText('horizontal', { lonDeg: undefined, latDeg: 90 }, 'hours').lon).toBe('0.000000');
  });
});

describe('poles: longitude is undefined, not invented', () => {
  it.each(FRAME_IDS)('%s: the frame poles have undefined longitude and latitude ±90', (frame) => {
    const north = vectorToAngles(frame, frame === 'horizontal' ? [0, 0, 1] : [0, 0, 1]);
    const south = vectorToAngles(frame, [0, 0, -1]);
    expect(north.lonDeg).toBeUndefined();
    expect(north.latDeg).toBe(90);
    expect(south.lonDeg).toBeUndefined();
    expect(south.latDeg).toBe(-90);
  });

  it('any longitude at latitude ±90 names the same pole', () => {
    for (const frame of FRAME_IDS) {
      const a = anglesToVector(frame, 0, 90);
      const b = anglesToVector(frame, 237, 90);
      expect(angleBetween(a, b)).toBeLessThan(1e-15);
    }
  });

  it('a point just off the pole keeps a defined longitude', () => {
    const v = anglesToVector('equatorial', 123, 89.9999);
    expect(vectorToAngles('equatorial', v).lonDeg).toBeCloseTo(123, 6);
  });

  it('horizon-bound zenith stays undefined in azimuth after a round trip through EQJ', () => {
    const zenithEnu = unit([0, 0, 1]);
    const eqj = frameToEqj(FRAMES, 'horizontal', zenithEnu);
    const angles = allFrameAngles(FRAMES, eqj);
    expect(angles.horizontal.lonDeg).toBeUndefined();
    expect(angles.horizontal.latDeg).toBeCloseTo(90, 12);
    expect(angles.equatorial.lonDeg).toBeDefined();
  });
});

describe('horizontal angle convention (ENU)', () => {
  const cases: [string, [number, number, number], number][] = [
    ['north', [0, 1, 0], 0],
    ['east', [1, 0, 0], 90],
    ['south', [0, -1, 0], 180],
    ['west', [-1, 0, 0], 270],
  ];
  it.each(cases)('%s on the horizon has azimuth %s° and altitude 0', (_name, enu, az) => {
    const a = vectorToAngles('horizontal', enu);
    expect(a.lonDeg).toBeCloseTo(az, 12);
    expect(a.latDeg).toBeCloseTo(0, 12);
    const back = anglesToVector('horizontal', az, 0);
    expect(angleBetween(back, enu)).toBeLessThan(1e-15);
  });
});

describe('galactic and ecliptic definitions', () => {
  const frames = (frame: FrameId, raDeg: number, decDeg: number) => vectorToAngles(frame, eqjToFrame(FRAMES, frame, anglesToVector('equatorial', raDeg, decDeg)));

  it('the galactic north pole (RA 192.8594812°, Dec 27.1282512°) has b = +90°', () => {
    expect(frames('galactic', 192.8594812065348, 27.12825118085622).latDeg).toBeCloseTo(90, 9);
  });

  it('the north celestial pole has galactic longitude 122.9319185680026°', () => {
    const v = applyMatrix(EQJ_TO_GALACTIC, [0, 0, 1]);
    expect(vectorToAngles('galactic', v).lonDeg).toBeCloseTo(122.9319185680026, 10);
  });

  it('the J2000 galactic centre direction (RA 266.405°, Dec −28.936°) is near l = 0, b = 0', () => {
    const a = frames('galactic', 266.40499, -28.93617);
    expect(Math.min(a.lonDeg!, 360 - a.lonDeg!)).toBeLessThan(1e-3);
    expect(Math.abs(a.latDeg)).toBeLessThan(1e-3);
  });

  it('ecliptic: the equinox is λ = β = 0 and the north celestial pole is at β = 90° − ε (ε = 84381.406″)', () => {
    const equinox = frames('ecliptic', 0, 0);
    expect(equinox.lonDeg).toBeCloseTo(0, 12);
    expect(equinox.latDeg).toBeCloseTo(0, 12);
    const pole = vectorToAngles('ecliptic', eqjToFrame(FRAMES, 'ecliptic', unit([0, 0, 1])));
    expect(pole.latDeg).toBeCloseTo(90 - 84381.406 / 3600, 8); // provider constant 0.40909260059599012 rad is 4.6e-12 rad off
    expect(pole.lonDeg).toBeCloseTo(90, 10);
  });

  it('the solstice direction RA 6h on the equator has β = −ε and λ = 90°', () => {
    const a = frames('ecliptic', 90, 0);
    expect(a.lonDeg).toBeCloseTo(90, 12);
    expect(a.latDeg).toBeCloseTo(-84381.406 / 3600, 8);
  });
});
