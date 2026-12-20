import { describe, expect, it } from 'vitest';
import fixtures from '../fixtures/p17-olympiad-math-fixtures.json';
import { diurnalArc, HORIZON_THRESHOLDS_DEG } from '../../src/core/coordinates/diurnal';
import { EARTH_MEAN_RADIUS_M, horizonDip, parallacticAngleDeg, parallacticAngleRad } from '../../src/core/coordinates/observational';
import { classifyShadowConic, horizontalSundialAngleDeg, horizontalSundialLines, inverseGnomon } from '../../src/core/gnomon/sundial';
import { shadowOf } from '../../src/core/gnomon/shadow';
import { analyticEquationOfTime, equationOfTimeFromRa, meanSunLongitudeJ2000Deg, utcMsToJulianDate, wrapSignedDegrees } from '../../src/core/time/equationOfTime';
import { solarEquationOfTime } from '../../src/adapters/astronomyEngine';

describe('Stage P17 — diurnal arc, azimuth, twilight & culminations', () => {
  it('matches every fixture case in p17-olympiad-math-fixtures.json', () => {
    for (const c of fixtures.diurnalCases) {
      const r = diurnalArc(c.input.phi_deg, c.input.delta_deg, c.input.h0_deg);
      const tol = c.tolerance_deg;
      expect(r.regime, c.id).toBe(c.expected.regime);
      expect(Math.abs(r.h0Deg - c.expected.H0_deg), `${c.id} H0`).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.durationHours - c.expected.duration_hours), `${c.id} duration`).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.hUpperDeg - c.expected.h_upper_deg), `${c.id} h_upper`).toBeLessThanOrEqual(tol);
      expect(Math.abs(r.hLowerDeg - c.expected.h_lower_deg), `${c.id} h_lower`).toBeLessThanOrEqual(tol);
      expect(r.meridianSide, `${c.id} side`).toBe(c.expected.meridian_side);
      if (c.expected.A_rise_deg === null) {
        expect(r.riseAzimuthDeg, `${c.id} A_rise`).toBeNull();
        expect(r.setAzimuthDeg, `${c.id} A_set`).toBeNull();
      } else {
        expect(r.riseAzimuthDeg, `${c.id} A_rise`).not.toBeNull();
        expect(r.setAzimuthDeg, `${c.id} A_set`).not.toBeNull();
        expect(Math.abs(r.riseAzimuthDeg! - c.expected.A_rise_deg), `${c.id} A_rise`).toBeLessThanOrEqual(tol);
        expect(Math.abs(r.setAzimuthDeg! - c.expected.A_set_deg!), `${c.id} A_set`).toBeLessThanOrEqual(tol);
      }
    }
  });

  it('handles zenith transit, exact polar circle, south pole, and invalid bounds', () => {
    const zenith = diurnalArc(35.6892, 35.6892, 0);
    expect(zenith.meridianSide).toBe('zenith');
    expect(zenith.hUpperDeg).toBeCloseTo(90, 9);

    const southPoleWinter = diurnalArc(-90, 20, HORIZON_THRESHOLDS_DEG.geometric);
    expect(southPoleWinter.regime).toBe('never_rises');
    expect(southPoleWinter.hUpperDeg).toBeCloseTo(-20, 9);
    expect(southPoleWinter.hLowerDeg).toBeCloseTo(-20, 9);

    const polarDayCircle = diurnalArc(90 - 23.439291, 23.439291, 0);
    expect(polarDayCircle.regime).toBe('circumpolar');
    expect(polarDayCircle.hLowerDeg).toBeCloseTo(0, 6);

    expect(() => diurnalArc(91, 0)).toThrow(RangeError);
    expect(() => diurnalArc(0, -91)).toThrow(RangeError);
    expect(() => diurnalArc(0, 0, Number.NaN)).toThrow(RangeError);
  });

  it('exposes canonical twilight thresholds', () => {
    expect(HORIZON_THRESHOLDS_DEG.geometric).toBe(0);
    expect(HORIZON_THRESHOLDS_DEG.apparentSunrise).toBeCloseTo(-50 / 60, 10);
    expect(HORIZON_THRESHOLDS_DEG.civilTwilight).toBe(-6);
    expect(HORIZON_THRESHOLDS_DEG.nauticalTwilight).toBe(-12);
    expect(HORIZON_THRESHOLDS_DEG.astronomicalTwilight).toBe(-18);
  });
});

