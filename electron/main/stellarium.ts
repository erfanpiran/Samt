import { request as httpRequest } from 'node:http';
import { validStellariumRequest, stellariumDirection, stellariumJulianDay, type StellariumCode, type StellariumResult, type StellariumSettings } from '../../src/shared/stellarium';

class CompanionError extends Error {
  constructor(readonly code: StellariumCode) { super(code); }
}
/** Fixed literal loopback addresses, no DNS/proxy/redirects. Raw errors/responses never reach logs or UI. */
function exchange(settings: StellariumSettings, path: string, signal: AbortSignal, fields?: Record<string, string>, timeoutMs = 2000): Promise<{ body: string; server: string }> {
  return new Promise((resolve, reject) => {
    const body = fields ? new URLSearchParams(fields).toString() : undefined;
    const req = httpRequest({ hostname: settings.host, port: settings.port, path, method: fields ? 'POST' : 'GET', signal,
      agent: false, headers: { ...(settings.password ? { Authorization: `Basic ${Buffer.from(`:${settings.password}`, 'utf8').toString('base64')}` } : {}),
        ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } : {}) } }, res => {
      if (res.statusCode !== 200) {
        res.resume(); req.destroy(new CompanionError(res.statusCode === 401 || res.statusCode === 403 ? 'unauthorized' : res.statusCode === 404 ? 'version-mismatch' : 'protocol')); return;
      }
      let size = 0; const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => { size += chunk.length; if (size > 65536) req.destroy(new CompanionError('protocol')); else chunks.push(chunk); });
      res.on('error', () => req.destroy(new CompanionError('protocol')));
      res.on('end', () => { clearTimeout(timer); resolve({ body: Buffer.concat(chunks).toString('utf8'), server: String(res.headers.server ?? '') }); });
    });
    const timer = setTimeout(() => req.destroy(new CompanionError('timeout')), timeoutMs);
    req.on('error', error => { clearTimeout(timer); reject(error instanceof CompanionError ? error : new CompanionError(signal.aborted ? 'canceled' : 'unavailable')); });
    req.end(body);
  });
}
function json(body: string): Record<string, unknown> {
  try { const v: unknown = JSON.parse(body); if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>; } catch { /* coarse result */ }
  throw new CompanionError('protocol');
}

export function createStellariumClient(timeoutMs = 2000) {
  let settings: StellariumSettings | undefined;
  let active: AbortController | undefined;
  let generation = 0;
  let pendingSince: number | undefined;
  const cancel = () => { generation++; active?.abort(); active = undefined; };
  return {
    dispose: () => { cancel(); settings = undefined; pendingSince = undefined; },
    async request(input: unknown): Promise<StellariumResult> {
      if (!validStellariumRequest(input)) return { status: 'error', code: 'invalid', applied: [] };
      cancel();
      if (input.action === 'disconnect') { settings = undefined; pendingSince = undefined; return { status: 'disconnected' }; }
      if (input.action === 'cancel') { pendingSince = undefined; return { status: 'canceled' }; }
      const id = generation; const controller = new AbortController(); active = controller;
      const applied: string[] = [];
      const get = (s: StellariumSettings, path: string) => exchange(s, path, controller.signal, undefined, timeoutMs);
      try {
        if (input.action === 'connect' || input.action === 'test') {
          // A failed reconnect must not retain an older destination or password.
          settings = undefined;
          pendingSince = undefined;
          const candidate = { ...input.settings };
          const pluginsReply = await get(candidate, '/api/main/plugins');
          const plugins = json(pluginsReply.body);
          const remote = plugins.RemoteControl as { loaded?: unknown; info?: { version?: unknown } } | undefined;
          const version = remote?.info?.version;
          if (remote?.loaded !== true || version !== '23.4.0' || pluginsReply.server !== `Stellarium RemoteControl ${version}`) throw new CompanionError('version-mismatch');
          const status = json((await get(candidate, '/api/main/status')).body);
          const time = status.time as { jday?: unknown } | undefined;
          const location = status.location as { planet?: unknown } | undefined;
          const view = status.view as { fov?: unknown } | undefined;
          if (typeof time?.jday !== 'number' || !Number.isFinite(time.jday) || typeof view?.fov !== 'number' || !Number.isFinite(view.fov) || location?.planet !== 'Earth') throw new CompanionError('version-mismatch');
          if (id !== generation) throw new CompanionError('canceled');
          if (input.action === 'connect') settings = candidate;
          return { status: input.action === 'connect' ? 'connected' : 'tested', pluginVersion: version, applicationVersion: '23.4' };
        }
        if (!settings) throw new CompanionError('disconnected');
        // Repeated supersession must not conceal a companion that never completes a batch.
        // Network health clock only; scientific UTC never reads this wall clock.
        pendingSince ??= Date.now();
        if (Date.now() - pendingSince > 6000) throw new CompanionError('timeout');
        const s = { ...settings }, snapshot = input.snapshot;
        const post = async (operation: string, path: string, fields: Record<string, string>) => {
          if (id !== generation) throw new CompanionError('canceled');
          const reply = await exchange(s, path, controller.signal, fields, timeoutMs);
          // 23.4 focus(target) returns literal true/false; other selected setters return ok.
          if (reply.body.trim() !== (path === '/api/main/focus' ? 'true' : 'ok')) throw new CompanionError('protocol');
          applied.push(operation);
          if (id !== generation) throw new CompanionError('canceled');
        };
        if (snapshot.location) {
          const l = snapshot.location;
          await post('location', '/api/location/setlocationfields', { latitude: String(l.latitudeDeg), longitude: String(l.longitudeDeg), altitude: String(Math.round(l.altitudeMslM)), planet: 'Earth', name: 'SAMT' });
        }
        if (snapshot.utcMs !== undefined) await post('time', '/api/main/time', { time: String(stellariumJulianDay(snapshot.utcMs)), timerate: '0' });
        // Empty focus explicitly releases old object tracking before geometric pointing.
        if (snapshot.pointing) {
          await post('unselect', '/api/main/focus', { target: '', mode: 'center' });
          await post('pointing', '/api/main/view', { altAz: JSON.stringify(stellariumDirection(snapshot.pointing)) });
        }
        if (snapshot.target) await post('target', '/api/main/focus', { target: snapshot.target, mode: 'center' });
        if (snapshot.fovDeg !== undefined) await post('fov', '/api/main/fov', { fov: String(snapshot.fovDeg) });
        pendingSince = undefined;
        return { status: 'sent', applied };
      } catch (error) {
        const code = error instanceof CompanionError ? error.code : 'protocol';
        if (id === generation && code !== 'canceled') pendingSince = undefined;
        return { status: 'error', code, applied };
      } finally { if (id === generation) active = undefined; }
    },
  };
}
