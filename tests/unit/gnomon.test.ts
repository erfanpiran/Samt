import { describe, expect, it } from 'vitest';
import {
  altAzToSceneVec,
  computeAnalemmaticDial,
  computeConicSummary,
  computeGnomonExtrema,
  computeHorizonDip,
  computeSolarRayGeometry,
  evaluateGnomon,
  gnomonTipVectorM,
  solveHeightForDipArcmin,
  solveLatitudeFromPrimeVertical,
  zoneTimeToSolarHourAngleHours,
} from '../../src/core/astronomy/gnomon';
import { horizontalSundialLines } from '../../src/core/gnomon/sundial';

const DEG = Math.PI / 180;

describe('SAMT v1.1 Stage 4 — pure gnomon, sundial & Olympiad lab math', () => {
  it('matches Tehran Winter Solstice 3h before sunset (oly-13: h ≈ 25.64°, L ≈ 2.083 m)', () => {
    const phi = 35.69;
    const dec = -23.44;
    const cosH0 = -Math.tan(phi * DEG) * Math.tan(dec * DEG);
    const H0Deg = (Math.acos(cosH0) * 180) / Math.PI;
    const HDeg = H0Deg - 45; // 3 hours before sunset
    const sinAlt = Math.sin(phi * DEG) * Math.sin(dec * DEG) + Math.cos(phi * DEG) * Math.cos(dec * DEG) * Math.cos(HDeg * DEG);
    const altDeg = (Math.asin(sinAlt) * 180) / Math.PI;
    const ev = evaluateGnomon({
      latitudeDeg: phi,
      declinationDeg: dec,
      sunAltitudeDeg: altDeg,
      sunAzimuthDeg: 220,
      heightM: 1,
      styleMode: 'vertical',
    });
    expect(altDeg).toBeCloseTo(25.64, 1);
    expect(ev.shadowLengthM).toBeCloseTo(2.083, 2);
    expect(ev.shadowBearingDeg).toBeCloseTo(40, 6);
  });

  it('matches Arctic Midnight Sun extrema (oly-14: L_min = 2.50 m, L_max = 6.00 m)', () => {
    const ex = computeGnomonExtrema(83.83, 15.63, 1.0);
    expect(ex.isCircumpolar).toBe(true);
    expect(ex.minShadowLengthM).toBeCloseTo(2.5, 1);
    expect(ex.maxShadowLengthM).toBeCloseTo(6.0, 1);
  });

  it('classifies shadow conics and exact eccentricity e = cos(φ) / |sin(δ)| (oly-15)', () => {
    const ellipse = computeConicSummary(83.5, 23.5);
    expect(ellipse.kind).toBe('ellipse');
    expect(ellipse.eccentricity).toBeCloseTo(0.2839, 3);

    const eq = computeConicSummary(35.69, 0.02);
    expect(eq.kind).toBe('straight-line');
    expect(Number.isFinite(eq.eccentricity)).toBe(false);

    const parabola = computeConicSummary(66.56, 23.44);
    expect(parabola.kind).toBe('parabola');
    expect(parabola.eccentricity).toBeCloseTo(1, 2);

    const hyp = computeConicSummary(35.69, 23.44);
    expect(hyp.kind).toBe('hyperbola');
    expect(hyp.eccentricity).toBeGreaterThan(1);
  });

  it('computes analemmatic hour angle γ and seasonal gnomon shift z (oly-15)', () => {
    const dial = computeAnalemmaticDial(35.69, 23.44, 1.999);
    // 9 AM solar time → H = -45°, |γ| = atan(tan(45°)/sin(35.69°)) ≈ 59.74°
    const h9 = dial.hours.find((h) => h.hourOffset === -3)!;
    expect(Math.abs(h9.gammaDeg)).toBeCloseTo(59.74, 1);
    // z = M * cos(35.69°) * tan(23.44°) ≈ 0.704 m
    expect(dial.gnomonShiftZM).toBeCloseTo(0.704, 2);
  });

  it('maintains horizontal polar sundial hour-line symmetry about noon', () => {
    const lines = horizontalSundialLines(35.69, 6);
    const noon = lines.find((l) => l.hourOffset === 0)!;
    expect(noon.lineAngleDeg).toBe(0);
    for (let h = 1; h <= 5; h += 1) {
      const pos = lines.find((l) => l.hourOffset === h)!;
      const neg = lines.find((l) => l.hourOffset === -h)!;
      expect(pos.lineAngleDeg).toBeCloseTo(-neg.lineAngleDeg, 8);
    }
  });

  it('solves Biruni horizon dip, Prime Vertical latitude, and Zone Time → HA_☉', () => {
    const milad = computeHorizonDip(435);
    expect(milad.horizonDistanceKm).toBeCloseTo(74.45, 2);
    expect(solveHeightForDipArcmin(34)).toBeCloseTo(311.6, 0);

    const phi = solveLatitudeFromPrimeVertical(23.44, 25);
    expect(phi).toBeCloseTo(70.26, 2);

    const ha = zoneTimeToSolarHourAngleHours(8 + 46 / 60 + 22 / 3600, 11, 163.2333, -10.5);
    expect(ha).toBeGreaterThan(0);
    expect(ha).toBeLessThan(24);
  });

  it('maintains exact 3D solar ray collinearity |(shadowTip - tipPos) × sunDir| < 1e-6 across styles, tilts, altitudes & azimuths', () => {
    const crossNorm = (a: readonly [number, number, number], b: readonly [number, number, number]) => {
      const cx = a[1] * b[2] - a[2] * b[1];
      const cy = a[2] * b[0] - a[0] * b[2];
      const cz = a[0] * b[1] - a[1] * b[0];
      return Math.hypot(cx, cy, cz);
    };
    const cases: readonly { alt: number; az: number }[] = [
      { alt: 12, az: 78 },
      { alt: 35, az: 145 },
      { alt: 58, az: 210 },
      { alt: 74, az: 315 },
      { alt: 89, az: 180 },
    ];
    for (const styleMode of ['vertical', 'polar', 'custom'] as const) {
      const { tip } = gnomonTipVectorM(1.4, styleMode, 35.69, 32, 125);
      // Convert ENU [e, n, u] -> Three.js Y-up [e, u, -n]
      const tipScene: readonly [number, number, number] = [tip[0], tip[2], -tip[1]];
      for (const { alt, az } of cases) {
        const sunDir = altAzToSceneVec(alt, az);
        const ray = computeSolarRayGeometry(tipScene, sunDir, 4.0);
        expect(ray).not.toBeNull();
        expect(ray!.shadowTipPos[1]).toBe(0);
        const tipToShadow: readonly [number, number, number] = [
          ray!.shadowTipPos[0] - ray!.tipPos[0],
          ray!.shadowTipPos[1] - ray!.tipPos[1],
          ray!.shadowTipPos[2] - ray!.tipPos[2],
        ];
        const tipToSun: readonly [number, number, number] = [
          ray!.sunOrbPos[0] - ray!.tipPos[0],
          ray!.sunOrbPos[1] - ray!.tipPos[1],
          ray!.sunOrbPos[2] - ray!.tipPos[2],
        ];
        expect(crossNorm(tipToShadow, sunDir)).toBeLessThan(1e-6);
        expect(crossNorm(tipToSun, sunDir)).toBeLessThan(1e-6);
      }
    }
    expect(computeSolarRayGeometry([0, 1, 0], altAzToSceneVec(-5, 180))).toBeNull();
  });
});
