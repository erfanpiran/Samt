import { afterEach, expect, it } from 'vitest';
import { readFile, writeFile, mkdir, mkdtemp, rm, readdir, lstat } from 'node:fs/promises';
import { join, resolve, basename } from 'node:path';
import { createServer, type Server } from 'node:https';
import { spawn } from 'node:child_process';
import { type ApiClient, configuredClient, httpsClient } from '../../scripts/publishing/client';
import { prepareReport, sha256, LIMIT, isOwned } from '../../scripts/publishing/report';
import { preview, publish } from '../../scripts/publishing/publish';
import { lockedUpdate } from '../../scripts/publishing/lockedUpdate';

const roots: string[] = [], servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); }
  for (const path of roots.splice(0)) {
    if (!path.startsWith(resolve('.tmp/p14-unit') + '\\') && !path.startsWith(resolve('.tmp/p14-unit') + '/')) throw new Error('cleanup-outside-test-area');
    await rm(path, { recursive: true, force: true });
  }
});
async function fixture() {
  const project = await readFile('docs/examples/p11/experiment.sal.json', 'utf8');
  const report = await readFile('docs/examples/p11/report.md', 'utf8');
  return { project, report, p: prepareReport(project, report) };
}
async function vault() {
  await mkdir('.tmp/p14-unit', { recursive: true }); const root = await mkdtemp(resolve('.tmp/p14-unit/run-')); roots.push(root);
  const area = join(root, '04-Engineering'); await mkdir(area); await writeFile(join(area, 'Original.md'), 'old note\n');
  const client: ApiClient = { async request(path) {
    if (path === '/') return { status: 200, text: JSON.stringify({ service: 'Obsidian Local REST API', authenticated: true, versions: { self: '5.3.1' } }) };
    if (path.endsWith('/')) return { status: 200, text: JSON.stringify({ files: (await readdir(area)).filter(n => n.endsWith('.md')) }) };
    const name = decodeURIComponent(path.split('/').at(-1)!); const file = join(area, name);
    let old: string;
    try { old = await readFile(file, 'utf8'); } catch { return { status: 404, text: '{}' }; }
    return { status: 200, text: old };
  } };
  return { root, area, client, output: join(root, 'receipts') };
}
it('prepares stable semantic Markdown, narrow flat identity and local-only companions without credentials', async () => {
  const { project, report, p } = await fixture(); expect(prepareReport(project, report)).toEqual(p);
  expect(p.target).toMatch(/^04-Engineering\/Astronomy__[0-9a-f-]+\.md$/); expect(p.markdown).toContain('1.5707963267948966');
  expect(p.markdown).toContain('NLP without an LLM'); expect(p.markdown).not.toMatch(/\]\((view.png|measurements.csv|experiment.sal.json)\)/);
  expect(isOwned(p.markdown, p.experimentId)).toBe(true); expect(p.markdown).toContain(p.sourceDigest);
});
it.each(['id', 'time', 'duplicate', 'publisher', 'oversize', 'invalid-project', 'nul'])('rejects mismatched or unsafe exports: %s', async kind => {
  const f = await fixture(); let project = f.project, report = f.report;
  if (kind === 'id') report = report.replace(f.p.experimentId, '../elsewhere');
  if (kind === 'time') report = report.replace('2026-03-20T12:03:16.560Z', '2026-03-21T12:03:16.560Z');
  if (kind === 'duplicate') report = report.replace('type: astronomy-experiment', 'type: astronomy-experiment\ntype: astronomy-experiment');
  if (kind === 'publisher') report = report.replace('status: educational-recomputed', 'status: educational-recomputed\npublisher: forged');
  if (kind === 'oversize') report += 'a'.repeat(LIMIT);
  if (kind === 'invalid-project') project = '{';
  if (kind === 'nul') report += '\0';
  expect(() => prepareReport(project, report)).toThrow();
});
it('preview is read-only; exclusive creation, verified retry and old-note preservation', async () => {
  const { p } = await fixture(), v = await vault(); const q = await preview(v.client, p);
  expect(q.action).toBe('create'); expect(await readdir(v.area)).toEqual(['Original.md']);
  const receipt = await publish(v.client, p, v.root, v.output, q.expected); expect(receipt.action).toBe('created');
  expect(receipt.n8n).toBe('not-verified'); expect(receipt.graphRag).toBe('not-verified');
  expect((await publish(v.client, p, v.root, v.output, q.expected)).action).toBe('unchanged');
  expect(await readFile(join(v.area, 'Original.md'), 'utf8')).toBe('old note\n'); expect((await readdir(v.area)).length).toBe(2);
});
it.runIf(process.platform === 'win32')('conditional update requires fresh body-bound preview, backs up original and keeps one note', async () => {
  const f = await fixture(), v = await vault(), q = await preview(v.client, f.p);
  await publish(v.client, f.p, v.root, v.output, q.expected);
  const changed = prepareReport(f.project, f.report.replace('# Octant triangle', '# Octant triangle — reviewed'));
  await expect(publish(v.client, changed, v.root, v.output, q.expected)).rejects.toThrow('preview-required');
  const u = await preview(v.client, changed); expect(u.action).toBe('update');
  expect((await publish(v.client, changed, v.root, v.output, u.expected)).action).toBe('updated');
  expect(await readFile(join(v.output, `${f.p.experimentId}.${f.p.digest}.before.md`), 'utf8')).toBe(f.p.markdown);
  expect((await readdir(v.area)).length).toBe(2); expect((await preview(v.client, changed)).action).toBe('unchanged');
});
it('never overwrites an unrelated destination or a note changed after preview', async () => {
  const f = await fixture(), v = await vault(), q = await preview(v.client, f.p), path = join(v.area, basename(f.p.target));
  await writeFile(path, 'unrelated work'); await expect(publish(v.client, f.p, v.root, v.output, q.expected)).rejects.toThrow('unrelated-note-refused');
  expect(await readFile(path, 'utf8')).toBe('unrelated work');
  await writeFile(path, f.p.markdown); const changed = prepareReport(f.project, f.report + '\nreviewed\n'), u = await preview(v.client, changed);
  await writeFile(path, f.p.markdown + '\nowner edit'); await expect(publish(v.client, changed, v.root, v.output, u.expected)).rejects.toThrow('preview-stale');
  expect(await readFile(path, 'utf8')).toContain('owner edit');
});
it('exclusive create closes a target appearing after the remote read', async () => {
  const { p } = await fixture(), v = await vault(), q = await preview(v.client, p); let targetReads = 0;
  const race: ApiClient = { async request(path) {
    const r = await v.client.request(path);
    if (path.includes('Astronomy__') && ++targetReads === 1) await writeFile(join(v.area, basename(p.target)), 'arrived concurrently');
    return r;
  } };
  await expect(publish(race, p, v.root, v.output, q.expected)).rejects.toThrow('destination-exists');
  expect(await readFile(join(v.area, basename(p.target)), 'utf8')).toBe('arrived concurrently');
});
it('refuses a mismatched local/API vault and concurrent helper lock', async () => {
  const { p } = await fixture(), a = await vault(), b = await vault(), q = await preview(a.client, p);
  await writeFile(join(b.area, 'Original.md'), 'different'); await expect(publish(a.client, p, b.root, b.output, q.expected)).rejects.toThrow('vault-not-verified');
  const lock = join(a.area, basename(p.target) + '.sal-publish-lock'); await writeFile(lock, 'other helper');
  await expect(publish(a.client, p, a.root, a.output, q.expected)).rejects.toThrow('publication-busy'); expect((await lstat(lock)).isFile()).toBe(true);
});
it.runIf(process.platform === 'win32')('the Windows exclusive-lock hash check refuses stale content and preserves Unicode on update', async () => {
  const f = await fixture(), v = await vault(), path = join(v.area, basename(f.p.target)); await writeFile(path, f.p.markdown);
  await expect(lockedUpdate(path, '0'.repeat(64), 'replacement')).rejects.toThrow('preview-stale');
  expect(await readFile(path, 'utf8')).toBe(f.p.markdown);
  const unicode = f.p.markdown + '\nآزمایش انتشار — retained Unicode\n'; await lockedUpdate(path, f.p.digest, unicode);
  expect(await readFile(path, 'utf8')).toBe(unicode);
});
it.runIf(process.platform === 'win32')('Windows OS exclusion blocks competing writers and leaves the old bytes intact', async () => {
  const v = await vault(), path = join(v.area, 'Original.md');
  const holder = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', "$f=[IO.FileStream]::new($env:SAL_LOCK_FILE,[IO.FileMode]::Open,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None); [Console]::Out.Write('ready'); [Threading.Thread]::Sleep(10000); $f.Dispose()"], { windowsHide: true, env: { ...process.env, SAL_LOCK_FILE: path }, stdio: ['ignore', 'pipe', 'ignore'] });
  const closed = new Promise<void>(r => holder.on('close', () => r()));
  try {
    await new Promise<void>((resolveReady, reject) => {
      const timer = setTimeout(() => reject(new Error('lock-not-ready')), 5000);
      holder.stdout.once('data', () => { clearTimeout(timer); resolveReady(); }); holder.once('error', reject);
    });
    await expect(writeFile(path, 'competing writer')).rejects.toThrow();
    await expect(lockedUpdate(path, sha256('old note\n'), 'new')).rejects.toThrow('locked-update-failed-check-backup');
  } finally { holder.kill(); await closed; }
  expect(await readFile(path, 'utf8')).toBe('old note\n');
}, 12000);
it('the actual service root authentication flag fails with an understandable error', async () => {
  const { p } = await fixture();
  await expect(preview({ request: async () => ({ status: 200, text: JSON.stringify({ service: 'Obsidian Local REST API', authenticated: false, versions: { self: '5.3.1' } }) }) }, p)).rejects.toThrow('authentication-failed');
});
it('rejects ownership marker spoofing and duplicate frontmatter identity', async () => {
  const { p } = await fixture(); expect(isOwned(`hello\n${p.markdown}`, p.experimentId)).toBe(false);
  expect(isOwned(p.markdown.replace('experiment_id:', 'experiment_id: other\nexperiment_id:'), p.experimentId)).toBe(false);
});

