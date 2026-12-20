import { describe, expect, it } from 'vitest';
import { ANALYTIC_SUNLIGHT, fromMetres, groundPoint, shadowOf, toMetres } from '../../../src/core/gnomon/shadow';

describe('ideal ENU gnomon (analytic, no date/provider)', () => {
  it.each([
    ['north', [0, -1, 0], 180], ['east', [-1, 0, 0], 270],
    ['south', [0, 1, 0], 0], ['west', [1, 0, 0], 90],
  ] as const)('%s sunlight at 45 degrees: length 1 and opposite bearing', (sun, tip, bearing) => {
    const result = shadowOf(1, ANALYTIC_SUNLIGHT[sun]);
    expect(result.kind).toBe('finite');
    if (result.kind !== 'finite') throw new Error('finite expected');
    result.tipM.forEach((x, i) => expect(x).toBeCloseTo(tip[i]!, 12));
    expect(result.lengthM).toBeCloseTo(1, 12);
    expect(result.bearingDeg).toBeCloseTo(bearing, 12);
  });

  it('scales with physical rod height and converts units only at the boundary', () => {
    for (const height of [toMetres(100, 'cm'), toMetres(1 / 0.3048, 'ft'), 1]) {
      const r = shadowOf(height, ANALYTIC_SUNLIGHT.east);
      if (r.kind !== 'finite') throw new Error('finite expected');
      expect(r.lengthM).toBeCloseTo(1, 12);
      expect(r.bearingDeg).toBe(270);
    }
    const r = shadowOf(2.5, ANALYTIC_SUNLIGHT.north);
    expect(r).toMatchObject({ kind: 'finite', lengthM: 2.5 });
    expect(fromMetres(2.5, 'cm')).toBe(250);
    expect(fromMetres(toMetres(7, 'ft'), 'ft')).toBeCloseTo(7, 14);
  });

  it('cross-checks g/tan(h) to relative 1e-12 across heights, bearings and altitudes', () => {
    for (const g of [1e-6, 1, 1e6]) for (const h of [1e-8, 0.1, 10, 45, 89.99999]) for (const a of [0, 37, 90, 180, 270]) {
      const hr = h * Math.PI / 180, ar = a * Math.PI / 180;
      const r = shadowOf(g, [Math.cos(hr) * Math.sin(ar), Math.cos(hr) * Math.cos(ar), Math.sin(hr)]);
      if (r.kind !== 'finite') throw new Error('finite expected');
      const expected = g / Math.tan(hr);
      expect(Math.abs(r.lengthM / expected - 1)).toBeLessThan(1e-12);
      expect(r.bearingDeg).toBeCloseTo((a + 180) % 360, 10);
    }
  });

  it('exact zenith is zero and near-zenith has a tiny length but no fabricated bearing', () => {
    expect(shadowOf(1, [0, 0, 1])).toEqual({ kind: 'finite', tipM: [-0, -0, 0], lengthM: 0, bearingDeg: null });
    const r = shadowOf(1, [1e-14, 0, 1]);
    expect(r).toMatchObject({ kind: 'finite', lengthM: 1e-14, bearingDeg: null });
  });

  it('horizon diverges, negative altitude has no shadow, tiny positive altitude is never night', () => {
    expect(shadowOf(1, [1, 0, 0])).toEqual({ kind: 'horizon' });
    expect(shadowOf(1, [1, 0, -1e-15])).toEqual({ kind: 'night' });
    const low = shadowOf(1, [1, 0, 1e-15]);
    if (low.kind !== 'finite') throw new Error('finite expected');
    expect(Math.abs(low.lengthM / 1e15 - 1)).toBeLessThan(1e-12);
    expect(shadowOf(1, [1, 0, Number.MIN_VALUE])).toEqual({ kind: 'overflow' });
    // Divide after multiplying: east/up alone would overflow although the physical length fits.
    const large = shadowOf(1e-6, [1, 0, 1e-310]);
    if (large.kind !== 'finite') throw new Error('representable length expected');
    expect(Math.abs(large.lengthM / 1e304 - 1)).toBeLessThan(1e-12);
  });

  it('clips only the drawing, keeping the scientific tip and bearing intact', () => {
    const r = shadowOf(1, ANALYTIC_SUNLIGHT.low);
    if (r.kind !== 'finite') throw new Error('finite expected');
    const clipped = groundPoint(r.tipM, 5);
    expect(clipped).toMatchObject({ eastM: -5, northM: -0, clipped: true });
    expect(r.lengthM).toBeGreaterThan(572);
    expect(r.bearingDeg).toBe(270);
    expect(groundPoint([3, 4, 0], 5)).toEqual({ eastM: 3, northM: 4, clipped: false });
  });

  it('rejects invalid scientific inputs without NaN results', () => {
    for (const height of [0, -1, NaN, Infinity]) expect(() => shadowOf(height, [0, 0, 1])).toThrow();
    for (const v of [[0, 0, 0], [NaN, 0, 1], [Infinity, 1, 0]] as const) expect(() => shadowOf(1, v)).toThrow();
  });
});