describe('Stage P17 — parallactic angle & horizon dip', () => {
  it('matches every parallactic angle fixture case', () => {
    for (const c of fixtures.parallacticAngleCases) {
      const q = parallacticAngleDeg(c.input.phi_deg, c.input.delta_deg, c.input.H_deg);
      if (c.expected_q_deg === null) {
        expect(q, c.id).toBeNull();
      } else {
        expect(q, c.id).not.toBeNull();
        expect(Math.abs(q! - c.expected_q_deg), c.id).toBeLessThanOrEqual(c.tolerance_deg);
      }
    }
  });

  it('stays finite and well-behaved at geographic poles and rejects out-of-range inputs', () => {
    expect(parallacticAngleDeg(90, 20, 45)).toBeCloseTo(0, 9);
    expect(parallacticAngleDeg(-90, -20, 45)).toBeCloseTo(180, 9);
    expect(parallacticAngleRad(0, 0, Math.PI / 2)).toBeCloseTo(Math.PI / 2, 12);
    expect(parallacticAngleDeg(0, 90, 0)).toBeNull();
    expect(() => parallacticAngleDeg(95, 0, 0)).toThrow(RangeError);
    expect(() => parallacticAngleDeg(0, -95, 0)).toThrow(RangeError);
  });

  it('matches every horizon dip fixture case using mean Earth radius 6,371,000 m', () => {
    expect(EARTH_MEAN_RADIUS_M).toBe(fixtures.conventions.earthMeanRadiusM);
    for (const c of fixtures.horizonDipCases) {
      const d = horizonDip(c.input.height_m);
      expect(Math.abs(d.geometricDeg - c.expected.geometric_deg), `${c.id} geom deg`).toBeLessThanOrEqual(c.tolerance_deg);
      expect(Math.abs(d.geometricArcmin - c.expected.geometric_arcmin), `${c.id} geom arcmin`).toBeLessThanOrEqual(c.tolerance_deg * 60);
      expect(Math.abs(d.refractedDeg - c.expected.refracted_deg), `${c.id} refr deg`).toBeLessThanOrEqual(c.tolerance_deg);
      expect(Math.abs(d.refractedArcmin - c.expected.refracted_arcmin), `${c.id} refr arcmin`).toBeLessThanOrEqual(c.tolerance_deg * 60);
    }
    expect(() => horizonDip(-1)).toThrow(RangeError);
    expect(() => horizonDip(100, 0)).toThrow(RangeError);
  });
});

describe('Stage P17 — gnomon conic classifier, sundial lines & inverse solver', () => {
  it('matches every conic classification fixture case', () => {
    for (const c of fixtures.sundialAndConicCases.conicClassification) {
      expect(classifyShadowConic(c.phi_deg, c.delta_deg), `phi=${c.phi_deg}, dec=${c.delta_deg}`).toBe(c.expected);
    }
    expect(() => classifyShadowConic(91, 0)).toThrow(RangeError);
  });

  it('matches every horizontal sundial hour-line fixture case', () => {
    for (const c of fixtures.sundialAndConicCases.horizontalSundialTehran) {
      expect(horizontalSundialAngleDeg(c.phi_deg, c.H_deg), `H=${c.H_deg}`).toBeCloseTo(c.expected_X_deg, 5);
    }
    const lines = horizontalSundialLines(35.6892);
    expect(lines).toHaveLength(13); // -6h .. +6h inclusive
    expect(lines[0]!.lineAngleDeg).toBeCloseTo(-90, 9);
    expect(lines[6]!.lineAngleDeg).toBe(0);
    expect(lines[12]!.lineAngleDeg).toBeCloseTo(90, 9);
    // Equator horizontal sundial collapses all daylight hour lines to 0° (noon line)
    expect(horizontalSundialAngleDeg(0, 45)).toBe(0);
  });

  it('round-trips inverseGnomon cleanly against shadowOf', () => {
    const rodHeightM = 1.5;
    // Sun at Az = 210°, Alt = 35° (SW sky) -> shadow toward Az = 30° (NE)
    const azDeg = 210;
    const altDeg = 35;
    const azRad = (azDeg * Math.PI) / 180;
    const altRad = (altDeg * Math.PI) / 180;
    const sunEnu: [number, number, number] = [
      Math.cos(altRad) * Math.sin(azRad),
      Math.cos(altRad) * Math.cos(azRad),
      Math.sin(altRad),
    ];
    const shadow = shadowOf(rodHeightM, sunEnu);
    expect(shadow.kind).toBe('finite');
    if (shadow.kind !== 'finite') return;
    const recovered = inverseGnomon(rodHeightM, shadow.lengthM, shadow.bearingDeg);
    expect(recovered.sunAltitudeDeg).toBeCloseTo(altDeg, 9);
    expect(recovered.sunAzimuthDeg!).toBeCloseTo(azDeg, 9);

    const zenith = inverseGnomon(1, 0, null);
    expect(zenith.sunAltitudeDeg).toBe(90);
    expect(zenith.sunAzimuthDeg).toBeNull();
    expect(() => inverseGnomon(1, 1, null)).toThrow(RangeError);
    expect(() => inverseGnomon(0, 1, 90)).toThrow(RangeError);
  });
});

