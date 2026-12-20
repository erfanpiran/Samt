import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';
import { createProjectFiles, validProjectRequest, validCaptureRect, writeExportGroup } from '../../../electron/main/projectFiles';
import { writeFileAtomic } from '../../../electron/main/saveImageDeps';
import type { FileLogger } from '../../../electron/main/logger';
const mocks = vi.hoisted(() => ({ open: vi.fn(), save: vi.fn(), message: vi.fn(), profile: '' }));
vi.mock('electron', () => ({ app: { getPath: () => mocks.profile }, dialog: { showOpenDialog: mocks.open, showSaveDialog: mocks.save, showMessageBox: mocks.message } }));
let directory: string;
beforeEach(async () => { await fs.mkdir('.tmp/project-tests', { recursive: true }); directory = await fs.mkdtemp(join('.tmp/project-tests', 'run-')); mocks.profile = directory; vi.clearAllMocks(); });
afterEach(() => { vi.restoreAllMocks(); });
const json = JSON.stringify({ format: 'sal.project', version: 1, scene: {} }); // main envelope only; full renderer schema tested separately.
function service() {
  const window = new EventEmitter() as EventEmitter & { webContents: { send: ReturnType<typeof vi.fn> }; close: ReturnType<typeof vi.fn> };
  window.webContents = { send: vi.fn() }; window.close = vi.fn();
  const files = createProjectFiles(window as unknown as BrowserWindow, { log: vi.fn() } as unknown as FileLogger);
  return { files, window };
}
it('atomic replacement retains previous bytes and cleans temporary files after failed rename', async () => {
  const target = join(directory, 'آزمایش.sal.json'); await fs.writeFile(target, 'previous');
  vi.spyOn(fs, 'rename').mockRejectedValueOnce(Object.assign(new Error('simulated disk failure'), { code: 'EACCES' }));
  await expect(writeFileAtomic(target, Buffer.from('new'))).rejects.toThrow();
  expect(await fs.readFile(target, 'utf8')).toBe('previous'); expect(await fs.readdir(directory)).toEqual(['آزمایش.sal.json']);
  await writeFileAtomic(target, Buffer.from('جدید', 'utf8')); expect(await fs.readFile(target, 'utf8')).toBe('جدید');
});
it('publishes complete export folders, never overwrites old groups, cleans failed temporary groups', async () => {
  const files = { 'experiment.sal.json': Buffer.from(json), 'report.md': Buffer.from('گزارش'), 'measurements.csv': Buffer.from('x,1'), 'view.png': Buffer.from([137, 80, 78, 71]) };
  const name = await writeExportGroup(directory, files, 'known'); expect((await fs.readdir(join(directory, name))).sort()).toEqual(Object.keys(files).sort());
  await expect(writeExportGroup(directory, files, 'known')).rejects.toThrow('existing export'); expect(await fs.readdir(directory)).toEqual(['SAL-known']);
  vi.spyOn(fs, 'rename').mockRejectedValueOnce(new Error('disk-full'));
  await expect(writeExportGroup(directory, files)).rejects.toThrow(); expect(await fs.readdir(directory)).toEqual(['SAL-known']); expect(await fs.readFile(join(directory, name, 'report.md'), 'utf8')).toBe('گزارش');
});
it('no arbitrary paths, credential text, unknown request fields or oversized payloads cross IPC', () => {
  expect(validProjectRequest({ action: 'save', language: 'en', json })).toBe(true);
  expect(validProjectRequest({ action: 'save', language: 'en', json: json.replace('{}', '{"label":"https://example.org/?token=privateValue"}') })).toBe(false);
  for (const input of [{ action: 'save', language: 'en', json, path: 'C:/other' }, { action: 'new', language: 'en', json }, { action: 'save', language: 'en', json: 'x'.repeat(2097153) }, { action: 'save', language: 'en', json: json.replace('{}', '{"label":"Bearer secretsecret"}') }, { action: '__proto__', language: 'en' }, { action: 'open', language: 'ru' }]) expect(validProjectRequest(input)).toBe(false);
  expect(validCaptureRect({ x: 1, y: 2, width: 5, height: 6 }, { width: 10, height: 10 })).toBe(true);
  expect(validCaptureRect({ x: -1, y: 2, width: 5, height: 6 }, { width: 10, height: 10 })).toBe(false);
});
it('canceled/failed save-as preserves current authorized path and previous saved file', async () => {
  const { files } = service(), target = join(directory, 'آزمایش.sal.json');
  mocks.save.mockResolvedValueOnce({ canceled: false, filePath: target }); expect((await files.request({ action: 'save', language: 'en', json })).status).toBe('saved');
  mocks.save.mockResolvedValueOnce({ canceled: true }); expect((await files.request({ action: 'save-as', language: 'en', json })).status).toBe('canceled');
  mocks.save.mockResolvedValueOnce({ canceled: false, filePath: join(directory, 'missing', 'x.sal.json') }); expect((await files.request({ action: 'save-as', language: 'en', json })).status).toBe('error');
  expect((await files.request({ action: 'save', language: 'en', json })).status).toBe('saved'); expect(await fs.readFile(target, 'utf8')).toBe(json); expect(mocks.save).toHaveBeenCalledTimes(3);
});
it('opening does not poison current save path until renderer validates and adopts native token', async () => {
  const { files } = service(), good = join(directory, 'good.sal.json'), bad = join(directory, 'bad.sal.json');
  mocks.save.mockResolvedValueOnce({ canceled: false, filePath: good }); await files.request({ action: 'save', language: 'en', json });
  await fs.writeFile(bad, '{'); mocks.open.mockResolvedValueOnce({ canceled: false, filePaths: [bad] });
  const result = await files.request({ action: 'open', language: 'en' }); expect(result.status).toBe('opened');
  await files.request({ action: 'save', language: 'en', json }); expect(await fs.readFile(bad, 'utf8')).toBe('{');
  expect((await files.request({ action: 'adopt', language: 'en', token: '00000000-0000-0000-0000-000000000000' })).status).toBe('error');
});
it('close guard requests the renderer unsaved flow and handles cancel/approved close', async () => {
  const { files, window } = service(); await files.request({ action: 'dirty', language: 'fa', dirty: true });
  const event = { preventDefault: vi.fn() }; window.emit('close', event); expect(event.preventDefault).toHaveBeenCalledOnce(); expect(window.webContents.send).toHaveBeenCalledOnce();
  files.approveClose(false); expect(window.close).not.toHaveBeenCalled(); window.emit('close', event); files.approveClose(true); expect(window.close).toHaveBeenCalledOnce();
});
