import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { contentGeometry, launchApp, closeApp, probePng, stubSaveDialog } from './electronApp';
import { pickOption } from './helpers';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];

let app: ElectronApplication;
let page: Page;
let outDir: string;
const consoleProblems: string[] = [];

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  ({ app, page } = await launchApp());
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => consoleProblems.push(`[pageerror] ${error.message}`));
  outDir = mkdtempSync(join(tmpdir(), 'sal-save-image-'));
});

test.afterAll(async () => {
  if (app) await closeApp(app);
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

const status = () => page.getByTestId('save-status');

async function layoutRects(): Promise<{ viewport: DOMRect; timebar: DOMRect }> {
  return page.evaluate(() => {
    const viewport = document.querySelector('.stage__viewport')?.getBoundingClientRect();
    const timebar = document.querySelector('.timebar')?.getBoundingClientRect();
    if (!viewport || !timebar) throw new Error('layout elements missing');
    return { viewport: viewport.toJSON() as DOMRect, timebar: timebar.toJSON() as DOMRect };
  });
}

test('the button is enabled in the desktop app and explains what is captured', async () => {
  const button = page.getByTestId('save-image');
  await expect(button).toBeEnabled();
  await expect(button).toHaveText('ذخیرهٔ تصویر برنامه');
  const help = (await button.getAttribute('title')) ?? '';
  expect(help).toContain('PNG');
  expect(help).toContain('نوار عنوان');
});

test('saves this window (sphere + panels) as a PNG in device pixels with the white background intact', async () => {
  const target = join(outDir, 'full.png');
  await stubSaveDialog(app, { canceled: false, filePath: target });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('ذخیره شد: full.png');
  expect(existsSync(target)).toBe(true);

  const png = readFileSync(target);
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);

  const geometry = await contentGeometry(app);
  const { viewport, timebar } = await layoutRects();
  const scale = geometry.scaleFactor;
  const probe = await probePng(
    page,
    png,
    [
      [Math.round((viewport.right - 8) * scale), Math.round((viewport.bottom - 8) * scale)], // empty white area of the sphere viewport
      [Math.round(6 * scale), Math.round(6 * scale)], // header (white)
      [Math.round(6 * scale), Math.round((timebar.top + 6) * scale)], // time bar background (light grey-blue, i.e. panels are included)
    ],
    {
      x: Math.round(viewport.left * scale),
      y: Math.round(viewport.top * scale),
      width: Math.round(viewport.width * scale),
      height: Math.round(viewport.height * scale),
    },
  );
  // size = window content size x display scale factor
  expect(Math.abs(probe.width - geometry.width * scale)).toBeLessThanOrEqual(2);
  expect(Math.abs(probe.height - geometry.height * scale)).toBeLessThanOrEqual(2);
  // white scene background is preserved and opaque
  expect(probe.pixels[0]).toEqual([247, 247, 245, 255]);
  expect(probe.pixels[1]).toEqual([247, 247, 245, 255]);
  // panels are part of the image (the time bar is not white)
  expect(probe.pixels[2]?.[3]).toBe(255);
  expect(probe.pixels[2]?.slice(0, 3)).not.toEqual([247, 247, 245]);
  // the WebGL sphere was captured (not a blank area)
  expect(probe.nonWhiteInRect).toBeGreaterThan(5000);
  // no temporary files left behind
  expect(readdirSync(outDir).filter((name) => name.endsWith('.tmp'))).toEqual([]);

  if (SCREENSHOT_DIR) {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    writeFileSync(join(SCREENSHOT_DIR, 'p01a-save-app-image-output.png'), png);
  }
});

test('a file name without extension gets .png', async () => {
  await stubSaveDialog(app, { canceled: false, filePath: join(outDir, 'noext') });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('noext.png');
  expect(existsSync(join(outDir, 'noext.png'))).toBe(true);
  expect(existsSync(join(outDir, 'noext'))).toBe(false);
});

test('canceling the dialog writes nothing and says so', async () => {
  const before = readdirSync(outDir).length;
  await stubSaveDialog(app, { canceled: true });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('ذخیره لغو شد');
  expect(readdirSync(outDir).length).toBe(before);
});

test('a failing write is reported clearly, leaves no temporary file, and the app keeps working', async () => {
  const missing = join(outDir, 'does-not-exist', 'x.png');
  await stubSaveDialog(app, { canceled: false, filePath: missing });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('ذخیره نشد');
  await expect(status()).toContainText('پوشه پیدا نشد');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  expect(readdirSync(outDir).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  // and a later save works
  await stubSaveDialog(app, { canceled: false, filePath: join(outDir, 'after-failure.png') });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('after-failure.png');
});

test('the English UI shows English messages', async () => {
  await page.getByRole('button', { name: 'English' }).click();
  await stubSaveDialog(app, { canceled: true });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('Saving was canceled.');
  await page.getByRole('button', { name: 'فارسی' }).click();
});

test('saving works while "keep window on top" is on, and the capture is not affected by it', async () => {
  await page.getByTestId('workspace-open').click();
  const toggle = page.getByRole('switch');
  // The controlled checkbox updates after the asynchronous main-process reply.
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isAlwaysOnTop())).toBe(true);
  await page.getByTestId('workspace-close').click();
  await stubSaveDialog(app, { canceled: false, filePath: join(outDir, 'on-top.png') });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('on-top.png');
  await page.getByTestId('workspace-open').click();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isAlwaysOnTop())).toBe(false);
  await page.getByTestId('workspace-close').click();
  expect(readFileSync(join(outDir, 'on-top.png')).subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
});

