import { OrbitInputError, parseUtc } from './orbit';

export interface MeanSource {
  kind: 'tle' | 'omm';
  source: string;
  epochUtcMs: number;
  catalogId: string;
  iDeg: number;
  raanDeg: number;
  e: number;
  omegaDeg: number;
  meanAnomalyDeg: number;
  meanMotionRevDay: number;
}
export function tleChecksum(line: string): boolean {
  return line.length === 69 && /^\d$/.test(line[68]!) && [...line.slice(0, 68)].reduce((n, c) => n + (/\d/.test(c) ? Number(c) : c === '-' ? 1 : 0), 0) % 10 === Number(line[68]);
}
function validateMean(o: MeanSource): void {
  if (![o.e, o.iDeg, o.raanDeg, o.omegaDeg, o.meanAnomalyDeg, o.meanMotionRevDay].every(Number.isFinite)) throw new OrbitInputError('finite');
  if (o.e < 0 || o.e >= 1) throw new OrbitInputError('eccentricity');
  if (o.iDeg < 0 || o.iDeg > 180 || [o.raanDeg, o.omegaDeg, o.meanAnomalyDeg].some(x => x < 0 || x >= 360)) throw new OrbitInputError('angles');
  if (o.meanMotionRevDay <= 0 || o.meanMotionRevDay > 20) throw new OrbitInputError('meanMotion');
  if (o.epochUtcMs < Date.UTC(1957, 0, 1) || o.epochUtcMs >= Date.UTC(2101, 0, 1)) throw new OrbitInputError('epoch');
}
export function tleLines(text: string): [string, string] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim().length).map(l => l.trimEnd());
  if (lines.length === 3 && !lines[0]!.startsWith('1 ')) lines.shift();
  if (lines.length !== 2) throw new OrbitInputError('tleFormat');
  return [lines[0]!, lines[1]!];
}
export function parseTle(text: string): MeanSource {
  if (text.length > 32768) throw new OrbitInputError('limit');
  const [a, b] = tleLines(text);
  // Fixed columns and all numeric fields, including implied decimal/exponents and ephemeris type.
  if (!/^1 [0-9A-HJ-NP-Z][0-9]{4}[UCS] [ A-Z0-9]{8} \d{5}\.\d{8} [ +-]\.\d{8} [ +-]\d{5}[+-]\d [ +-]\d{5}[+-]\d 0 [ \d]{4}\d$/.test(a) ||
      !/^2 [0-9A-HJ-NP-Z][0-9]{4} [ \d]{3}\.\d{4} [ \d]{3}\.\d{4} \d{7} [ \d]{3}\.\d{4} [ \d]{3}\.\d{4} [ \d]{2}\.\d{8}[ \d]{5}\d$/.test(b)) throw new OrbitInputError('tleFormat');
  if (!tleChecksum(a) || !tleChecksum(b)) throw new OrbitInputError('checksum');
  if (a.slice(2, 7) !== b.slice(2, 7)) throw new OrbitInputError('catalog');
  const yy = Number(a.slice(18, 20)), year = yy < 57 ? 2000 + yy : 1900 + yy;
  const day = Number(a.slice(20, 32)), days = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000;
  if (day < 1 || day >= days + 1) throw new OrbitInputError('epoch');
  const o: MeanSource = { kind: 'tle', source: [a, b].join('\n'), catalogId: a.slice(2, 7), epochUtcMs: Date.UTC(year, 0, 1) + (day - 1) * 86400000, iDeg: Number(b.slice(8, 16)), raanDeg: Number(b.slice(17, 25)), e: Number(`0.${b.slice(26, 33)}`), omegaDeg: Number(b.slice(34, 42)), meanAnomalyDeg: Number(b.slice(43, 51)), meanMotionRevDay: Number(b.slice(52, 63)) };
  validateMean(o);
  return o;
}

/** Restricted single-record OMM JSON GP profile. Missing CelesTrak metadata has documented defaults only. */
export function ommObject(text: string): Record<string, unknown> {
  if (text.length > 32768) throw new OrbitInputError('limit');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new OrbitInputError('omm'); }
  if (Array.isArray(value) && value.length === 1) value = value[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new OrbitInputError('omm');
  return value as Record<string, unknown>;
}
export function parseOmm(text: string): MeanSource {
  const v = ommObject(text);
  if (v.CCSDS_OMM_VERS !== undefined && (typeof v.CCSDS_OMM_VERS !== 'string' || !/^3\.\d+$/.test(v.CCSDS_OMM_VERS))) throw new OrbitInputError('unsupported');
  if (v.REF_FRAME_EPOCH !== undefined) throw new OrbitInputError('unsupported');
  for (const [key, expected] of [['CENTER_NAME', 'EARTH'], ['REF_FRAME', 'TEME'], ['TIME_SYSTEM', 'UTC'], ['MEAN_ELEMENT_THEORY', 'SGP4']] as const) {
    if (v[key] !== undefined && v[key] !== expected) throw new OrbitInputError('unsupported');
  }
  const num = (key: string): number => {
    const x = v[key];
    if ((typeof x !== 'number' && typeof x !== 'string') || String(x).trim() === '' || !Number.isFinite(Number(x))) throw new OrbitInputError('omm');
    return Number(x);
  };
  const id = num('NORAD_CAT_ID');
  if (!Number.isSafeInteger(id) || id < 1 || id > 999999999) throw new OrbitInputError('catalog');
  if (typeof v.EPOCH !== 'string') throw new OrbitInputError('epoch');
  const epochUtcMs = parseUtc(v.EPOCH.endsWith('Z') ? v.EPOCH : `${v.EPOCH}Z`);
  for (const k of ['BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT']) num(k);
  if (v.EPHEMERIS_TYPE !== undefined && Number(v.EPHEMERIS_TYPE) !== 0) throw new OrbitInputError('unsupported');
  const o: MeanSource = { kind: 'omm', source: JSON.stringify(v), epochUtcMs, catalogId: String(id), iDeg: num('INCLINATION'), raanDeg: num('RA_OF_ASC_NODE'), e: num('ECCENTRICITY'), omegaDeg: num('ARG_OF_PERICENTER'), meanAnomalyDeg: num('MEAN_ANOMALY'), meanMotionRevDay: num('MEAN_MOTION') };
  validateMean(o);
  return o;
}
/** Heuristic warning at ±14 d relative to selected observation time; no universal accuracy guarantee. */
export function sourceAge(epochUtcMs: number, utcMs: number) {
  const days = (utcMs - epochUtcMs) / 86400000;
  return { days, stale: Math.abs(days) > 14, future: days < 0 };
}
