import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createStellariumClient } from '../../electron/main/stellarium';
import { stellariumDirection, stellariumJulianDay, stellariumMslHeight, validStellariumRequest, type StellariumSettings } from '../../src/shared/stellarium';

const servers: Server[] = [];
afterEach(async () => { vi.restoreAllMocks(); await Promise.all(servers.splice(0).map(s => new Promise<void>(r => { s.closeAllConnections(); s.close(() => r()); }))); });
async function mock(options: { status?: number; malformed?: boolean; version?: string; delay?: number; failTime?: boolean; failFocus?: boolean; password?: string; oversize?: boolean } = {}) {
  const calls: { path: string; fields: URLSearchParams; authorization: string | undefined }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', data => { body += String(data); });
    req.on('end', () => {
      calls.push({ path: req.url ?? '', fields: new URLSearchParams(body), authorization: req.headers.authorization });
      const answer = () => {
        const version = options.version ?? '23.4.0';
        res.setHeader('Server', `Stellarium RemoteControl ${version}`);
        res.statusCode = options.status ?? (options.password && req.headers.authorization !== `Basic ${Buffer.from(`:${options.password}`).toString('base64')}` ? 401 : 200);
        if (options.failTime && req.url === '/api/main/time') { res.end('error: failed'); return; }
        if (options.failFocus && req.url === '/api/main/focus') { res.end('false'); return; }
        if (options.oversize) { res.end('x'.repeat(65537)); return; }
        if (options.malformed) { res.end('unexpected'); return; }
        res.end(req.url === '/api/main/plugins' ? JSON.stringify({ RemoteControl: { loaded: true, info: { version } } }) : req.url === '/api/main/status' ? JSON.stringify({ time: { jday: 2451545 }, location: { planet: 'Earth' }, view: { fov: 60 } }) : req.url === '/api/main/focus' ? 'true' : 'ok');
      };
      if (options.delay) setTimeout(answer, options.delay); else answer();
    });
  });
  servers.push(server);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('mock not bound');
  const settings: StellariumSettings = { host: '127.0.0.1', port: address.port, password: options.password ?? '', applicationVersion: '23.4' };
  return { settings, calls };
}

