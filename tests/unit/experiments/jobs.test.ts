import { describe, expect, it } from 'vitest';
import references from '../../fixtures/p09-event-references.json';
import { executeExperiment, type ExperimentRequest, type JobMessage } from '../../../src/state/experimentJobs';
import { ExperimentService, type JobWorker } from '../../../src/state/experimentService';
import { analemmaClockGrid, analemmaSegments } from '../../../src/core/experiments/analemma';
import { zonedFields } from '../../../src/core/time/zonedTime';
import { nextEvent, seasonInstant } from '../../../src/adapters/astronomyEngine';
import type { EventId } from '../../../src/core/experiments/events';
const site = { latitudeDeg: 0, longitudeDeg: 0, heightM: 0 };

describe('independent USNO UTC event fixtures (one-minute source rounding)', () => {
  it.each(references.samples)('$event agrees within the predeclared 120 s tolerance', sample => {
    const expected = Date.parse(sample.utc), result = nextEvent({ event: sample.event as EventId, startUtcMs: expected - 86400000, endUtcMs: expected + 86400000, site });
    expect(result).not.toBeNull(); expect(Math.abs(result!.utcMs - expected) / 1000).toBeLessThanOrEqual(references.provenance.toleranceSeconds);
  });
  it('season preset dates change with the requested year, not fixed annual timestamps', () => {
    expect(new Date(seasonInstant(2024, 'march-equinox')).toISOString().slice(0, 10)).toBe('2024-03-20');
    expect(new Date(seasonInstant(2026, 'june-solstice')).toISOString().slice(0, 10)).toBe('2026-06-21');
    expect(new Date(seasonInstant(2024, 'march-equinox')).getUTCHours()).not.toBe(new Date(seasonInstant(2026, 'march-equinox')).getUTCHours());
  });
});
describe('bounded event search', () => {
  it('finds all phases in a half-open interval without duplicates, with monotonic progress', () => {
    const progress: number[] = [], start = Date.UTC(2026, 0, 1), end = Date.UTC(2026, 2, 1);
    const value = executeExperiment({ kind: 'events', request: { event: 'full-moon', startUtcMs: start, endUtcMs: end, site } }, p => progress.push(p));
    expect(value.kind).toBe('events'); if (value.kind !== 'events' || value.result.kind !== 'found') throw new Error('result');
    expect(value.result.events).toHaveLength(2); expect(value.result.events.every(e => e.utcMs >= start && e.utcMs < end)).toBe(true);
    expect(progress).toEqual([...progress].sort((a, b) => a - b)); expect(progress.at(-1)).toBe(1);
    const first = value.result.events[0]!;
    expect(nextEvent({ event: 'full-moon', startUtcMs: first.utcMs - 86400000, endUtcMs: first.utcMs, site })).toBeNull();
  });
  it.each(['sunrise', 'sunset', 'moonrise', 'moonset'] as const)('%s uses the explicit limb/refraction product and retains observer metadata', event => {
    const result = nextEvent({ event, startUtcMs: Date.UTC(2026, 0, 1), endUtcMs: Date.UTC(2026, 0, 3), site });
    expect(result?.definition).toBe('upper-limb-standard-refraction'); expect(result?.site).toEqual(site);
  });
  it('returns typed no-event for high-latitude polar day/night in both hemispheres', () => {
    for (const [latitudeDeg, month] of [[80, 5], [80, 11], [-80, 5], [-80, 11]]) {
      const result = executeExperiment({ kind: 'events', request: { event: 'sunrise', startUtcMs: Date.UTC(2026, month!, 20), endUtcMs: Date.UTC(2026, month!, 22), site: { ...site, latitudeDeg: latitudeDeg! } } }, () => {});
      expect(result).toEqual({ kind: 'events', result: { kind: 'no-event', events: [] } });
    }
  });
  it('rejects reversed/too long/out-of-range intervals and cancellation is distinct from no-event', () => {
    const start = Date.UTC(2026, 0, 1);
    for (const [lo, hi] of [[start, start], [start, start - 1], [start, start + 367 * 86400000], [Date.UTC(1899, 0, 1), start]]) expect(executeExperiment({ kind: 'events', request: { event: 'sunrise', startUtcMs: lo!, endUtcMs: hi!, site } }, () => {})).toEqual({ kind: 'events', result: { kind: 'out-of-range' } });
    expect(executeExperiment({ kind: 'events', request: { event: 'sunrise', startUtcMs: start, endUtcMs: start + 86400000, site } }, () => {}, () => true)).toEqual({ kind: 'events', result: { kind: 'cancelled' } });
  });
});
describe('civil-clock analemma, no fixed UTC offset', () => {
  const request = { year: 2022, hour: 12, minute: 0, timeZone: 'Asia/Tehran', site };
  it('historical Tehran DST differs from 2023; leap years have 366 civil dates, all preserve the chosen clock', () => {
    const a = analemmaClockGrid(request), b = analemmaClockGrid({ ...request, year: 2023 });
    expect(new Set(a.map(s => s.offsetSeconds))).toEqual(new Set([12600, 16200])); expect(new Set(b.map(s => s.offsetSeconds))).toEqual(new Set([12600]));
    for (const s of a) { const f = zonedFields(s.utcMs!, request.timeZone); expect([f.year, f.hour, f.minute]).toEqual([2022, 12, 0]); }
    expect(analemmaClockGrid({ ...request, year: 2024 })).toHaveLength(366);
  });
  it('records gaps/folds and whole skipped dates instead of inventing a UTC instant', () => {
    const gap = analemmaClockGrid({ ...request, year: 2026, hour: 2, minute: 30, timeZone: 'America/New_York' });
    expect(gap.find(s => s.date === '2026-03-08')?.resolution).toBe('skipped-gap'); expect(gap.find(s => s.date === '2026-03-08')?.utcMs).toBeNull();
    const fold = analemmaClockGrid({ ...request, year: 2026, hour: 1, minute: 30, timeZone: 'America/New_York' });
    expect(fold.find(s => s.date === '2026-11-01')?.resolution).toBe('earlier-fold'); expect(fold.find(s => s.date === '2026-11-01')?.utcMs).toBe(Date.UTC(2026, 10, 1, 5, 30));
    expect(analemmaClockGrid({ ...request, year: 2011, timeZone: 'Pacific/Apia' }).find(s => s.date === '2011-12-30')?.resolution).toBe('skipped-gap');
  });
  it('computes a physical annual excursion and splits all DST jumps; JSON exports contain UTC/degrees and provenance', () => {
    const value = executeExperiment({ kind: 'analemma', request }, () => {});
    if (value.kind !== 'analemma') throw new Error('analemma');
    const dec = value.samples.map(s => s.declinationDeg!); expect(Math.max(...dec)).toBeGreaterThan(23); expect(Math.min(...dec)).toBeLessThan(-23);
    const segments = analemmaSegments(value.samples); expect(segments).toHaveLength(3);
    for (const segment of segments) expect(new Set(segment.map(s => s.offsetSeconds)).size).toBe(1);
    const first = value.samples[0]!; expect(first.hourAngleDeg).not.toBeCloseTo(0, 2); // civil noon != solar noon
    expect(JSON.parse(JSON.stringify(value))).toEqual(value);
  });
  it('rejects invalid clock/year/zone', () => {
    for (const r of [{ ...request, year: 1800 }, { ...request, hour: 24 }, { ...request, minute: 60 }, { ...request, timeZone: 'bad/zone' }]) expect(() => analemmaClockGrid(r)).toThrow();
  });
});
describe('worker hard cancellation and queued replies', () => {
  it('terminates superseded/cancelled workers; ignores stale replies, reports progress/error/result', () => {
    const workers: (JobWorker & { stopped: boolean })[] = [], published: JobMessage[] = [];
    const service = new ExperimentService(() => { const w = { stopped: false, onmessage: null, onerror: null, terminate() { this.stopped = true; }, postMessage() {} } as JobWorker & { stopped: boolean }; workers.push(w); return w; }, r => published.push(r));
    const job: ExperimentRequest = { kind: 'events', request: { event: 'sunrise', startUtcMs: Date.UTC(2026, 0, 1), endUtcMs: Date.UTC(2026, 0, 2), site } };
    const reply = (index: number, message: JobMessage) => workers[index]!.onmessage!({ data: message } as MessageEvent<JobMessage>);
    service.request(job); service.request(job); expect(workers[0]?.stopped).toBe(true);
    reply(0, { kind: 'progress', fraction: .5 }); expect(published).toEqual([]);
    reply(1, { kind: 'progress', fraction: .5 }); expect(published).toHaveLength(1);
    service.cancel(); reply(1, { kind: 'error', message: 'stale' }); expect(published).toHaveLength(1); expect(workers[1]?.stopped).toBe(true);
    service.request(job); reply(2, { kind: 'result', value: { kind: 'events', result: { kind: 'no-event', events: [] } } }); expect(workers[2]?.stopped).toBe(true); expect(published.at(-1)?.kind).toBe('result');
    reply(2, { kind: 'progress', fraction: .2 }); expect(published.at(-1)?.kind).toBe('result');
  });
});