async function server(handler: Parameters<typeof createServer>[1]) {
  const cert = await readFile('tests/fixtures/publishing/test-cert.pem'), key = await readFile('tests/fixtures/publishing/test-key.pem');
  const s = createServer({ cert, key }, handler); servers.push(s);
  await new Promise<void>(r => s.listen(0, '127.0.0.1', r)); const addr = s.address(); if (addr === null || typeof addr === 'string') throw new Error('no port');
  return { s, cert, port: addr.port };
}
it('real HTTPS verifies the explicit certificate; absent trust and credentials fail closed', async () => {
  const s = await server((req, res) => { res.statusCode = req.headers.authorization === 'Bearer TEST_ONLY_KEY' ? 200 : 401; res.end('private-body'); });
  expect((await httpsClient(s.port, 'TEST_ONLY_KEY', s.cert).request('/')).status).toBe(200);
  await expect(httpsClient(s.port, 'wrong', s.cert).request('/')).rejects.toThrow('authentication-failed');
  await expect(httpsClient(s.port, 'TEST_ONLY_KEY', Buffer.from('invalid CA')).request('/')).rejects.toThrow('connection-or-tls-failed');
});
it.each(['redirect', 'oversize', 'timeout'])('bounds real HTTPS responses: %s', async kind => {
  const s = await server((_req, res) => {
    if (kind === 'timeout') return;
    if (kind === 'redirect') { res.writeHead(302, { Location: 'https://example.com/' }); res.end('secret'); }
    else res.end('x'.repeat(LIMIT + 1));
  });
  await expect(httpsClient(s.port, 'TEST_ONLY_KEY', s.cert).request('/')).rejects.toThrow(kind === 'redirect' ? 'redirect-refused' : kind === 'oversize' ? 'response-too-large' : 'timeout');
}, 6000);
it('refuses arbitrary paths, missing configuration and a global TLS bypass', async () => {
  const s = await server((_req, res) => res.end('ok'));
  expect(() => httpsClient(s.port, 'x', s.cert).request('/vault/../private.md')).toThrow('path-refused');
  await expect(configuredClient({})).rejects.toThrow('configuration-required');
  await expect(configuredClient({ OBSIDIAN_API_KEY: 'TEST_ONLY_KEY', OBSIDIAN_CA_FILE: 'x', NODE_TLS_REJECT_UNAUTHORIZED: '0' })).rejects.toThrow('global-tls-bypass-refused');
});
it('a closed local service fails promptly without modifying a prepared report', async () => {
  const s = await server((_req, res) => res.end('ok')); await new Promise<void>(r => s.s.close(() => r())); servers.splice(servers.indexOf(s.s), 1);
  await expect(httpsClient(s.port, 'TEST_ONLY_KEY', s.cert).request('/')).rejects.toThrow('connection-or-tls-failed');
});
