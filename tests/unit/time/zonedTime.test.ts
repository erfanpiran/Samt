import { describe, expect, it } from 'vitest';
import {
  formatDateTimeFields,
  formatOffset,
  isValidTimeZone,
  parseDateTimeText,
  utcMsToFields,
  zoneOffsetSeconds,
  zonedFields,
  zonedToUtc,
} from '../../../src/core/time/zonedTime';

const TEHRAN = 'Asia/Tehran';

describe('IANA time zones (Intl/ICU database)', () => {
  it('validates zone names', () => {
    expect(isValidTimeZone('Asia/Tehran')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });

  it('Tehran is UTC+03:30 in 2025 (no DST since 2022)', () => {
    expect(zoneOffsetSeconds(Date.UTC(2025, 0, 15, 12), TEHRAN)).toBe(3.5 * 3600);
    expect(zoneOffsetSeconds(Date.UTC(2025, 6, 15, 12), TEHRAN)).toBe(3.5 * 3600);
  });

  it('Tehran was UTC+04:30 in summer 2021 (historical DST from the database)', () => {
    expect(zoneOffsetSeconds(Date.UTC(2021, 6, 1, 12), TEHRAN)).toBe(4.5 * 3600);
    expect(zoneOffsetSeconds(Date.UTC(2021, 0, 1, 12), TEHRAN)).toBe(3.5 * 3600);
  });

  it('converts UTC → Tehran wall time and back', () => {
    const utc = Date.UTC(2025, 2, 20, 9, 1, 30);
    const local = zonedFields(utc, TEHRAN);
    expect(formatDateTimeFields(local)).toBe('2025-03-20 12:31:30');
    expect(zonedToUtc(local, TEHRAN)).toEqual({ kind: 'ok', utcMs: utc });
  });

  it('reports a nonexistent local time (2021-03-22 00:30 Tehran, clocks jumped 00:00 → 01:00)', () => {
    const result = zonedToUtc({ year: 2021, month: 3, day: 22, hour: 0, minute: 30, second: 0 }, TEHRAN);
    expect(result.kind).toBe('nonexistent');
    if (result.kind === 'nonexistent') expect(formatDateTimeFields(utcMsToFields(result.suggestion))).toBe('2021-03-21 21:00:00');
  });

  it('reports an ambiguous local time (2021-09-21 23:30 Tehran occurred twice) with both instants', () => {
    const result = zonedToUtc({ year: 2021, month: 9, day: 21, hour: 23, minute: 30, second: 0 }, TEHRAN);
    expect(result.kind).toBe('ambiguous');
    if (result.kind === 'ambiguous') {
      expect(result.later - result.earlier).toBe(3600 * 1000);
      expect(formatDateTimeFields(utcMsToFields(result.earlier))).toBe('2021-09-21 19:00:00');
    }
  });

  it('UTC zone is the identity; years before 100 are not shifted to 19xx', () => {
    const fields = { year: 50, month: 6, day: 1, hour: 3, minute: 4, second: 5 };
    const result = zonedToUtc(fields, 'UTC');
    expect(result.kind).toBe('ok');
    if (result.kind === 'ok') expect(utcMsToFields(result.utcMs)).toEqual(fields);
  });
});

describe('date-time text', () => {
  it('parses strict YYYY-MM-DD HH:MM[:SS] with Latin or Persian digits', () => {
    expect(parseDateTimeText('2025-03-20 12:30')).toEqual({ year: 2025, month: 3, day: 20, hour: 12, minute: 30, second: 0 });
    expect(parseDateTimeText('2025-03-20T12:30:45')).toEqual({ year: 2025, month: 3, day: 20, hour: 12, minute: 30, second: 45 });
    expect(parseDateTimeText('۲۰۲۵-۰۳-۲۰ ۱۲:۳۰')).toEqual({ year: 2025, month: 3, day: 20, hour: 12, minute: 30, second: 0 });
  });

  it('rejects impossible dates and malformed text', () => {
    expect(parseDateTimeText('2025-02-29 00:00')).toBeNull();
    expect(parseDateTimeText('2024-02-29 00:00')).not.toBeNull();
    expect(parseDateTimeText('2025-13-01 00:00')).toBeNull();
    expect(parseDateTimeText('2025-01-01 24:00')).toBeNull();
    expect(parseDateTimeText('2025-01-01')).toBeNull();
    expect(parseDateTimeText('soon')).toBeNull();
  });

  it('formats offsets', () => {
    expect(formatOffset(12600)).toBe('+03:30');
    expect(formatOffset(16200)).toBe('+04:30');
    expect(formatOffset(0)).toBe('+00:00');
    expect(formatOffset(-1544)).toBe('-00:25:44');
  });
});
