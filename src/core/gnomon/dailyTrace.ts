import { fieldsAsUtcMs, formatDateTimeFields, parseDateTimeText, utcMsToFields, zonedFields, zonedToUtc } from '../time/zonedTime';
import type { Vec3 } from '../geometry/vector';
import { shadowOf, type Shadow } from './shadow';

export interface CivilDay {
  readonly date: string;
  readonly timeZone: string;
  readonly startUtcMs: number;
  readonly endUtcMs: number;
}

export function civilDate(utcMs: number, timeZone: string): string {
  return formatDateTimeFields(zonedFields(utcMs, timeZone)).slice(0, 10);
}

/** Half-open [start, end), not a fixed 24-hour window. Midnight folds use the first occurrence;
 * midnight gaps start at the first existing instant. Entirely skipped civil dates are rejected. */
export function civilDay(date: string, timeZone: string): CivilDay {
  const fields = parseDateTimeText(`${date} 00:00:00`);
  if (!fields || fields.year >= 9999) throw new RangeError('invalid civil date');
  const boundary = (f: typeof fields): number => {
    const r = zonedToUtc(f, timeZone);
    return r.kind === 'ok' ? r.utcMs : r.kind === 'ambiguous' ? r.earlier : r.suggestion;
  };
  const startUtcMs = boundary(fields);
  const endUtcMs = boundary(utcMsToFields(fieldsAsUtcMs(fields) + 86_400_000));
  if (civilDate(startUtcMs, timeZone) !== date || endUtcMs <= startUtcMs) throw new RangeError('civil date does not exist');
  return { date, timeZone, startUtcMs, endUtcMs };
}

export function dailyTimes(day: CivilDay, stepMs = 300_000): readonly number[] {
  if (!Number.isFinite(stepMs) || stepMs < 1000) throw new RangeError('sampling step must be at least one second');
  const count = Math.ceil((day.endUtcMs - day.startUtcMs) / stepMs);
  if (count > 100_000) throw new RangeError('too many trace samples');
  const times = Array.from({ length: count }, (_, i) => day.startUtcMs + i * stepMs);
  const last = day.endUtcMs - 1000;
  if (last > times[times.length - 1]!) times.push(last);
  return times;
}

/** P11 export contract: scientific values only; no screen pixels, rounded readouts or clipped tips. */
export interface ShadowSample {
  readonly utcMs: number;
  readonly sunEnu: Vec3;
  readonly shadow: Shadow;
}

export interface DailyShadowTrace {
  readonly schema: 'sal.gnomon-trace.v1';
  readonly day: CivilDay;
  readonly site: { readonly latitudeDeg: number; readonly longitudeDeg: number; readonly heightM: number };
  readonly heightM: number;
  readonly stepMs: number;
  readonly model: 'topocentric-sun-centre-geometric-parallel-rays';
  readonly solarNoonUtcMs: readonly number[];
  readonly samples: readonly ShadowSample[];
}

export function shadowSamples(times: readonly number[], directions: readonly Vec3[], heightM: number): readonly ShadowSample[] {
  if (times.length !== directions.length) throw new RangeError('trace grid and directions differ');
  return times.map((utcMs, i) => ({ utcMs, sunEnu: directions[i]!, shadow: shadowOf(heightM, directions[i]!) }));
}

/** Split at EVERY horizon/night/overflow gap; never bridge a sunset to the following sunrise. */
export function daylightSegments(samples: readonly ShadowSample[]): readonly (readonly ShadowSample[])[] {
  const segments: ShadowSample[][] = [];
  let active: ShadowSample[] | null = null;
  for (const sample of samples) {
    if (sample.shadow.kind !== 'finite') active = null;
    else {
      if (!active) { active = []; segments.push(active); }
      active.push(sample);
    }
  }
  return segments;
}
