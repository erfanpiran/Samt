import { describe, expect, it } from 'vitest';
import { civilDate, civilDay, dailyTimes, daylightSegments, shadowSamples, type DailyShadowTrace } from '../../../src/core/gnomon/dailyTrace';
import { ANALYTIC_SUNLIGHT } from '../../../src/core/gnomon/shadow';
import { GnomonTraceService } from '../../../src/state/gnomonTrace';
import { applyMatrix, vectorToAngles } from '../../../src/core/coordinates/frames';
import { bodyState, eqjToEnuMatrix } from '../../../src/adapters/astronomyEngine';

describe('civil-day UTC grid and trace contract', () => {
  it.each([
    ['2026-10-04', 'Asia/Tehran', 24],
    ['2026-03-08', 'America/New_York', 23],
    ['2026-11-01', 'America/New_York', 25],
    ['2026-10-04', 'Australia/Lord_Howe', 23.5],
    ['2021-03-22', 'Asia/Tehran', 23],
  ])('%s in %s spans %s elapsed hours', (date, zone, hours) => {
    const day = civilDay(date as string, zone as string);
    expect((day.endUtcMs - day.startUtcMs) / 3_600_000).toBe(hours);
    const times = dailyTimes(day);
    expect(times).toHaveLength(Number(hours) * 12 + 1);
    for (const instant of times) expect(civilDate(instant, zone as string)).toBe(date);
    expect(times[0]).toBe(day.startUtcMs);
    expect(times[times.length - 1]).toBe(day.endUtcMs - 1000);
  });

  it('rejects invalid dates, invalid zones and entire skipped days', () => {
    for (const date of ['2026-02-30', '', '2011-12-30']) expect(() => civilDay(date, 'Pacific/Apia')).toThrow();
    expect(() => civilDay('2026-01-01', 'nonsense')).toThrow();
    expect(() => dailyTimes(civilDay('2026-01-01', 'UTC'), 0)).toThrow();
  });

  it('does not connect night/horizon gaps', () => {
    const samples = shadowSamples([0, 1, 2, 3, 4], [ANALYTIC_SUNLIGHT.north, ANALYTIC_SUNLIGHT.night, ANALYTIC_SUNLIGHT.south, ANALYTIC_SUNLIGHT.horizon, ANALYTIC_SUNLIGHT.east], 1);
    expect(daylightSegments(samples).map((s) => s.map((x) => x.utcMs))).toEqual([[0], [2], [4]]);
  });

  it('reuses the cancellation scheduler, exports UTC/SI data and matches current topocentric integration', () => {
    const tasks: (() => void)[] = [], results: DailyShadowTrace[] = [];
    const service = new GnomonTraceService((r) => results.push(r), (task) => tasks.push(task));
    const site = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
    const stale = civilDay('2026-10-03', 'Asia/Tehran'), latest = civilDay('2026-10-04', 'Asia/Tehran');
    service.request(stale, site, 1);
    tasks.shift()!(); // one chunk of the old job has actually run
    service.request(latest, site, 2);
    while (tasks.length) tasks.shift()!();
    expect(results).toHaveLength(1);
    const trace = results[0]!;
    expect(trace.schema).toBe('sal.gnomon-trace.v1');
    expect(trace.day).toEqual(latest);
    expect(trace.samples).toHaveLength(289);
    expect(JSON.parse(JSON.stringify(trace))).toEqual(trace);
    const sample = trace.samples.find((s) => s.shadow.kind === 'finite')!;
    const enu = applyMatrix(eqjToEnuMatrix(sample.utcMs, site), bodyState('sun', 'topocentric', sample.utcMs, site).direction);
    expect(sample.sunEnu).toEqual(enu);
    if (sample.shadow.kind !== 'finite') throw new Error('finite sample expected');
    const alt = vectorToAngles('horizontal', enu).latDeg * Math.PI / 180;
    expect(sample.shadow.lengthM / (2 / Math.tan(alt))).toBeCloseTo(1, 12);
    expect(trace.solarNoonUtcMs).toHaveLength(1);
    const noon = trace.solarNoonUtcMs[0]!;
    const noonAngles = vectorToAngles('horizontal', applyMatrix(eqjToEnuMatrix(noon, site), bodyState('sun', 'topocentric', noon, site).direction));
    expect(noonAngles.lonDeg).toBeCloseTo(180, 3);
    service.request(latest, site, 1); service.cancel();
    while (tasks.length) tasks.shift()!();
    expect(results).toHaveLength(1);
  });

  it('polar night has no finite trace segments; transit is still separate', () => {
    const tasks: (() => void)[] = [], results: DailyShadowTrace[] = [];
    const service = new GnomonTraceService((r) => results.push(r), (task) => tasks.push(task));
    service.request(civilDay('2026-12-21', 'Europe/Oslo'), { latitudeDeg: 69.6492, longitudeDeg: 18.9553, heightM: 0 }, 1);
    while (tasks.length) tasks.shift()!();
    expect(daylightSegments(results[0]!.samples)).toHaveLength(0);
    expect(results[0]!.samples.every((s) => s.shadow.kind === 'night')).toBe(true);
    expect(results[0]!.solarNoonUtcMs).toHaveLength(1);
  });
});