test('IPC: concurrent requests are serialized (second gets "busy"), and bad arguments are rejected', async () => {
  await stubSaveDialog(app, { canceled: false, filePath: join(outDir, 'busy.png') }, 600);
  const results = await page.evaluate(async () => {
    const bridge = (window as unknown as { labBridge: { saveWindowImage(language: string): Promise<{ status: string }> } }).labBridge;
    const first = bridge.saveWindowImage('en');
    const second = bridge.saveWindowImage('en');
    return Promise.all([first, second]);
  });
  expect(results.map((result) => result.status).sort()).toEqual(['busy', 'saved']);

  const rejected = await page.evaluate(async () => {
    const bridge = (window as unknown as { labBridge: { saveWindowImage(language: unknown): Promise<unknown> } }).labBridge;
    const outcomes: string[] = [];
    for (const bad of ['de', 42, null, undefined, { language: 'en' }]) {
      try {
        await bridge.saveWindowImage(bad);
        outcomes.push('accepted');
      } catch {
        outcomes.push('rejected');
      }
    }
    return outcomes;
  });
  expect(rejected).toEqual(['rejected', 'rejected', 'rejected', 'rejected', 'rejected']);
});

test('P07: the observer view (first-person + sphere inset) is captured by the same save workflow', async () => {
  await page.getByTestId('view-observer').click();
  await expect(page.locator('canvas.observer-canvas')).toBeVisible();
  await page.locator('[data-cardinal="south"]').click();
  await expect(page.locator('.fp-label[data-label="south"]')).toBeVisible(); // placed by the first rendered frame
  const rects = await page.evaluate(() => {
    const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().toJSON() as DOMRect;
    return { fp: r('.observer-view'), inset: r('.stage__viewport') };
  });
  const target = join(outDir, 'observer.png');
  await stubSaveDialog(app, { canceled: false, filePath: target });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('observer.png');
  const png = readFileSync(target);
  const scale = (await contentGeometry(app)).scaleFactor;
  const rect = (r: DOMRect) => ({ x: Math.round(r.left * scale), y: Math.round(r.top * scale), width: Math.round(r.width * scale), height: Math.round(r.height * scale) });
  // the first-person view (horizon, ground, grid) and the sphere inset are both in the image
  const fp = await probePng(page, png, [], rect(rects.fp));
  expect(fp.nonWhiteInRect).toBeGreaterThan(5000);
  const inset = await probePng(page, png, [], rect(rects.inset));
  expect(inset.nonWhiteInRect).toBeGreaterThan(5000);
  if (SCREENSHOT_DIR) {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    writeFileSync(join(SCREENSHOT_DIR, 'p07-electron-save-observer-view.png'), png);
  }
  await page.getByTestId('view-sphere').click();
  await expect(page.locator('canvas.observer-canvas')).toHaveCount(0);
});

test('P08: ground experiment and sphere inset are captured coherently', async () => {
  await page.getByTestId('view-gnomon').click();
  await expect(page.getByTestId('gnomon-svg')).toBeVisible();
  await pickOption(page, 'gnomon-demo', 'east');
  await expect(page.getByTestId('gnomon-tip')).toBeVisible();
  await page.getByTestId('gnomon-panel').evaluate((panel) => { panel.scrollTop = 0; });
  const rects = await page.evaluate(() => {
    const r = (selector: string) => document.querySelector(selector)!.getBoundingClientRect().toJSON() as DOMRect;
    return { ground: r('.gnomon-ground'), inset: r('.stage__viewport') };
  });
  const target = join(outDir, 'gnomon.png');
  await stubSaveDialog(app, { canceled: false, filePath: target });
  await page.getByTestId('save-image').click();
  await expect(status()).toContainText('gnomon.png');
  const png = readFileSync(target), scale = (await contentGeometry(app)).scaleFactor;
  const rect = (r: DOMRect) => ({ x: Math.round(r.left * scale), y: Math.round(r.top * scale), width: Math.round(r.width * scale), height: Math.round(r.height * scale) });
  const ground = await probePng(page, png, [[Math.round((rects.ground.left + 2) * scale), Math.round((rects.ground.top + 2) * scale)]], rect(rects.ground));
  expect(ground.pixels[0]).toEqual([247, 247, 245, 255]);
  expect(ground.nonWhiteInRect).toBeGreaterThan(500);
  expect((await probePng(page, png, [], rect(rects.inset))).nonWhiteInRect).toBeGreaterThan(1000);
  if (SCREENSHOT_DIR) { mkdirSync(SCREENSHOT_DIR, { recursive: true }); writeFileSync(join(SCREENSHOT_DIR, 'p08-electron-save-gnomon.png'), png); }
  await page.getByTestId('view-sphere').click();
});

