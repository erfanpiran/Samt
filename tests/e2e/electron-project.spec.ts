import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchApp, stubSaveDialog, probePng } from './electronApp';
import { parseProject } from '../../src/core/projects/schema';
import { pickOption } from './helpers';
let app: ElectronApplication, page: Page, directory: string, projectPath: string;
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  mkdirSync('.tmp/p11-e2e', { recursive: true }); directory = resolve(mkdtempSync('.tmp/p11-e2e/run-')); projectPath = join(directory, 'آزمایش فارسی.sal.json');
  ({ app, page } = await launchApp()); await page.getByRole('button', { name: 'English', exact: true }).click();
});
test.afterAll(async () => { if (app && !page.isClosed()) { await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.destroy())); await app.close(); } });
async function action(name: string) { await page.getByTestId('project-menu').click(); await page.getByTestId(`project-${name}`).click(); await expect(page.getByTestId('project-menu')).toBeEnabled(); }
async function openPath(path: string, delay = 0) {
  await app.evaluate(({ dialog }, { path, delay }) => { dialog.showOpenDialog = (async () => { if (delay) await new Promise(r => setTimeout(r, delay)); return { canceled: false, filePaths: [path] }; }) as typeof dialog.showOpenDialog; }, { path, delay });
}
async function confirm(response: number) { await app.evaluate(({ dialog }, response) => { dialog.showMessageBox = (async () => ({ response, checkboxChecked: false })) as typeof dialog.showMessageBox; }, response); }
test('native Unicode save -> open -> recompute -> save -> open preserves scientific and view inputs', async () => {
  await page.locator('[data-example="octant"]').click(); await expect(page.getByTestId('angle-sum')).toContainText('270');
  await stubSaveDialog(app, { canceled: false, filePath: projectPath }); await action('save');
  await expect(page.getByTestId('project-status')).toContainText('Saved');
  const first = JSON.parse(readFileSync(projectPath, 'utf8')); expect(parseProject(JSON.stringify(first)).ok).toBe(true);
  await confirm(1); await action('new'); await openPath(projectPath); await action('open');
  await expect(page.getByTestId('angle-sum')).toContainText('270'); await expect(page.getByTestId('project-menu')).toHaveText('Project');
  await action('save'); const second = JSON.parse(readFileSync(projectPath, 'utf8')); expect(second.scene).toEqual(first.scene); expect(second.experimentId).toBe(first.experimentId);
  await action('open'); await expect(page.getByTestId('angle-sum')).toContainText('270');
});
test('truncated, future, missing-reference, credential and unknown-field imports preserve current project', async () => {
  const source = JSON.parse(readFileSync(projectPath, 'utf8'));
  const brokenReference = structuredClone(source); const triangle = Object.values(brokenReference.scene.construction.objects).find((o: unknown) => (o as { kind: string }).kind === 'triangle') as { vertices: string[] }; triangle.vertices[0] = 'p999';
  for (const value of ['{', JSON.stringify({ ...source, version: 50 }), JSON.stringify(brokenReference), JSON.stringify({ ...source, token: 'secret' }), JSON.stringify(source).replace('sal.project', 'Bearer secretTokenValue')]) {
    const path = join(directory, 'broken.sal.json'); writeFileSync(path, value); await openPath(path); await action('open'); await expect(page.getByTestId('project-status')).toContainText(/Invalid|Unsupported|Malformed|credential/i); await expect(page.getByTestId('angle-sum')).toContainText('270');
  }
  await action('save'); expect(JSON.parse(readFileSync(projectPath, 'utf8')).scene).toEqual(source.scene);
});
test('Save/Discard/Cancel, canceled save-as, failed write and local recovery retain user work', async () => {
  await page.getByTestId('numeric-lon').fill('4'); await page.getByTestId('numeric-lat').fill('21'); await page.getByTestId('numeric-add-point').click(); await expect(page.getByTestId('project-menu')).toContainText('*');
  await confirm(2); await action('new'); await expect(page.locator('[data-object="p4"]')).toBeVisible(); await page.locator('[data-object="t1"]').click(); await expect(page.getByTestId('angle-sum')).toContainText('270'); await expect(page.getByTestId('project-menu')).toContainText('*');
  await stubSaveDialog(app, { canceled: true }); await action('save-as'); await expect(page.getByTestId('project-status')).toContainText('Canceled');
  await stubSaveDialog(app, { canceled: false, filePath: join(directory, 'missing', 'bad.sal.json') }); await action('save-as'); await expect(page.getByTestId('project-status')).toContainText('retained'); await expect(page.getByTestId('angle-sum')).toContainText('270');
  await action('recovery-save'); await expect(page.getByTestId('project-status')).toContainText('Saved');
  await confirm(0); await action('new'); // Save uses the previously authorized project path, despite failed save-as.
  expect(JSON.parse(readFileSync(projectPath, 'utf8')).scene.construction.order).toEqual(['p1', 'p2', 'p3', 'a1', 'a2', 'a3', 't1', 'p4']);
  await action('recovery-open'); await expect(page.getByTestId('angle-sum')).toContainText('270'); await expect(page.getByTestId('project-menu')).toContainText('*');
  await confirm(1); await openPath(projectPath); await action('open');
});
test('coherent native export while playing owns JSON/CSV/report/white science PNG; generate example', async () => {
  await page.locator('[data-example="octant"]').click();
  // Freeze an explicit fixture instant by opening an owned input file, rather than trusting wall-clock startup.
  const doc = JSON.parse(readFileSync(projectPath, 'utf8'));
  doc.scene.observer.utcMs = Date.UTC(2026, 2, 20, 12); doc.scene.gnomon.date = '2026-03-20'; doc.scene.ephemeris.traceSpan = 'off'; doc.scene.lab.stageView = 'sphere';
  doc.scene.playback.window = { startMs: doc.scene.observer.utcMs - 43200000, endMs: doc.scene.observer.utcMs + 43200000 };
  const fixed = join(directory, 'fixed.sal.json'); writeFileSync(fixed, JSON.stringify(doc)); await confirm(1); await openPath(fixed); await action('open');
  await page.getByTestId('playback-toggle').click(); await openPath(directory, 150);
  await action('export'); await expect(page.getByTestId('project-status')).toContainText('Saved');
  const group = readdirSync(directory).find(name => name.startsWith('SAL-')); expect(group).toBeTruthy(); const output = join(directory, group!);
  const files = readdirSync(output).sort(); expect(files).toEqual(['experiment.sal.json', 'measurements.csv', 'report.md', 'view.png']);
  const snapshot = JSON.parse(readFileSync(join(output, files[0]!), 'utf8')), csv = readFileSync(join(output, 'measurements.csv'), 'utf8'), report = readFileSync(join(output, 'report.md'), 'utf8');
  expect(parseProject(JSON.stringify(snapshot)).ok).toBe(true); expect(report).toContain(new Date(snapshot.scene.observer.utcMs).toISOString()); expect(csv).toContain(String(snapshot.scene.observer.utcMs)); expect(report).toContain('1.5707963267948966'); expect(csv).toContain('1.5707963267948966');
  const png = readFileSync(join(output, 'view.png')); const probe = await probePng(page, png, [[5, 5]], { x: 0, y: 0, width: 300, height: 300 }); expect(probe.pixels[0]).toEqual([247, 247, 245, 255]); expect(probe.nonWhiteInRect).toBeGreaterThan(50);
  await page.getByTestId('image-options').click(); await pickOption(page, 'image-scope', 'scientific'); await stubSaveDialog(app, { canceled: false, filePath: join(directory, 'scientific.png') }); await page.getByTestId('save-image').click(); await expect(page.getByTestId('save-status')).toContainText('Saved');
  const standalone = await probePng(page, readFileSync(join(directory, 'scientific.png')), [[5, 5]], { x: 0, y: 0, width: 300, height: 300 }); expect(standalone.width).toBe(probe.width); expect(standalone.height).toBe(probe.height);
  if (process.env['SAL_GENERATE_P11_EXAMPLE'] === '1') { const example = resolve('docs/examples/p11'); mkdirSync(example, { recursive: true }); for (const file of files) copyFileSync(join(output, file), join(example, file)); }
});
test('native close uses unsaved cancel, then allows explicit discard', async () => {
  await page.getByTestId('numeric-add-point').click(); await expect(page.getByTestId('project-menu')).toContainText('*');
  await confirm(2); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close()); await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect(page.getByTestId('project-status')).toHaveText('Canceled');
  await expect.poll(() => page.locator('.app').evaluate(el => (el as HTMLElement).inert)).toBe(false);
  // Flush the renderer's preceding approveClose(false) IPC before requesting a second native close.
  await page.evaluate(() => (window as unknown as { labBridge: { getAppInfo(): Promise<unknown> } }).labBridge.getAppInfo());
  await confirm(1); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.close()); await expect.poll(() => page.isClosed()).toBe(true);
});