describe('Stellarium contract mocks (not live ephemeris validation)', () => {
  it('maps independent cardinal/zenith analytic fixtures and Unix/J2000 instants', () => {
    for (const [azimuthDeg, altitudeDeg, expected] of [[0, 0, [-1, 0, 0]], [90, 0, [0, 1, 0]], [180, 0, [1, 0, 0]], [270, 0, [0, -1, 0]], [0, 90, [0, 0, 1]]] as const) {
      stellariumDirection({ azimuthDeg, altitudeDeg }).forEach((v, i) => expect(v).toBeCloseTo(expected[i]!, 12));
    }
    expect(stellariumJulianDay(0)).toBe(2440587.5);
    expect(stellariumJulianDay(Date.UTC(2000, 0, 1, 12))).toBe(2451545);
    expect(stellariumMslHeight({ heightDatum: 'msl', elevationM: 500, geoidUndulationM: 30 })).toBe(500);
    expect(stellariumMslHeight({ heightDatum: 'ellipsoid', elevationM: 500, geoidUndulationM: 30 })).toBe(470);
    expect(stellariumMslHeight({ heightDatum: 'ellipsoid', elevationM: -500, geoidUndulationM: -120 })).toBe(-380);
  });
  it.each(['localhost', 'example.com', '127.0.0.2', '127.0.0.1.evil', 'http://127.0.0.1', '::ffff:127.0.0.1'])('rejects unrestricted host %s', host => {
    expect(validStellariumRequest({ action: 'connect', settings: { host, port: 8090, password: '', applicationVersion: '23.4' } })).toBe(false);
  });
  it.each([{}, { utcMs: undefined }, { utcMs: NaN }, { utcMs: Date.UTC(2200, 0, 1) }, { fovDeg: 180 }, { pointing: { azimuthDeg: 0, altitudeDeg: 100 } }, { target: 'Earth' }, { target: 'Moon', pointing: { azimuthDeg: 0, altitudeDeg: 0 } }, { url: 'http://evil' }, { location: { latitudeDeg: 0, longitudeDeg: 0, altitudeMslM: Infinity } }])('rejects malformed scientific payload %j', snapshot => {
    expect(validStellariumRequest({ action: 'sync', snapshot })).toBe(false);
  });
  it('connect/test are read-only; test never enables sync; password remains outside results', async () => {
    const { settings, calls } = await mock({ password: 'private-secret' }); const client = createStellariumClient();
    expect((await client.request({ action: 'test', settings })).status).toBe('tested');
    expect(await client.request({ action: 'sync', snapshot: { utcMs: 0 } })).toMatchObject({ status: 'error', code: 'disconnected' });
    const result = await client.request({ action: 'connect', settings }); expect(result.status).toBe('connected');
    expect(JSON.stringify(result)).not.toContain(settings.password);
    expect(calls.every(c => c.fields.size === 0)).toBe(true); client.dispose();
  });
  it('reports unavailable for a stopped listener and failed reconnect drops the previous session', async () => {
    const { settings } = await mock(); const client = createStellariumClient();
    expect((await client.request({ action: 'connect', settings })).status).toBe('connected');
    const server = servers.pop()!; server.closeAllConnections(); await new Promise<void>(r => server.close(() => r()));
    expect(await client.request({ action: 'connect', settings })).toEqual({ status: 'error', code: 'unavailable', applied: [] });
    expect(await client.request({ action: 'sync', snapshot: { target: 'Moon' } })).toEqual({ status: 'error', code: 'disconnected', applied: [] });
    client.dispose();
  });
  it('posts only selected state, pauses time, rounds MSL height and releases selection before SEU', async () => {
    const { settings, calls } = await mock(); const client = createStellariumClient();
    await client.request({ action: 'connect', settings });
    expect(await client.request({ action: 'sync', snapshot: { utcMs: Date.UTC(2000, 0, 1, 12), location: { latitudeDeg: 35.6892, longitudeDeg: 51.389, altitudeMslM: 1190.6 }, pointing: { azimuthDeg: 90, altitudeDeg: 0 }, fovDeg: 60 } })).toEqual({ status: 'sent', applied: ['location', 'time', 'unselect', 'pointing', 'fov'] });
    expect(calls.slice(2).map(c => c.path)).toEqual(['/api/location/setlocationfields', '/api/main/time', '/api/main/focus', '/api/main/view', '/api/main/fov']);
    expect(calls[2]!.fields.get('altitude')).toBe('1191'); expect(calls[2]!.fields.get('planet')).toBe('Earth');
    expect(calls[3]!.fields.get('time')).toBe('2451545'); expect(calls[3]!.fields.get('timerate')).toBe('0');
    expect(JSON.parse(calls[5]!.fields.get('altAz')!)[1]).toBe(1); client.dispose();
  });
  it.each([[{ status: 401 }, 'unauthorized'], [{ status: 404 }, 'version-mismatch'], [{ status: 302 }, 'protocol'], [{ version: '99.0' }, 'version-mismatch'], [{ malformed: true }, 'protocol'], [{ oversize: true }, 'protocol'], [{ delay: 100 }, 'timeout']] as const)('fails bounded/coarsely without secret leakage %j', async (options, code) => {
    const { settings } = await mock(options); const client = createStellariumClient(40);
    expect(await client.request({ action: 'connect', settings })).toMatchObject({ status: 'error', code }); client.dispose();
  });
  it('retains acknowledged partial writes and stops on unexpected 200 error body', async () => {
    const { settings, calls } = await mock({ failTime: true }); const client = createStellariumClient(); await client.request({ action: 'connect', settings });
    expect(await client.request({ action: 'sync', snapshot: { location: { latitudeDeg: 0, longitudeDeg: 0, altitudeMslM: 0 }, utcMs: 0, target: 'Sun' } })).toEqual({ status: 'error', code: 'protocol', applied: ['location'] });
    expect(calls.some(c => c.path === '/api/main/focus')).toBe(false); client.dispose();
  });
  it('disconnect cancels a delayed handshake and cannot later resurrect credentials', async () => {
    const { settings } = await mock({ delay: 100 }); const client = createStellariumClient();
    const pending = client.request({ action: 'connect', settings }); await client.request({ action: 'disconnect' });
    expect(await pending).toMatchObject({ status: 'error', code: 'canceled' });
    expect(await client.request({ action: 'sync', snapshot: { target: 'Moon' } })).toMatchObject({ status: 'error', code: 'disconnected' }); client.dispose();
  });
  it('does not fabricate success for a failed object selection with HTTP 200 false', async () => {
    const { settings } = await mock({ failFocus: true }); const client = createStellariumClient(); await client.request({ action: 'connect', settings });
    expect(await client.request({ action: 'sync', snapshot: { target: 'Sun', fovDeg: 60 } })).toEqual({ status: 'error', code: 'protocol', applied: [] }); client.dispose();
  });
  it('supersedes older writes before sending their later operations', async () => {
    const { settings, calls } = await mock(); const client = createStellariumClient(); await client.request({ action: 'connect', settings });
    const older = client.request({ action: 'sync', snapshot: { utcMs: 0, target: 'Sun' } });
    const newer = client.request({ action: 'sync', snapshot: { target: 'Moon' } });
    expect(await older).toMatchObject({ status: 'error', code: 'canceled' }); expect((await newer).status).toBe('sent');
    expect(calls.some(c => c.fields.get('target') === 'Sun')).toBe(false); client.dispose();
  });
  it('a continuously superseded unresponsive companion still reaches a bounded health timeout', async () => {
    const { settings } = await mock({ delay: 50 }); const client = createStellariumClient(); await client.request({ action: 'connect', settings });
    let networkNow = 1000; vi.spyOn(Date, 'now').mockImplementation(() => networkNow);
    const older = client.request({ action: 'sync', snapshot: { utcMs: 0 } });
    networkNow = 8000;
    expect(await client.request({ action: 'sync', snapshot: { utcMs: 1000 } })).toMatchObject({ status: 'error', code: 'timeout' });
    expect(await older).toMatchObject({ status: 'error', code: 'canceled' }); client.dispose();
  });
});
