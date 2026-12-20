/** Narrow, session-only companion contract. No URLs, arbitrary endpoints or scripts. */
export interface StellariumSettings {
  host: '127.0.0.1' | '::1';
  port: number;
  password: string;
  /** Explicit operator confirmation; the 23.4 API reports plugin, not application version. */
  applicationVersion: '23.4';
}
export interface StellariumSnapshot {
  utcMs?: number;
  location?: { latitudeDeg: number; longitudeDeg: number; altitudeMslM: number };
  pointing?: { azimuthDeg: number; altitudeDeg: number };
  /** Scalar Stellarium aperture in degrees, NOT an equivalent rectangular Lab frustum. */
  fovDeg?: number;
  target?: 'Sun' | 'Moon';
}
export type StellariumRequest =
  | { action: 'connect'; settings: StellariumSettings }
  | { action: 'test'; settings: StellariumSettings }
  | { action: 'disconnect' }
  | { action: 'cancel' }
  | { action: 'sync'; snapshot: StellariumSnapshot };
export type StellariumCode = 'invalid' | 'disconnected' | 'unavailable' | 'timeout' | 'unauthorized' | 'version-mismatch' | 'protocol' | 'canceled';
export type StellariumResult =
  | { status: 'connected' | 'tested'; pluginVersion: string; applicationVersion: '23.4' }
  | { status: 'disconnected' | 'canceled' }
  | { status: 'sent'; applied: readonly string[] }
  | { status: 'error'; code: StellariumCode; applied: readonly string[] };

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, allowed: string[]) => Object.keys(v).every(k => allowed.includes(k));
const number = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export function validStellariumRequest(v: unknown): v is StellariumRequest {
  if (!object(v)) return false;
  if (v.action === 'disconnect' || v.action === 'cancel') return keys(v, ['action']);
  if (v.action === 'connect' || v.action === 'test') {
    const s = v.settings;
    return keys(v, ['action', 'settings']) && object(s) && keys(s, ['host', 'port', 'password', 'applicationVersion']) &&
      (s.host === '127.0.0.1' || s.host === '::1') && number(s.port, 1, 65535) && Number.isInteger(s.port) &&
      typeof s.password === 'string' && s.password.length <= 256 && s.applicationVersion === '23.4';
  }
  if (v.action !== 'sync' || !keys(v, ['action', 'snapshot']) || !object(v.snapshot)) return false;
  const s = v.snapshot;
  if (!keys(s, ['utcMs', 'location', 'pointing', 'fovDeg', 'target']) || !Object.values(s).some(value => value !== undefined)) return false;
  if (s.utcMs !== undefined && !number(s.utcMs, Date.UTC(1900, 0, 1), Date.UTC(2101, 0, 1) - 1)) return false;
  if (s.fovDeg !== undefined && !number(s.fovDeg, 1, 120)) return false;
  if (s.target !== undefined && s.target !== 'Sun' && s.target !== 'Moon') return false;
  if (s.target !== undefined && s.pointing !== undefined) return false;
  if (s.location !== undefined) {
    const l = s.location;
    if (!object(l) || !keys(l, ['latitudeDeg', 'longitudeDeg', 'altitudeMslM']) || !number(l.latitudeDeg, -90, 90) || !number(l.longitudeDeg, -180, 180) || !number(l.altitudeMslM, -1000, 11000)) return false;
  }
  if (s.pointing !== undefined) {
    const p = s.pointing;
    if (!object(p) || !keys(p, ['azimuthDeg', 'altitudeDeg']) || !number(p.azimuthDeg, 0, 360) || !number(p.altitudeDeg, -90, 90)) return false;
  }
  return true;
}

/** Lab N→E azimuth to Stellarium South, East, Up (geometric, radians internally). */
export function stellariumDirection(p: NonNullable<StellariumSnapshot['pointing']>): [number, number, number] {
  const a = p.azimuthDeg * Math.PI / 180, h = p.altitudeDeg * Math.PI / 180;
  return [-Math.cos(h) * Math.cos(a), Math.cos(h) * Math.sin(a), Math.sin(h)];
}
export function stellariumJulianDay(utcMs: number): number { return utcMs / 86400000 + 2440587.5; }
export function stellariumMslHeight(location: { heightDatum: 'msl' | 'ellipsoid'; elevationM: number; geoidUndulationM: number }): number {
  return location.heightDatum === 'msl' ? location.elevationM : location.elevationM - location.geoidUndulationM;
}
