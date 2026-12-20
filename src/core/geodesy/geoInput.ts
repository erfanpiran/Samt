import { normalizeLongitude } from './ellipsoid';

/**
 * Geographic latitude/longitude text input (P06). Accepted forms (Latin or Persian/Arabic digits, '.' or '٫'):
 *   decimal degrees with a sign             35.6892   -0.0005   −106.4111
 *   decimal degrees with a hemisphere        35.6892 N   N 35.6892   51.389E   106.4111 W
 *   degrees, minutes, seconds               35°41′21.1″ N   35 41 21.1 N   51°23'20"E   0 0 1.8 W
 * Hemisphere letters N/S (latitude) or E/W (longitude); Persian words شمالی/جنوبی/شرقی/غربی are accepted too.
 * A sign AND a hemisphere together are rejected (ambiguous). Minutes and seconds must be in [0, 60).
 * Latitude must lie in [−90, 90] (never wrapped); longitude is wrapped to (−180, 180].
 */

export type GeoAngleKind = 'latitude' | 'longitude';

const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC = '٠١٢٣٤٥٦٧٨٩';
const HEMISPHERES: Readonly<Record<string, { kind: GeoAngleKind; sign: 1 | -1 }>> = {
  N: { kind: 'latitude', sign: 1 },
  S: { kind: 'latitude', sign: -1 },
  E: { kind: 'longitude', sign: 1 },
  W: { kind: 'longitude', sign: -1 },
  شمالی: { kind: 'latitude', sign: 1 },
  جنوبی: { kind: 'latitude', sign: -1 },
  شرقی: { kind: 'longitude', sign: 1 },
  غربی: { kind: 'longitude', sign: -1 },
};

function latin(text: string): string {
  let out = '';
  for (const c of text) {
    const p = PERSIAN.indexOf(c);
    const a = ARABIC.indexOf(c);
    out += p >= 0 ? String(p) : a >= 0 ? String(a) : c === '٫' ? '.' : c === '−' || c === '–' ? '-' : c;
  }
  return out;
}

export function parseGeoAngle(text: string, kind: GeoAngleKind): number | null {
  let s = latin(text).trim();
  if (!s) return null;
  let hemisphere: 1 | -1 | null = null;
  for (const [word, info] of Object.entries(HEMISPHERES)) {
    const re = new RegExp(`(^${word}(?![A-Za-z])|(?<![A-Za-z])${word}$)`, word.length === 1 ? 'i' : '');
    if (re.test(s)) {
      if (info.kind !== kind || hemisphere !== null) return null;
      hemisphere = info.sign;
      s = s.replace(re, '').trim();
    }
  }
  let sign: 1 | -1 = 1;
  if (s.startsWith('+') || s.startsWith('-')) {
    if (hemisphere !== null) return null; // "−35 S" is ambiguous
    sign = s.startsWith('-') ? -1 : 1;
    s = s.slice(1).trim();
  }
  // degrees [minutes [seconds]] separated by symbols and/or spaces
  const parts = s
    .replace(/[°º]/g, ' ')
    .replace(/[′']/g, ' ')
    .replace(/[″"]/g, ' ')
    .trim()
    .split(/\s+/);
  if (parts.length === 0 || parts.length > 3 || parts.some((p) => !/^(\d+(\.\d*)?|\.\d+)$/.test(p))) return null;
  const [d, m = '0', sec = '0'] = parts as [string, string?, string?];
  if (parts.length > 1 && d.includes('.')) return null; // fractional degrees with minutes is ambiguous
  if (parts.length > 2 && m.includes('.')) return null;
  const minutes = Number(m);
  const seconds = Number(sec);
  if (minutes >= 60 || seconds >= 60) return null;
  const value = (hemisphere ?? sign) * (Number(d) + minutes / 60 + seconds / 3600);
  if (!Number.isFinite(value)) return null;
  if (kind === 'latitude') return value >= -90 && value <= 90 ? value : null;
  return normalizeLongitude(value);
}

/** D°M′S.s″ with a hemisphere letter, e.g. 35°41′21.1″ N. */
export function formatDms(valueDeg: number, kind: GeoAngleKind, secondsDigits = 1): string {
  const hemisphere = kind === 'latitude' ? (valueDeg < 0 ? 'S' : 'N') : valueDeg < 0 ? 'W' : 'E';
  const scale = 10 ** secondsDigits;
  let totalSeconds = Math.round(Math.abs(valueDeg) * 3600 * scale) / scale;
  const d = Math.floor(totalSeconds / 3600);
  totalSeconds -= d * 3600;
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds - m * 60;
  return `${d}°${String(m).padStart(2, '0')}′${s.toFixed(secondsDigits).padStart(secondsDigits ? 3 + secondsDigits : 2, '0')}″ ${hemisphere}`;
}
