import { describe, expect, it } from 'vitest';
import {
  epochFromPrecessionAngleDeg,
  precessionAngleDegFromEpoch,
  precessionEpochToEqjFrame,
} from '../../src/core/coordinates/precession';
import { observerFromZenithEqj } from '../../src/core/coordinates/olympiadOverlays';
import { findMagneticSnap } from '../../src/core/geometry/snap';
import { sampleSatelliteOrbit3dEqj } from '../../src/core/geometry/satellites';

describe('Stage P27 — precession coupling, magnetic snap, zenith drag & 3D satellites', () => {
  it('round-trips precession angle ↔ epoch year and couples pole, γ, equator & PZ meridian', () => {
    for (const yr of [-10000, -2800, 0, 2000, 7500, 13700]) {
      const ang = precessionAngleDegFromEpoch(yr);
      expect(Math.abs(epochFromPrecessionAngleDeg(ang) - yr)).toBeLessThanOrEqual(40);
    }
    const zEqj: [number, number, number] = [Math.cos((35.69 * Math.PI) / 180), 0, Math.sin((35.69 * Math.PI) / 180)];
    const thuban = precessionEpochToEqjFrame(-2800, zEqj);
    expect(thuban.nearestPoleStar).toBe('Thuban');
    expect(thuban.equatorCircleEqj.length).toBeGreaterThan(30);
    expect(thuban.meridianArcEqj.length).toBeGreaterThan(10);
    // Equator points must stay orthogonal to the precessed pole P.
    for (const pt of thuban.equatorCircleEqj) {
      const dot = pt[0] * thuban.eqjVec[0] + pt[1] * thuban.eqjVec[1] + pt[2] * thuban.eqjVec[2];
      expect(Math.abs(dot)).toBeLessThan(1e-9);
    }
    const j2000 = precessionEpochToEqjFrame(2000, zEqj);
    expect(j2000.vernalEquinoxEqj[0]).toBeCloseTo(1, 6);
    expect(thuban.vernalEquinoxEqj[0]).not.toBeCloseTo(j2000.vernalEquinoxEqj[0], 1);
  });

  it('snaps within 5° with point priority over circles and ignores targets beyond threshold', () => {
    const pts = [{ id: 'p', label: 'P', eqj: [0, 0, 1] as const, kind: 'reference' as const }];
    const circles = [{ id: 'eq', label: 'Equator', normalEqj: [0, 0, 1] as const }];

    const nearPole = findMagneticSnap([0.04, 0, Math.sqrt(1 - 0.04 * 0.04)], pts, circles, 5);
    expect(nearPole?.targetKind).toBe('point');
    expect(nearPole?.label).toBe('P');

    const nearEq = findMagneticSnap([Math.cos(0.03), 0, Math.sin(0.03)], pts, circles, 5);
    expect(nearEq?.targetKind).toBe('circle');
    expect(nearEq?.label).toBe('Equator');
    expect(Math.abs(nearEq?.snappedEqj[2] ?? 1)).toBeLessThan(1e-9);

    const far = findMagneticSnap([Math.SQRT1_2, 0, Math.SQRT1_2], pts, circles, 5);
    expect(far).toBeNull();
  });

  it('recovers observer latitude and longitude when dragging Zenith Z', () => {
    const phi = 35.6892;
    const rad = (phi * Math.PI) / 180;
    const res = observerFromZenithEqj([Math.cos(rad), 0, Math.sin(rad)], 0, [0, 0, 1]);
    expect(res.latitudeDeg).toBeCloseTo(phi, 3);
    expect(res.longitudeDeg).toBeCloseTo(0, 3);

    const poleClamp = observerFromZenithEqj([0, 0, 1], 0, [0, 0, 1]);
    expect(poleClamp.latitudeDeg).toBe(89.5);
  });

  it('projects analytical satellite orbit, nodes (Ω/☋), and live position onto unit EQJ sphere', () => {
    const o1 = sampleSatelliteOrbit3dEqj({ aKm: 7000, e: 0.04, iDeg: 51.6, raanDeg: 40, argLatDeg: 30 }, 64);
    expect(o1.ringEqj.length).toBe(65);
    const len = Math.hypot(o1.bodyEqj[0], o1.bodyEqj[1], o1.bodyEqj[2]);
    expect(len).toBeCloseTo(1, 6);
    expect(o1.ascendingNodeEqj[0]).toBeCloseTo(-o1.descendingNodeEqj[0], 6);
    expect(o1.ascendingNodeEqj[1]).toBeCloseTo(-o1.descendingNodeEqj[1], 6);

    const o2 = sampleSatelliteOrbit3dEqj({ aKm: 7000, e: 0.04, iDeg: 51.6, raanDeg: 140, argLatDeg: 30 }, 64);
    expect(o2.ascendingNodeEqj[0]).not.toBeCloseTo(o1.ascendingNodeEqj[0], 2);
  });
});
