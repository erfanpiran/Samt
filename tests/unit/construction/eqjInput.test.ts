import { describe, expect, it } from 'vitest';
import { eqjToRaDecDisplay, parseAngularRadiusDeg, parseRaDec, parseUserNumber, raDecToEqj } from '../../../src/core/coordinates/eqjInput';

describe('numeric EQJ input', () => {
  it('RA in hours and in degrees describe the same direction (24 h = 360°)', () => {
    const h = raDecToEqj(6, 'hours', 0);
    const d = raDecToEqj(90, 'degrees', 0);
    expect(h.ok && d.ok).toBe(true);
    if (h.ok && d.ok) {
      expect(h.value[1]).toBeCloseTo(1, 15);
      for (let i = 0; i < 3; i += 1) expect(Math.abs(h.value[i]! - d.value[i]!)).toBeLessThanOrEqual(1e-16);
    }
  });

  it('round-trips through the display conversion', () => {
    const v = raDecToEqj(13.5, 'hours', -27.25);
    if (!v.ok) throw new Error('bad');
    const back = eqjToRaDecDisplay(v.value);
    expect(back.raHours).toBeCloseTo(13.5, 12);
    expect(back.raDeg).toBeCloseTo(202.5, 11);
    expect(back.decDeg).toBeCloseTo(-27.25, 12);
    const pole = raDecToEqj(0, 'hours', 90);
    if (pole.ok) expect(eqjToRaDecDisplay(pole.value).raDeg).toBeUndefined();
  });

  it('validates ranges per unit', () => {
    expect(raDecToEqj(24, 'hours', 0).ok).toBe(false);
    expect(raDecToEqj(359.9, 'degrees', 0).ok).toBe(true);
    expect(raDecToEqj(360, 'degrees', 0).ok).toBe(false);
    expect(raDecToEqj(-1, 'hours', 0).ok).toBe(false);
    expect(raDecToEqj(1, 'hours', 90.0001).ok).toBe(false);
    expect(raDecToEqj(1, 'hours', NaN).ok).toBe(false);
  });

  it('parses Persian/Arabic digits and decimal separators; rejects garbage', () => {
    expect(parseUserNumber('۱۲٫۵')).toBe(12.5);
    expect(parseUserNumber('٣,٢٥')).toBe(3.25);
    expect(parseUserNumber(' −45 ')).toBe(-45);
    expect(parseUserNumber('1e2')).toBe(100);
    for (const bad of ['', '-', '1e', 'abc', '1.2.3', 'Infinity', '12h']) expect(parseUserNumber(bad)).toBeNull();
    expect(parseRaDec('۶', 'hours', '۰').ok).toBe(true);
    expect(parseRaDec('x', 'hours', '0').ok).toBe(false);
  });

  it('small-circle radius must be strictly inside (0°, 180°)', () => {
    expect(parseAngularRadiusDeg('45').ok).toBe(true);
    for (const bad of ['0', '180', '-5', 'x']) expect(parseAngularRadiusDeg(bad).ok).toBe(false);
  });
});
