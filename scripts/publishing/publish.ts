import { readFile, open, lstat, realpath, mkdir } from 'node:fs/promises';
import { join, resolve, basename } from 'node:path';
import type { ApiClient } from './client';
import { type Publication, PublishingError, isOwned, sha256, LIMIT } from './report';
import { lockedUpdate } from './lockedUpdate';

export interface Preview { action: 'create' | 'update' | 'unchanged'; target: string; experimentId: string; reportSha256: string; expected: string; publication: 'not-written'; n8n: 'not-verified'; graphRag: 'not-verified' }
const route = (name: string) => '/vault/04-Engineering/' + encodeURIComponent(name);
async function identity(client: ApiClient): Promise<void> {
  const r = await client.request('/');
  let v;
  try { v = JSON.parse(r.text); } catch { throw new PublishingError('unsupported-service'); }
  if (r.status === 200 && v.service === 'Obsidian Local REST API' && v.authenticated === false) throw new PublishingError('authentication-failed');
  if (r.status !== 200 || v.service !== 'Obsidian Local REST API' || v.authenticated !== true || v.versions?.self !== '5.3.1') throw new PublishingError('unsupported-service');
}
async function remote(client: ApiClient, p: Publication): Promise<string | null> {
  const r = await client.request(route(basename(p.target)));
  if (r.status === 404) return null;
  if (r.status !== 200) throw new PublishingError('read-failed');
  if (!isOwned(r.text, p.experimentId)) throw new PublishingError('unrelated-note-refused');
  return r.text;
}
export async function preview(client: ApiClient, p: Publication): Promise<Preview> {
  await identity(client);
  const old = await remote(client, p);
  const oldDigest = old === null ? 'absent' : sha256(old);
  return { action: old === null ? 'create' : oldDigest === p.digest ? 'unchanged' : 'update', target: p.target, experimentId: p.experimentId,
    reportSha256: p.digest, expected: `${oldDigest}:${p.digest}`, publication: 'not-written', n8n: 'not-verified', graphRag: 'not-verified' };
}
async function area(vault: string): Promise<string> {
  const root = resolve(vault), folder = join(root, '04-Engineering');
  // Refuse junctions/symlinks; the helper cannot escape its explicit vault.
  if ((await lstat(root)).isSymbolicLink() || (await lstat(folder)).isSymbolicLink() || !(await lstat(folder)).isDirectory()
    || (await realpath(folder)).toLowerCase() !== folder.toLowerCase()) throw new PublishingError('vault-path-refused');
  return folder;
}
async function bindVault(client: ApiClient, folder: string): Promise<void> {
  const r = await client.request('/vault/04-Engineering/');
  let files: unknown;
  try { files = JSON.parse(r.text).files; } catch { throw new PublishingError('vault-not-verified'); }
  if (r.status !== 200 || !Array.isArray(files)) throw new PublishingError('vault-not-verified');
  // Bind explicit filesystem configuration to the serving vault using a read-only witness.
  const names = files.filter((f): f is string => typeof f === 'string' && /^[^/\\:%]+\.md$/.test(f) && f !== '..').sort();
  const name = names[0];
  if (!name) throw new PublishingError('vault-witness-required');
  const path = join(folder, name);
  if ((await lstat(path)).isSymbolicLink() || (await lstat(path)).size > LIMIT) throw new PublishingError('vault-not-verified');
  const local = await readFile(path, 'utf8'), api = await client.request(route(name));
  if (api.status !== 200 || local !== api.text) throw new PublishingError('vault-not-verified');
}
export async function publish(client: ApiClient, p: Publication, vault: string, output: string, expected: string) {
  const [oldDigest, newDigest, extra] = expected.split(':');
  if (extra !== undefined || newDigest !== p.digest || (oldDigest !== 'absent' && !/^[0-9a-f]{64}$/.test(oldDigest ?? ''))) throw new PublishingError('preview-required');
  if (!vault) throw new PublishingError('vault-configuration-required');
  const folder = await area(vault);
  await bindVault(client, folder);
  const path = join(folder, basename(p.target));
  // Excludes concurrent helpers; never remove another helper's lock.
  let lock;
  try { lock = await open(`${path}.sal-publish-lock`, 'wx'); } catch { throw new PublishingError('publication-busy'); }
  let result: 'created' | 'updated' | 'unchanged' = 'unchanged';
  try {
    const current = await preview(client, p);
    // Recovery after a lost acknowledgement is idempotent, even with the original expected value.
    if (current.action !== 'unchanged') {
      if (current.expected !== expected) throw new PublishingError('preview-stale');
      if (current.action === 'create') {
        // The installed API's PUT ignores If-None-Match. Exclusive local creation
        // closes that overwrite race; HTTPS readback still verifies publication.
        let file;
        try { file = await open(path, 'wx'); } catch { throw new PublishingError('destination-exists'); }
        try { await file.writeFile(p.markdown, 'utf8'); await file.sync(); } finally { await file.close(); }
        result = 'created';
      } else {
        const old = await remote(client, p);
        if (old === null || (await lstat(path)).isSymbolicLink() || (await lstat(path)).size > LIMIT || sha256(old) !== oldDigest || await readFile(path, 'utf8') !== old) throw new PublishingError('preview-stale');
        await mkdir(output, { recursive: true });
        // Recoverable original before the locked update, outside the ingested folder.
        const backup = join(output, `${p.experimentId}.${oldDigest}.before.md`);
        try { const f = await open(backup, 'wx'); try { await f.writeFile(old); } finally { await f.close(); } }
        catch (e) { if (!(e instanceof Error && 'code' in e && e.code === 'EEXIST') || await readFile(backup, 'utf8') !== old) throw new PublishingError('backup-failed'); }
        await lockedUpdate(path, oldDigest!, p.markdown);
        result = 'updated';
      }
    }
    // File watcher/cache can take a moment to observe exclusive creation.
    let verified = false;
    for (let i = 0; i < 10; i++) {
      const r = await client.request(route(basename(p.target)));
      if (r.status === 200 && sha256(r.text) === p.digest) { verified = true; break; }
      await new Promise(r => setTimeout(r, 150));
    }
    if (!verified) throw new PublishingError('write-may-have-succeeded-retry-preview');
    return { action: result, target: p.target, experimentId: p.experimentId, reportSha256: p.digest, publication: 'verified-by-https-readback', n8n: 'not-verified', graphRag: 'not-verified' };
  } finally {
    await lock.close();
    const { unlink } = await import('node:fs/promises');
    await unlink(`${path}.sal-publish-lock`);
  }
}
