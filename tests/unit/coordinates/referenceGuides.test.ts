import { describe, expect, it } from 'vitest';
import { createObserverFrames, eqjToEqdMatrix } from '../../../src/adapters/astronomyEngine';
import { applyMatrix, transpose, vectorToAngles, type Matrix3 } from '../../../src/core/coordinates/frames';
import { buildReferenceSet, guidesInEqj } from '../../../src/core/coordinates/referenceGuides';
import type { Vec3 } from '../../../src/core/geometry/vector';

const UTC = Date.UTC(2025, 2, 20, 18, 30);
const SITE = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const frames = createObserverFrames(UTC, SITE);
const set = buildReferenceSet(frames, SITE.latitudeDeg);
const eqj = {
  horizon: guidesInEqj(set.local.horizon, frames.eqjToHorizontal),
  ecliptic: guidesInEqj(set.local.ecliptic, frames.eqjToEcliptic),
  galactic: guidesInEqj(set.local.galactic, frames.eqjToGalactic),
  meridian: guidesInEqj({ plane: set.local.meridian, grid: [] }, frames.eqjToHorizontal).plane,
};
const inFrame = (m: Matrix3, v: Vec3): Vec3 => applyMatrix(m, v);

describe('reference guides are built in their source frames and rotated to EQJ', () => {
  it('fundamental planes have zero latitude in their own frame', () => {
    for (const v of eqj.horizon.plane) expect(Math.abs(inFrame(frames.eqjToHorizontal, v)[2])).toBeLessThan(1e-14);
    for (const v of eqj.ecliptic.plane) expect(Math.abs(inFrame(frames.eqjToEcliptic, v)[2])).toBeLessThan(1e-14);
    for (const v of eqj.galactic.plane) expect(Math.abs(inFrame(frames.eqjToGalactic, v)[2])).toBeLessThan(1e-14);
  });

  it('grids contain parallels at ±30°, ±60° and six meridian circles', () => {
    expect(eqj.horizon.grid).toHaveLength(10);
    const alts = eqj.horizon.grid.slice(0, 4).map((curve) => vectorToAngles('horizontal', inFrame(frames.eqjToHorizontal, curve[7]!)).latDeg);
    expect(alts.map((a) => Math.round(a))).toEqual([-60, -30, 30, 60]);
  });

  it('the meridian lies in the plane through North, zenith and South (East component 0)', () => {
    for (const v of eqj.meridian) expect(Math.abs(inFrame(frames.eqjToHorizontal, v)[0])).toBeLessThan(1e-14);
  });

  it('markers: zenith/nadir, N/E/S/W and the celestial poles of date are where they are defined', () => {
    const marker = (id: string) => set.markers.find((m) => m.id === id)!.eqj;
    const h = (id: string) => vectorToAngles('horizontal', inFrame(frames.eqjToHorizontal, marker(id)));
    expect(h('zenith').latDeg).toBeCloseTo(90, 12);
    expect(h('nadir').latDeg).toBeCloseTo(-90, 12);
    expect(h('north').lonDeg).toBeCloseTo(0, 12);
    expect(h('east').lonDeg).toBeCloseTo(90, 12);
    expect(h('south').lonDeg).toBeCloseTo(180, 12);
    expect(h('west').lonDeg).toBeCloseTo(270, 12);
    // the true celestial pole of date from the provider's EQD matrix
    const poleOfDate = applyMatrix(transpose(eqjToEqdMatrix(UTC)), [0, 0, 1]);
    const ncp = marker('ncp-date');
    expect(Math.hypot(ncp[0] - poleOfDate[0], ncp[1] - poleOfDate[1], ncp[2] - poleOfDate[2])).toBeLessThan(1e-9);
    const gc = vectorToAngles('galactic', inFrame(frames.eqjToGalactic, marker('galactic-centre')));
    expect(gc.latDeg).toBeCloseTo(0, 12);
    expect(Math.min(gc.lonDeg!, 360 - gc.lonDeg!)).toBeLessThan(1e-12);
  });

  it('local curves are constant objects; only the matrices change with the instant', () => {
    const later = buildReferenceSet(createObserverFrames(UTC + 3600_000, SITE), SITE.latitudeDeg);
    expect(later.local).toBe(set.local);
  });

  it('ecliptic and galactic matrices are shared constants (rebuilt only when the horizon changes)', () => {
    const later = buildReferenceSet(createObserverFrames(UTC + 3600_000, SITE), SITE.latitudeDeg);
    expect(later.matrices.ecliptic).toBe(set.matrices.ecliptic);
    expect(later.matrices.galactic).toBe(set.matrices.galactic);
    expect(later.matrices.horizon).not.toBe(set.matrices.horizon);
  });
});