test('P09: worker analemma and permanent sphere are captured by the existing bridge', async () => {
  await pickOption(page, 'preset-select', 'analemma-tehran-2022'); await page.getByTestId('preset-load').click();
  await expect(page.getByTestId('analemma-svg')).toBeVisible(); await page.getByTestId('analemma-svg').scrollIntoViewIfNeeded();
  const rects = await page.evaluate(() => ({ chart: document.querySelector('[data-testid="analemma-svg"]')!.getBoundingClientRect().toJSON() as DOMRect, inset: document.querySelector('.stage__viewport')!.getBoundingClientRect().toJSON() as DOMRect }));
  const target = join(outDir, 'analemma.png'); await stubSaveDialog(app, { canceled: false, filePath: target }); await page.getByTestId('save-image').click(); await expect(status()).toContainText('analemma.png');
  const png = readFileSync(target), scale = (await contentGeometry(app)).scaleFactor;
  const rect = (r: DOMRect) => ({ x: Math.round(r.left * scale), y: Math.round(r.top * scale), width: Math.round(r.width * scale), height: Math.round(r.height * scale) });
  expect((await probePng(page, png, [], rect(rects.chart))).nonWhiteInRect).toBeGreaterThan(200);
  expect((await probePng(page, png, [], rect(rects.inset))).nonWhiteInRect).toBeGreaterThan(1000);
  if (SCREENSHOT_DIR) { mkdirSync(SCREENSHOT_DIR, { recursive: true }); writeFileSync(join(SCREENSHOT_DIR, 'p09-electron-save-analemma.png'), png); }
  await page.getByTestId('preset-restore').click(); await page.getByTestId('view-sphere').click();
});

test('P10: real eclipse worker, local contacts and physical diagrams save with the sphere on white', async () => {
  await pickOption(page, 'preset-select', 'solar-2024-nasa-peak'); await page.getByTestId('preset-load').click();
  await expect(page.getByTestId('eclipse-local-classification')).toContainText('کامل'); await page.getByTestId('eclipse-go-maximum').click(); await page.getByTestId('eclipse-disks').scrollIntoViewIfNeeded();
  const rects = await page.evaluate(() => ({ chart: document.querySelector('[data-testid="eclipse-disks"]')!.getBoundingClientRect().toJSON() as DOMRect, inset: document.querySelector('.stage__viewport')!.getBoundingClientRect().toJSON() as DOMRect }));
  const target = join(outDir, 'eclipse.png'); await stubSaveDialog(app, { canceled: false, filePath: target }); await page.getByTestId('save-image').click(); await expect(status()).toContainText('eclipse.png');
  const png = readFileSync(target), scale = (await contentGeometry(app)).scaleFactor;
  const rect = (r: DOMRect) => ({ x: Math.round(r.left * scale), y: Math.round(r.top * scale), width: Math.round(r.width * scale), height: Math.round(r.height * scale) });
  expect((await probePng(page, png, [[Math.round((rects.chart.left + 2) * scale), Math.round((rects.chart.top + 2) * scale)]], rect(rects.chart))).pixels[0]).toEqual([247,247,245,255]);
  expect((await probePng(page, png, [], rect(rects.chart))).nonWhiteInRect).toBeGreaterThan(200);
  expect((await probePng(page, png, [], rect(rects.inset))).nonWhiteInRect).toBeGreaterThan(1000);
  if (SCREENSHOT_DIR) { mkdirSync(SCREENSHOT_DIR, { recursive: true }); writeFileSync(join(SCREENSHOT_DIR, 'p10-electron-save-eclipse.png'), png); }
  await page.getByTestId('preset-restore').click(); await page.getByTestId('view-sphere').click();
});

test('the renderer still has no Node, filesystem or capture access', async () => {
  const result = await page.evaluate(() => ({
    require: typeof (window as unknown as Record<string, unknown>)['require'],
    process: typeof (window as unknown as Record<string, unknown>)['process'],
    keys: Object.keys((window as unknown as { labBridge: object }).labBridge).sort(),
  }));
  expect(result.require).toBe('undefined');
  expect(result.process).toBe('undefined');
  expect(result.keys).toEqual(['approveClose', 'getAlwaysOnTop', 'getAppInfo', 'log', 'onCloseRequested', 'openExternal', 'project', 'saveCsv', 'saveSceneImage', 'saveWindowImage', 'setAlwaysOnTop', 'setAppearance', 'stellarium']);
});

test('no console errors or warnings', async () => {
  expect(consoleProblems).toEqual([]);
});
