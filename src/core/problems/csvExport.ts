import { vectorToAngles } from '../coordinates/frames';
import type { EclipseOccurrence, LocalEclipse } from '../eclipses/model';
import type { AnalemmaRequest, AnalemmaSample } from '../experiments/analemma';
import type { DailyShadowTrace } from '../gnomon/dailyTrace';
import { formatDateTimeFields, zonedFields } from '../time/zonedTime';

/**
 * Pure RFC-4180 UTF-8 CSV builders for IOAA data-analysis exports (Gnomon, Analemma, Eclipse contacts).
 * Follows SCIENCE_CONVENTIONS §14: decimal dot, CRLF, explicit units in column headers, formula-injection
 * apostrophe guard applied ONLY to text cells so negative/scientific numeric values stay numeric.
 */
export function csvDataCell(value: number | string | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '';
    return String(Object.is(value, -0) ? 0 : value);
  }
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function toCsv(header: readonly string[], rows: readonly (readonly (number | string | boolean | null | undefined)[])[]): string {
  const lines = [header.join(','), ...rows.map((row) => row.map(csvDataCell).join(','))];
  return `${lines.join('\r\n')}\r\n`;
}

export function buildGnomonCsv(trace: DailyShadowTrace): string {
  const header = [
    'utc_ms',
    'utc_iso',
    'local_time',
    'time_zone',
    'latitude_deg',
    'longitude_deg',
    'height_m',
    'rod_height_m',
    'sun_azimuth_deg',
    'sun_altitude_deg',
    'shadow_kind',
    'shadow_length_m',
    'shadow_bearing_deg',
    'tip_east_m',
    'tip_north_m',
  ];
  const rows = trace.samples.map((sample) => {
    const angles = vectorToAngles('horizontal', sample.sunEnu);
    const localTime = formatDateTimeFields(zonedFields(sample.utcMs, trace.day.timeZone));
    const s = sample.shadow;
    return [
      sample.utcMs,
      new Date(sample.utcMs).toISOString(),
      localTime,
      trace.day.timeZone,
      trace.site.latitudeDeg,
      trace.site.longitudeDeg,
      trace.site.heightM,
      trace.heightM,
      angles.lonDeg ?? null,
      angles.latDeg,
      s.kind,
      s.kind === 'finite' ? s.lengthM : null,
      s.kind === 'finite' ? s.bearingDeg : null,
      s.kind === 'finite' ? s.tipM[0] : null,
      s.kind === 'finite' ? s.tipM[1] : null,
    ];
  });
  return toCsv(header, rows);
}

export function buildAnalemmaCsv(samples: readonly AnalemmaSample[], request: AnalemmaRequest): string {
  const header = [
    'date',
    'utc_ms',
    'utc_iso',
    'utc_offset_s',
    'resolution',
    'time_zone',
    'local_hour',
    'local_minute',
    'latitude_deg',
    'longitude_deg',
    'height_m',
    'hour_angle_deg',
    'declination_deg',
    'azimuth_deg',
    'altitude_deg',
  ];
  const rows = samples.map((sample) => [
    sample.date,
    sample.utcMs,
    sample.utcMs === null ? '' : new Date(sample.utcMs).toISOString(),
    sample.offsetSeconds,
    sample.resolution,
    request.timeZone,
    request.hour,
    request.minute,
    request.site.latitudeDeg,
    request.site.longitudeDeg,
    request.site.heightM,
    sample.hourAngleDeg,
    sample.declinationDeg,
    sample.azimuthDeg,
    sample.altitudeDeg,
  ]);
  return toCsv(header, rows);
}

export function buildEclipseContactsCsv(local: LocalEclipse, globalEvent?: EclipseOccurrence | null): string {
  const header = [
    'eclipse_type',
    'global_kind',
    'local_kind',
    'visibility',
    'contact_id',
    'utc_ms',
    'utc_iso',
    'sun_altitude_deg',
    'moon_altitude_deg',
    'visibility_altitude_deg',
    'above_horizon',
    'latitude_deg',
    'longitude_deg',
    'height_m',
    'altitude_convention',
  ];
  const gKind = globalEvent?.kind ?? local.event.kind;
  const rows = local.contacts.map((c) => [
    local.event.type,
    gKind,
    local.kind ?? 'none',
    local.visibility,
    c.id,
    c.utcMs,
    new Date(c.utcMs).toISOString(),
    c.sunAltitudeDeg,
    c.moonAltitudeDeg,
    c.visibilityAltitudeDeg,
    c.aboveHorizon,
    local.site.latitudeDeg,
    local.site.longitudeDeg,
    local.site.heightM,
    c.altitudeConvention,
  ]);
  return toCsv(header, rows);
}
