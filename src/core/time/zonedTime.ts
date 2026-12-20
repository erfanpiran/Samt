/**
 * Civil time at the UI boundary (P04). The scientific state stores ONE instant: UTC milliseconds since 1970-01-01
 * (the provider treats it as UT1 ≈ UTC; see docs/SCIENCE_CONVENTIONS.md §7). Local wall-clock time is derived from an
 * IANA time zone with the platform's Intl/ICU time-zone database — never from a fixed offset — so historical rules
 * (e.g. Iran's daylight saving time until 2022: +04:30 in summer, +03:30 otherwise) are applied by the database.
 * Supported years: 1–9999 (proleptic Gregorian calendar).
 */

export interface DateTimeFields {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

export const DEFAULT_TIME_ZONE = 'Asia/Tehran';

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      era: 'short',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, formatter);
  }
  return formatter;
}

export function isValidTimeZone(zone: string): boolean {
  if (!zone || typeof zone !== 'string') return false;
  try {
    formatterFor(zone);
    return true;
  } catch {
    return false;
  }
}

/** UTC milliseconds of a proleptic-Gregorian wall time read as if it were UTC (Date.UTC maps years 0–99 to 19xx). */
export function fieldsAsUtcMs(fields: DateTimeFields): number {
  const date = new Date(0);
  date.setUTCFullYear(fields.year, fields.month - 1, fields.day);
  date.setUTCHours(fields.hour, fields.minute, fields.second, 0);
  return date.getTime();
}

export function utcMsToFields(utcMs: number): DateTimeFields {
  const d = new Date(utcMs);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() };
}

/** Wall-clock fields of `utcMs` in `zone` (whole seconds; milliseconds are truncated). */
export function zonedFields(utcMs: number, zone: string): DateTimeFields {
  const parts = formatterFor(zone).formatToParts(new Date(Math.floor(utcMs / 1000) * 1000));
  const get = (type: Intl.DateTimeFormatPartTypes): number => Number(parts.find((p) => p.type === type)?.value ?? NaN);
  const era = parts.find((p) => p.type === 'era')?.value ?? 'AD';
  const year = era === 'BC' || era === 'B' ? 1 - get('year') : get('year');
  return { year, month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** Offset of `zone` from UTC at `utcMs`, in seconds (east positive; historical local mean time can have seconds). */
export function zoneOffsetSeconds(utcMs: number, zone: string): number {
  const whole = Math.floor(utcMs / 1000) * 1000;
  return Math.round((fieldsAsUtcMs(zonedFields(whole, zone)) - whole) / 1000);
}

export type LocalToUtcResult =
  | { readonly kind: 'ok'; readonly utcMs: number }
  /** Wall time occurs twice (clocks set back). Both instants are returned; the UI uses `earlier` and says so. */
  | { readonly kind: 'ambiguous'; readonly earlier: number; readonly later: number }
  /** Wall time never occurs (clocks set forward). `suggestion` reads the time with the offset in force before the gap. */
  | { readonly kind: 'nonexistent'; readonly suggestion: number };

const DAY_MS = 86_400_000;

function sameFields(a: DateTimeFields, b: DateTimeFields): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.hour === b.hour && a.minute === b.minute && a.second === b.second;
}

export function zonedToUtc(fields: DateTimeFields, zone: string): LocalToUtcResult {
  const wall = fieldsAsUtcMs(fields);
  const offsets = new Set([zoneOffsetSeconds(wall - DAY_MS, zone), zoneOffsetSeconds(wall, zone), zoneOffsetSeconds(wall + DAY_MS, zone)]);
  const matches = [...offsets]
    .map((offset) => wall - offset * 1000)
    .filter((candidate) => sameFields(zonedFields(candidate, zone), fields))
    .sort((a, b) => a - b);
  const unique = [...new Set(matches)];
  if (unique.length === 1) return { kind: 'ok', utcMs: unique[0]! };
  if (unique.length >= 2) return { kind: 'ambiguous', earlier: unique[0]!, later: unique[unique.length - 1]! };
  return { kind: 'nonexistent', suggestion: wall - zoneOffsetSeconds(wall - DAY_MS, zone) * 1000 };
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function latinDigits(text: string): string {
  let out = '';
  for (const char of text) {
    const p = PERSIAN_DIGITS.indexOf(char);
    const a = ARABIC_DIGITS.indexOf(char);
    out += p >= 0 ? String(p) : a >= 0 ? String(a) : char;
  }
  return out;
}

function daysInMonth(year: number, month: number): number {
  return new Date(fieldsAsUtcMs({ year, month: month + 1, day: 0, hour: 12, minute: 0, second: 0 })).getUTCDate();
}

/** Parses "YYYY-MM-DD HH:MM" or "YYYY-MM-DD HH:MM:SS" ("T" also accepted; Persian/Arabic digits allowed). */
export function parseDateTimeText(text: string): DateTimeFields | null {
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(latinDigits(text.trim()));
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map((value) => (value === undefined ? 0 : Number(value))) as [number, number, number, number, number, number];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { year, month, day, hour, minute, second };
}

const pad = (value: number, width = 2): string => String(value).padStart(width, '0');

export function formatDateTimeFields(fields: DateTimeFields): string {
  return `${pad(fields.year, 4)}-${pad(fields.month)}-${pad(fields.day)} ${pad(fields.hour)}:${pad(fields.minute)}:${pad(fields.second)}`;
}

/** "+03:30", "−00:25:44"-style offset text (seconds only when non-zero). */
export function formatOffset(offsetSeconds: number): string {
  const sign = offsetSeconds < 0 ? '-' : '+';
  const abs = Math.abs(offsetSeconds);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  return `${sign}${pad(h)}:${pad(m)}${s ? `:${pad(s)}` : ''}`;
}
