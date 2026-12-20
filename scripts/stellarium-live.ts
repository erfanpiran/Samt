/** On-device acceptance, explicitly uses a new owned Stellarium profile, never the owner's service. */
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { createStellariumClient } from '../electron/main/stellarium';
import { stellariumDirection, stellariumJulianDay, type StellariumSettings } from '../src/shared/stellarium';

if (process.platform !== 'win32' || process.env['SAL_STELLARIUM_FIREWALL_CONFIRMED'] !== '1') {
  throw new Error('Windows only. First verify effective inbound firewall blocking, no Stellarium/generic allow rule; then explicitly set SAL_STELLARIUM_FIREWALL_CONFIRMED=1. Stellarium 23.4 has a wildcard listener.');
}
const executable = process.env['SAL_STELLARIUM_EXE'] ?? 'C:\\Program Files\\Stellarium\\stellarium.exe';
const version = execFileSync(executable, ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
if (version !== 'Stellarium 23.4') throw new Error('Unverified target version; only Stellarium 23.4 is audited.');
const port = Number(process.env['SAL_STELLARIUM_TEST_PORT'] ?? 18090);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid isolated port');
// Never overwrite any already-running listener.
const probe = await new Promise<boolean>(r => {
  const req = httpRequest({ hostname: '127.0.0.1', port, path: '/', timeout: 500 }, res => { res.resume(); r(true); });
  req.on('timeout', () => { req.destroy(); r(true); }); req.on('error', () => r(false)); req.end();
});
if (probe) throw new Error('Isolated port occupied; choose a different SAL_STELLARIUM_TEST_PORT.');
const root = resolve('.tmp/p13-live'); mkdirSync(root, { recursive: true });
const profile = mkdtempSync(join(root, 'stellarium-'));
const settings: StellariumSettings = { host: '127.0.0.1', port, password: randomBytes(24).toString('hex'), applicationVersion: '23.4' };
const config = join(profile, 'config.ini');
// Use the installed application's complete config template only in its owned test profile.
// It is neither bundled in SAL nor checked into this repository. Sparse configs crash 23.4.
function configure(ini: string, section: string, values: Record<string, string>): string {
  let current = '', found = false; const lines: string[] = [];
  for (const line of ini.replace(/\r/g, '').split('\n')) {
    const group = /^\[([^\]]+)\]/.exec(line);
    if (group) {
      current = group[1]!; lines.push(line);
      if (current === section) { found = true; lines.push(...Object.entries(values).map(([k, v]) => `${k} = ${v}`)); }
    } else if (current !== section || !Object.keys(values).some(k => new RegExp(`^\\s*${k}\\s*=`).test(line))) lines.push(line);
  }
  if (!found) lines.push(`[${section}]`, ...Object.entries(values).map(([k, v]) => `${k} = ${v}`));
  return lines.join('\n');
}
let ini = readFileSync(join(dirname(executable), 'data/default_cfg.ini'), 'utf8');
const overrides: Record<string, Record<string, string>> = {
  main: { version: '23.4', check_updates: 'false' },
  plugins_load_at_startup: { RemoteControl: 'true', Exoplanets: 'false', Novae: 'false', Satellites: 'false', MeteorShowers: 'false', Oculars: 'false', SolarSystemEditor: 'false', MissingStars: 'false', FOV: 'false' },
  RemoteControl: { autostart: 'true', use_password: 'true', password: settings.password, port: String(port), enable_cors: 'false' },
  video: { fullscreen: 'false', screen_w: '1000', screen_h: '700' },
  landscape: { flag_atmosphere: 'false' }, localization: { sky_locale: 'en' },
  init_location: { location: 'Tehran, Iran' },
};
for (const [section, values] of Object.entries(overrides)) ini = configure(ini, section, values);
writeFileSync(config, ini);
const child = spawn(executable, ['--user-dir', profile, '--config-file', config, '--log-file', join(profile, 'log.txt'), '--full-screen', 'no'], { windowsHide: true, stdio: 'ignore' });
const client = createStellariumClient();
const checks: { name: string; status: 'passed'; detail?: unknown }[] = [];
const check = (name: string, pass: boolean, detail?: unknown) => { if (!pass) throw new Error(`Failed: ${name}`); checks.push({ name, status: 'passed', ...(detail === undefined ? {} : { detail }) }); };
const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const get = (path: string, password = settings.password): Promise<Record<string, unknown>> => new Promise((resolveGet, reject) => {
  const req = httpRequest({ hostname: settings.host, port, path, headers: { Authorization: `Basic ${Buffer.from(`:${password}`).toString('base64')}` }, timeout: 2000 }, res => {
    let body = ''; res.on('data', data => { body += String(data); }); res.on('end', () => { try { resolveGet({ ...JSON.parse(body) as Record<string, unknown>, $server: res.headers.server }); } catch { reject(new Error('Invalid live readback')); } });
  }); req.on('error', () => reject(new Error('Live readback unavailable'))); req.on('timeout', () => req.destroy(new Error('Timeout'))); req.end();
});
try {
  let ready = false;
  let startupCode = 'unavailable';
  for (let i = 0; i < 40; i++) {
    const reply = await client.request({ action: 'connect', settings });
    if (reply.status === 'connected') { ready = true; checks.push({ name: 'Actual installed connection', status: 'passed', detail: reply }); break; }
    if (reply.status === 'error') startupCode = reply.code;
    if (startupCode === 'version-mismatch') {
      const plugins = await get('/api/main/plugins'), status = await get('/api/main/status');
      const remote = plugins.RemoteControl as { loaded: unknown; info: { version: unknown } };
      console.info(JSON.stringify({ diagnostic: 'Actual installed API metadata', loaded: remote.loaded, pluginVersion: remote.info.version, server: plugins.$server, planet: (status.location as { planet: unknown }).planet }));
      break;
    }
    if (child.exitCode !== null) throw new Error('Isolated Stellarium exited');
    await sleep(500);
  }
  check('Startup within bounded wait', ready);
  const wrong = createStellariumClient();
  const wrongReply = await wrong.request({ action: 'connect', settings: { ...settings, password: 'wrong' } });
  check('Wrong password rejected', wrongReply.status === 'error' && wrongReply.code === 'unauthorized'); wrong.dispose();
  const utcMs = Date.UTC(2025, 2, 20, 9);
  const sent = await client.request({ action: 'sync', snapshot: { utcMs, location: { latitudeDeg: 35.6892, longitudeDeg: 51.389, altitudeMslM: 1190.6 }, fovDeg: 60 } });
  check('Location/time/FOV acknowledged', sent.status === 'sent', sent);
  await sleep(1000);
  const status = await get('/api/main/status');
  const time = status.time as { jday: number; timerate: number }, location = status.location as { latitude: number; longitude: number; altitude: number; planet: string }, view = status.view as { fov: number };
  check('UTC JD and paused rate readback', Math.abs(time.jday - stellariumJulianDay(utcMs)) < 1e-8 && time.timerate === 0, time.jday);
  check('Earth degrees / integer MSL altitude readback', location.planet === 'Earth' && Math.abs(location.latitude - 35.6892) < 1e-4 && Math.abs(location.longitude - 51.389) < 1e-4 && location.altitude === 1191, location);
  check('Scalar FOV readback (not projection equivalence)', Math.abs(view.fov - 60) < 1e-6, view);
  for (const target of ['Sun', 'Moon'] as const) {
    const selected = await client.request({ action: 'sync', snapshot: { target } });
    check(`Select ${target} acknowledged`, selected.status === 'sent');
    await sleep(1500);
    const selection = String((await get('/api/main/status')).selectioninfo);
    check(`${target} selection readback`, selection.includes(target));
  }
  // GET altAz applies auto-refraction. The owned profile disables atmosphere solely for readback.
  const properties = await get('/api/stelproperty/list');
  check('Readback atmosphere is disabled', (properties['LandscapeMgr.atmosphereDisplayed'] as { value?: unknown } | undefined)?.value === false);
  for (const [name, azimuthDeg, altitudeDeg] of [['North', 0, 0], ['East', 90, 0], ['South', 180, 0], ['West', 270, 0], ['Zenith', 0, 90]] as const) {
    const pointing = { azimuthDeg, altitudeDeg };
    check(`${name} pointing acknowledged`, (await client.request({ action: 'sync', snapshot: { pointing } })).status === 'sent');
    await sleep(500);
    const actual = JSON.parse(String((await get('/api/main/view?coord=altAz')).altAz)) as number[];
    const expected = stellariumDirection(pointing);
    check(`${name} SEU direction readback`, actual.length === 3 && actual.every((n, i) => Math.abs(n - expected[i]!) < 1e-5), actual);
  }
  check('Disconnect', (await client.request({ action: 'disconnect' })).status === 'disconnected');
  const disconnected = await client.request({ action: 'sync', snapshot: { utcMs } });
  check('No mutation after disconnect', disconnected.status === 'error' && disconnected.code === 'disconnected');
  const stopped = once(child, 'close'); child.kill(); await stopped;
  const down = await client.request({ action: 'connect', settings });
  check('Actual app-not-running handled', down.status === 'error' && down.code === 'unavailable');
  const report = { date: new Date().toISOString(), checkoutCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    sourceState: 'Working tree sources identified by SHA-256; checkout commit alone may not identify uncommitted contents.',
    sourceFiles: ['electron/main/stellarium.ts', 'src/shared/stellarium.ts', 'scripts/stellarium-live.ts'].map(path => ({ path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') })),
    scope: 'Windows installed Stellarium, isolated profile. API transport/readback only; no independent astronomy validation.', executable,
    executableSha256: createHash('sha256').update(readFileSync(executable)).digest('hex'), version, port, checks };
  // A new run must not silently overwrite the archived P13 acceptance evidence.
  const output = resolve(process.env['SAL_STELLARIUM_REPORT_PATH'] ?? '.tmp/stellarium-live-tool/live-report.json');
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  console.info(`Passed ${checks.length} live checks. Evidence: ${output}`);
} finally {
  client.dispose(); if (child.exitCode === null && child.signalCode === null) { const stopped = once(child, 'close'); child.kill(); await stopped; }
  // Clear the test-only password; keep non-secret isolated diagnostic inputs for reproducibility.
  writeFileSync(config, `[plugins_load_at_startup]\nRemoteControl = false\n[RemoteControl]\nautostart = false\nuse_password = true\npassword =\nport = ${port}\n`);
  if (existsSync(join(profile, 'config.old'))) writeFileSync(join(profile, 'config.old'), 'Test credentials cleared.\n');
}
