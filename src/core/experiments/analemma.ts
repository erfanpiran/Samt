import { fieldsAsUtcMs, isValidTimeZone, zonedToUtc, zoneOffsetSeconds } from '../time/zonedTime';
import type { Site } from './schema';

export interface AnalemmaRequest { readonly year: number; readonly hour: number; readonly minute: number; readonly timeZone: string; readonly site: Site }
export interface ClockSample { readonly date: string; readonly utcMs: number | null; readonly offsetSeconds: number | null; readonly resolution: 'ok' | 'earlier-fold' | 'skipped-gap' }
export interface AnalemmaSample extends ClockSample { readonly azimuthDeg: number | null; readonly altitudeDeg: number | null; readonly hourAngleDeg: number | null; readonly declinationDeg: number | null }
/** One proleptic Gregorian civil date per year; never silently replace a nonexistent clock time.
 * A repeated clock time selects the earlier occurrence and records the choice. */
export function analemmaClockGrid(request: AnalemmaRequest): ClockSample[] {
  const { year, hour, minute, timeZone } = request;
  if (!Number.isInteger(year) || year < 1900 || year > 2100 || !Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59 || !isValidTimeZone(timeZone)) throw new RangeError('invalid analemma clock');
  const samples: ClockSample[] = [];
  for (let t = fieldsAsUtcMs({ year, month: 1, day: 1, hour: 12, minute: 0, second: 0 }); new Date(t).getUTCFullYear() === year; t += 86400000) {
    const d = new Date(t), date = d.toISOString().slice(0, 10);
    const result = zonedToUtc({ year, month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour, minute, second: 0 }, timeZone);
    const utcMs = result.kind === 'nonexistent' ? null : result.kind === 'ambiguous' ? result.earlier : result.utcMs;
    samples.push({ date, utcMs, offsetSeconds: utcMs === null ? null : zoneOffsetSeconds(utcMs, timeZone), resolution: result.kind === 'nonexistent' ? 'skipped-gap' : result.kind === 'ambiguous' ? 'earlier-fold' : 'ok' });
  }
  return samples;
}

/** Break both skipped dates and civil-offset jumps; never draw a false connector across a DST discontinuity. */
export function analemmaSegments(samples: readonly AnalemmaSample[]): AnalemmaSample[][] {
  const segments: AnalemmaSample[][] = []; let segment: AnalemmaSample[] = [];
  for (const sample of samples) {
    const previous = segment.at(-1);
    if (sample.utcMs === null || (previous && sample.offsetSeconds !== previous.offsetSeconds)) { if (segment.length) segments.push(segment); segment = []; }
    if (sample.utcMs !== null) segment.push(sample);
  }
  if (segment.length) segments.push(segment);
  return segments;
}
