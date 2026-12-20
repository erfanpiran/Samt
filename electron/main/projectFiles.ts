import { app, dialog, type BrowserWindow } from 'electron';
import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PROJECT_MAX_BYTES, hasCredentials, type ProjectRequest, type ProjectResult, type CaptureRect } from '../../src/shared/projectTransport';
import { IPC_CHANNELS } from '../../src/shared/bridge';
import { createSaveImageDeps, writeFileAtomic } from './saveImageDeps';
import type { FileLogger } from './logger';

export function validCaptureRect(rect: unknown, bounds: { width: number; height: number }): rect is CaptureRect {
  if (!rect || typeof rect !== 'object') return false;
  const r = rect as CaptureRect;
  return Object.keys(r).sort().join(',') === 'height,width,x,y' && [r.x, r.y, r.width, r.height].every(Number.isInteger) && r.x >= 0 && r.y >= 0 && r.width > 0 && r.height > 0 && r.x + r.width <= bounds.width && r.y + r.height <= bounds.height;
}
export function validProjectRequest(input: unknown): input is ProjectRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const r = input as ProjectRequest;
  if (!Object.keys(r).every(k => ['action', 'language', 'json', 'token', 'markdown', 'csv', 'rect', 'dirty'].includes(k)) || !['fa', 'en'].includes(r.language)) return false;
  const fields: Record<string, string[]> = { new: [], open: [], adopt: ['token'], save: ['json'], 'save-as': ['json'], confirm: [], export: ['json', 'markdown', 'csv', 'rect'], 'recovery-save': ['json'], 'recovery-open': [], dirty: ['dirty'] };
  const allowed = Object.hasOwn(fields, r.action) ? fields[r.action] : undefined;
  if (!allowed || !Object.keys(r).every(k => k === 'action' || k === 'language' || allowed.includes(k))) return false;
  if (r.action === 'dirty') return typeof r.dirty === 'boolean';
  if (r.action === 'adopt') return typeof r.token === 'string' && /^[0-9a-f-]{36}$/.test(r.token);
  if (allowed.includes('json')) {
    if (typeof r.json !== 'string' || Buffer.byteLength(r.json) > PROJECT_MAX_BYTES || hasCredentials(r.json)) return false;
    try {
      const doc = JSON.parse(r.json);
      if (doc?.format !== 'sal.project' || doc.version !== 1 || !doc.scene || Object.keys(doc).some(k => !['format', 'version', 'experimentId', 'softwareVersion', 'timestampUtc', 'conventions', 'scene', 'recovery'].includes(k))) return false;
    } catch { return false; }
  }
  if (r.action === 'export' && (![r.markdown, r.csv].every(v => typeof v === 'string' && Buffer.byteLength(v) <= 8 * PROJECT_MAX_BYTES && !hasCredentials(v)))) return false;
  return true;
}
/** Each export is a new directory. A same-filesystem rename publishes all four companions together. */
export async function writeExportGroup(parent: string, files: Readonly<Record<string, Buffer>>, suffix: string = randomUUID()): Promise<string> {
  if (!/^[A-Za-z0-9-]{1,80}$/.test(suffix)) throw new Error('invalid export name');
  const name = `SAL-${suffix}`, temporary = join(parent, `.sal-${randomUUID()}.tmp`), target = join(parent, name);
  await fs.mkdir(temporary);
  try {
    for (const [file, data] of Object.entries(files)) {
      if (!['experiment.sal.json', 'report.md', 'measurements.csv', 'view.png'].includes(file)) throw new Error('invalid file');
      await fs.writeFile(join(temporary, file), data, { flag: 'wx' });
    }
    // Never replace a prior group, including an empty directory.
    try { await fs.lstat(target); throw new Error('existing export'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    await fs.rename(temporary, target);
    return name;
  } catch (error) {
    // This is exclusively a newly-created temporary directory; no user directory is recursively removed.
    for (const file of ['experiment.sal.json', 'report.md', 'measurements.csv', 'view.png']) await fs.rm(join(temporary, file), { force: true }).catch(() => undefined);
    await fs.rmdir(temporary).catch(() => undefined);
    throw error;
  }
}
export function createProjectFiles(window: BrowserWindow, logger: FileLogger) {
  let currentPath: string | undefined, pending: { path: string; token: string } | undefined, busy = false, dirty = false, closing = false;
  const recoveryPath = join(app.getPath('userData'), 'recovery.sal.json');
  window.on('close', event => {
    if (busy || dirty) {
      event.preventDefault();
      if (!busy && !closing) { closing = true; window.webContents.send(IPC_CHANNELS.closeRequested); }
    }
  });
  async function read(path: string, remember: boolean): Promise<ProjectResult> {
    if ((await fs.stat(path)).size > PROJECT_MAX_BYTES) return { status: 'error', code: 'too-large' };
    const handle = await fs.open(path, 'r');
    let data: Buffer;
    try { const buffer = Buffer.alloc(PROJECT_MAX_BYTES + 1); const { bytesRead } = await handle.read(buffer); data = buffer.subarray(0, bytesRead); } finally { await handle.close(); }
    if (data.length > PROJECT_MAX_BYTES) return { status: 'error', code: 'too-large' };
    const json = new TextDecoder('utf-8', { fatal: true }).decode(data);
    if (hasCredentials(json)) return { status: 'error', code: 'credential-text' };
    const token = randomUUID();
    if (remember) pending = { path, token };
    return { status: 'opened', fileName: basename(path), json, token: remember ? token : undefined };
  }
  return {
    approveClose(approved: boolean) { if (closing) { closing = false; if (approved) { dirty = false; window.close(); } } },
    async request(r: ProjectRequest): Promise<ProjectResult> {
      if (!validProjectRequest(r)) return { status: 'error', code: 'invalid-request' };
      if (r.action === 'dirty') { dirty = r.dirty!; return { status: 'ok' }; }
      if (busy) return { status: 'busy' };
      busy = true;
      const fa = r.language === 'fa';
      try {
        switch (r.action) {
          case 'new': currentPath = undefined; pending = undefined; return { status: 'ok' };
          case 'adopt': if (!pending || pending.token !== r.token) return { status: 'error', code: 'invalid-token' }; currentPath = pending.path; pending = undefined; return { status: 'ok' };
          case 'confirm': {
            const result = await dialog.showMessageBox(window, { type: 'question', title: fa ? 'تغییرات ذخیره‌نشده' : 'Unsaved changes', message: fa ? 'تغییرات پروژه ذخیره شوند؟' : 'Save changes to this project?', buttons: fa ? ['ذخیره', 'کنارگذاشتن', 'لغو'] : ['Save', 'Discard', 'Cancel'], defaultId: 0, cancelId: 2, noLink: true });
            return { status: (['save', 'discard', 'canceled'] as const)[result.response] ?? 'canceled' };
          }
          case 'open': {
            pending = undefined;
            const result = await dialog.showOpenDialog(window, { title: fa ? 'بازکردن پروژه' : 'Open project', defaultPath: app.getPath('documents'), filters: [{ name: 'SAL project', extensions: ['sal.json', 'json'] }], properties: ['openFile'] });
            return result.canceled || !result.filePaths[0] ? { status: 'canceled' } : await read(result.filePaths[0], true);
          }
          case 'recovery-open': return await read(recoveryPath, false);
          case 'recovery-save': await writeFileAtomic(recoveryPath, Buffer.from(r.json!, 'utf8')); return { status: 'saved', fileName: basename(recoveryPath) };
          case 'save': case 'save-as': {
            let path = r.action === 'save' ? currentPath : undefined;
            if (!path) {
              const result = await dialog.showSaveDialog(window, { title: fa ? 'ذخیرهٔ پروژه' : 'Save project', defaultPath: currentPath ?? join(app.getPath('documents'), 'experiment.sal.json'), filters: [{ name: 'SAL project', extensions: ['sal.json'] }], properties: ['createDirectory', 'showOverwriteConfirmation'] });
              if (result.canceled || !result.filePath) return { status: 'canceled' };
              path = result.filePath.endsWith('.sal.json') ? result.filePath : `${result.filePath}.sal.json`;
            }
            await writeFileAtomic(path, Buffer.from(r.json!, 'utf8')); currentPath = path;
            return { status: 'saved', fileName: basename(path) };
          }
          case 'export': {
            if (r.rect && !validCaptureRect(r.rect, window.getContentBounds())) return { status: 'error', code: 'invalid-rectangle' };
            // The renderer has paused time and frozen editing before this shared capture route.
            const image = await createSaveImageDeps(window, logger, r.rect).capture();
            const result = await dialog.showOpenDialog(window, { title: fa ? 'پوشهٔ خروجی آزمایش' : 'Choose experiment export parent folder', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
            if (result.canceled || !result.filePaths[0]) return { status: 'canceled' };
            const fileName = await writeExportGroup(result.filePaths[0], { 'experiment.sal.json': Buffer.from(r.json!, 'utf8'), 'report.md': Buffer.from(r.markdown!, 'utf8'), 'measurements.csv': Buffer.from(r.csv!, 'utf8'), 'view.png': image.png });
            return { status: 'saved', fileName };
          }
        }
      } catch {
        logger.log('warn', 'main', 'project operation failed');
        return { status: 'error', code: 'file-operation-failed' };
      } finally { busy = false; }
    },
  };
}