describe('Stage P17 — Equation of Time (analytic decomposition & provider exact)', () => {
  it('matches every analytic EoT fixture case', () => {
    for (const c of fixtures.equationOfTimeAnalyticCases) {
      const e = analyticEquationOfTime(c.day_of_year);
      expect(e.eccentricityMin, `DOY ${c.day_of_year} ecc`).toBeCloseTo(c.eccentricity_min, 3);
      expect(e.obliquityMin, `DOY ${c.day_of_year} obl`).toBeCloseTo(c.obliquity_min, 3);
      expect(e.totalMin, `DOY ${c.day_of_year} total`).toBeCloseTo(c.total_min, 3);
    }
    // Zero eccentricity + zero obliquity => identically zero EoT
    const flat = analyticEquationOfTime(100, { eccentricity: 0, obliquityDeg: 0 });
    expect(flat.totalMin).toBe(0);
    expect(() => analyticEquationOfTime(10, { eccentricity: 1 })).toThrow(RangeError);
    expect(() => analyticEquationOfTime(10, { obliquityDeg: 90 })).toThrow(RangeError);
  });

  it('handles RA wrapping cleanly and matches J2000 reference longitude & real annual EoT extrema', () => {
    expect(wrapSignedDegrees(359)).toBeCloseTo(-1, 12);
    expect(wrapSignedDegrees(-181)).toBeCloseTo(179, 12);
    expect(equationOfTimeFromRa(1, 359).minutes).toBeCloseTo(8, 12);
    expect(meanSunLongitudeJ2000Deg(2_451_545.0)).toBeCloseTo(280.4664567, 6);
    expect(utcMsToJulianDate(Date.UTC(2000, 0, 1, 12))).toBeCloseTo(2_451_545.0, 9);

    // Known 2026 Equation of Time benchmarks (AST - MST, minutes; tolerance 0.3 min covers minor nutation/calendar shift):
    const feb11 = solarEquationOfTime(Date.UTC(2026, 1, 11, 12));
    const apr15 = solarEquationOfTime(Date.UTC(2026, 3, 15, 12));
    const may14 = solarEquationOfTime(Date.UTC(2026, 4, 14, 12));
    const jul26 = solarEquationOfTime(Date.UTC(2026, 6, 26, 12));
    const nov03 = solarEquationOfTime(Date.UTC(2026, 10, 3, 12));
    expect(feb11.minutes).toBeLessThan(-13.8);
    expect(feb11.minutes).toBeGreaterThan(-14.6);
    expect(Math.abs(apr15.minutes)).toBeLessThan(0.5);
    expect(may14.minutes).toBeGreaterThan(3.4);
    expect(may14.minutes).toBeLessThan(4.1);
    expect(jul26.minutes).toBeLessThan(-6.0);
    expect(jul26.minutes).toBeGreaterThan(-6.8);
    expect(nov03.minutes).toBeGreaterThan(16.0);
    expect(nov03.minutes).toBeLessThan(16.9);
  });
});
