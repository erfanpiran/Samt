import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { MakeTime, SiderealTime } from 'astronomy-engine';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, closeApp } from './electronApp';
import packageJson from '../../package.json';
import { pickOption } from './helpers';

const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];

let app: ElectronApplication;
let page: Page;
const consoleProblems: string[] = [];

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  ({ app, page } = await launchApp());
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') consoleProblems.push(`[${message.type()}] ${message.text()}`);
  });
  page.on('pageerror', (error) => consoleProblems.push(`[pageerror] ${error.message}`));
});

test.afterAll(async () => {
  if (app) await closeApp(app);
});

test('window: title, minimum size, white background, secure web preferences', async () => {
  const info = await app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) throw new Error('no window');
    // getLastWebPreferences exists at runtime but is missing from the typings of this Electron version
    const prefs = (window.webContents as unknown as { getLastWebPreferences(): Record<string, unknown> }).getLastWebPreferences();
    return {
      title: window.getTitle(),
      minimumSize: window.getMinimumSize(),
      size: window.getSize(),
      background: window.getBackgroundColor(),
      alwaysOnTop: window.isAlwaysOnTop(),
      visible: window.isVisible(),
      contextIsolation: prefs.contextIsolation,
      nodeIntegration: prefs.nodeIntegration,
      sandbox: prefs.sandbox,
      webSecurity: prefs.webSecurity,
      webviewTag: prefs.webviewTag,
    };
  });
  expect(info.title).toBe('SAMT — Spherical Astronomy Modeling Toolkit');
  expect(info.minimumSize).toEqual([1000, 640]);
  expect(info.size[0]).toBeGreaterThanOrEqual(1000);
  expect(info.background.toLowerCase()).toBe('#f7f7f5');
  expect(info.visible).toBe(true);
  expect(info.alwaysOnTop).toBe(false); // default off
  expect(info.contextIsolation).toBe(true);
  expect(info.nodeIntegration).toBe(false);
  expect(info.sandbox).toBe(true);
  expect(info.webSecurity).toBe(true);
  expect(info.webviewTag).toBe(false);
});

test('renderer has no Node access and only the narrow typed bridge', async () => {
  const result = await page.evaluate(() => {
    const bridge = (window as unknown as Record<string, unknown>)['labBridge'] as Record<string, unknown> | undefined;
    return {
      require: typeof (window as unknown as Record<string, unknown>)['require'],
      process: typeof (window as unknown as Record<string, unknown>)['process'],
      buffer: typeof (window as unknown as Record<string, unknown>)['Buffer'],
      electron: typeof (window as unknown as Record<string, unknown>)['electron'],
      ipcRenderer: typeof (window as unknown as Record<string, unknown>)['ipcRenderer'],
      bridgeKeys: bridge ? Object.keys(bridge).sort() : null,
      bridgeFrozen: bridge ? Object.isFrozen(bridge) : null,
    };
  });
  expect(result.require).toBe('undefined');
  expect(result.process).toBe('undefined');
  expect(result.buffer).toBe('undefined');
  expect(result.electron).toBe('undefined');
  expect(result.ipcRenderer).toBe('undefined');
  expect(result.bridgeKeys).toEqual(['approveClose', 'getAlwaysOnTop', 'getAppInfo', 'log', 'onCloseRequested', 'openExternal', 'project', 'saveCsv', 'saveSceneImage', 'saveWindowImage', 'setAlwaysOnTop', 'setAppearance', 'stellarium']);
  expect(result.bridgeFrozen).toBe(true);
});

test('bridge reports app info; runtime shows in the inspector', async () => {
  const appInfo = await page.evaluate(() => (window as unknown as { labBridge: { getAppInfo(): Promise<Record<string, unknown>> } }).labBridge.getAppInfo());
  expect(appInfo['name']).toBe('SAMT');
  expect(appInfo['version']).toBe(packageJson.version);
  expect(String(appInfo['electron'])).toMatch(/^44\./);
  await expect(page.getByTestId('readout-runtime')).toContainText('Electron 44');
});

test('always-on-top is user controlled, starts off, and is separate from the sphere', async () => {
  await page.getByTestId('workspace-open').click();
  const toggle = page.getByRole('switch');
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isAlwaysOnTop())).toBe(true);
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible(); // sphere visibility is unaffected
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.getByTestId('workspace-close').click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isAlwaysOnTop())).toBe(false);
});

test('bridge arguments are validated and coerced in the main process', async () => {
  // A non-boolean must never turn into a truthy state: the preload coerces strictly, main validates again.
  const applied = await page.evaluate(() =>
    (window as unknown as { labBridge: { setAlwaysOnTop(v: unknown): Promise<boolean> } }).labBridge.setAlwaysOnTop('yes'),
  );
  expect(applied).toBe(false);
});

test('navigation and new windows are blocked', async () => {
  // Emit will-navigate to the registered handlers and check that the default action is cancelled.
  const prevented = await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
    if (!contents) throw new Error('no window');
    let wasPrevented = false;
    contents.emit('will-navigate', { preventDefault: () => (wasPrevented = true) }, 'https://example.com/');
    return wasPrevented;
  });
  expect(prevented).toBe(true);
  const opened = await page.evaluate(() => window.open('https://example.com/') === null);
  expect(opened).toBe(true);
  expect(app.windows()).toHaveLength(1);
});

test('production CSP is strict and the scene renders on a white canvas area', async () => {
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("script-src 'self'");
  expect(csp).not.toContain('unsafe-eval');
  expect(csp).not.toContain('unsafe-inline');
  expect(csp).toContain("connect-src 'none'");
  const info = await page.evaluate(() => (window as unknown as { __SAL_DEBUG__?: unknown }).__SAL_DEBUG__);
  expect(info).toBeUndefined(); // debug hook is off without ?debug
});

test('log file is written, sanitized, and renderer messages arrive', async () => {
  await page.evaluate(() =>
    (window as unknown as { labBridge: { log(l: string, m: string): void } }).labBridge.log('info', 'e2e-log-check token=supersecret123 path ' + ['C:', 'Users', 'example', 'x'].join('\\\\')),
  );
  const userData = await app.evaluate(({ app: electronApp }) => electronApp.getPath('userData'));
  const logFile = join(userData, 'logs', 'app.log');
  await expect.poll(() => existsSync(logFile)).toBe(true);
  await expect.poll(() => readFileSync(logFile, 'utf8')).toContain('e2e-log-check');
  const text = readFileSync(logFile, 'utf8');
  expect(text).toContain(`[main] started v${packageJson.version}`);
  expect(text).not.toContain('supersecret123');
});

test('language switch works inside Electron', async () => {
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await page.getByRole('button', { name: 'فارسی' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('construction tools work inside Electron (octant example, undo shortcut)', async () => {
  await page.locator('[data-example="octant"]').click();
  await expect(page.getByTestId('angle-sum')).toHaveText('270.000000°');
  await expect(page.locator('.cpoint')).toHaveCount(3);
  await page.locator('[data-object="p1"]').click();
  await page.getByTestId('delete').click();
  await expect(page.locator('.cpoint')).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.cpoint')).toHaveCount(3);
});

test('astronomy provider is bundled and runs offline inside Electron (P04 time/observer controls)', async () => {
  const requests: string[] = [];
  const onRequest = (request: { url(): string }): void => {
    requests.push(request.url());
  };
  page.on('request', onRequest);
  await page.getByTestId('time-utc').fill('2025-03-20 18:30:00');
  await page.getByTestId('time-utc-apply').click();
  await pickOption(page, 'observer-preset', 'tehran');
  // Same instant/site computed in this Node process with the installed package: the bundled copy must agree.
  const gast = SiderealTime(MakeTime(new Date(Date.UTC(2025, 2, 20, 18, 30))));
  const lastHours = (((gast * 15 + 51.389) % 360) + 360) % 360 / 15;
  const tenths = Math.round(lastHours * 36000);
  const hms = `${String(Math.floor(tenths / 36000)).padStart(2, '0')}:${String(Math.floor((tenths % 36000) / 600)).padStart(2, '0')}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
  await expect(page.getByTestId('time-lst')).toHaveText(hms);
  await expect(page.getByTestId('time-local')).toHaveValue('2025-03-20 22:00:00');
  await expect(page.getByTestId('readout-provider')).toHaveText('astronomy-engine 2.1.19');
  page.off('request', onRequest);
  expect(requests.filter((url) => !url.startsWith('file:') && !url.startsWith('data:') && !url.startsWith('devtools:'))).toEqual([]);
});

test('P05 inside Electron: Asia/Tehran civil time (incl. 2021 DST) from Electron’s ICU, Sun/Moon and playback steps', async () => {
  await pickOption(page, 'time-zone', 'Asia/Tehran');
  await page.getByTestId('time-local').fill('2021-07-01 12:00');
  await page.getByTestId('time-local-apply').click();
  await expect(page.getByTestId('time-utc')).toHaveValue('2021-07-01 07:30:00');
  await expect(page.getByTestId('time-offset')).toHaveText('+04:30');
  await page.getByTestId('time-local').fill('2021-03-22 00:30');
  await page.getByTestId('time-local-apply').click();
  await expect(page.getByTestId('time-status')).toBeVisible(); // nonexistent local time is reported
  await page.getByTestId('time-utc').fill('2025-03-20 09:00:00');
  await page.getByTestId('time-utc-apply').click();
  await expect(page.getByTestId('time-local')).toHaveValue('2025-03-20 12:30:00');
  await expect(page.getByTestId('time-offset')).toHaveText('+03:30');
  await expect(page.locator('.body-marker--sun')).toHaveCount(1);
  await expect(page.locator('.body-marker--moon')).toHaveCount(1);
  await expect(page.getByTestId('body-sun-horizon')).toBeVisible();
  await pickOption(page, 'playback-step', 'hour');
  await page.getByTestId('playback-step-forward').click();
  await expect(page.getByTestId('time-utc')).toHaveValue('2025-03-20 10:00:00');
});

test('P06 inside Electron: the bundled Earth map loads offline and a map click sets the observer', async () => {
  await page.getByTestId('view-map').click();
  await expect(page.locator('.earthmap__land')).toHaveAttribute('d', /^M/);
  const target = await page.evaluate(() => {
    const svg = document.querySelector<SVGSVGElement>('[data-testid="earth-map-svg"]')!;
    const p = new DOMPoint(18.4, 33.9).matrixTransform(svg.getScreenCTM()!); // 33.9° S, 18.4° E
    return { x: p.x, y: p.y };
  });
  await page.mouse.click(target.x, target.y);
  await expect.poll(async () => Number(await page.getByTestId('observer-lat').inputValue())).toBeLessThan(-32);
  await expect(page.getByTestId('sphere-viewport')).toBeVisible();
  await page.getByTestId('view-sphere').click();
});

test('P07 inside Electron: observer view with two WebGL views, cardinal pointing and FOV readout', async () => {
  await page.getByTestId('view-observer').click();
  // Earlier P03 example loading now sets the preset's camera coherently.
  await pickOption(page, 'sky-fov-axis', 'horizontal');
  await page.getByTestId('sky-fov').fill('90');
  await expect(page.locator('canvas.observer-canvas')).toBeVisible();
  await expect(page.getByTestId('sphere-viewport')).toBeVisible();
  await page.locator('[data-cardinal="north"]').click();
  await expect(page.getByTestId('sky-az')).toHaveValue('0.00');
  await expect(page.getByTestId('sky-alt')).toHaveValue('0.00');
  await expect(page.locator('.fp-label[data-label="north"]')).toBeVisible();
  await expect(page.getByTestId('sky-fov-readout')).toContainText('90.00°');
  await page.getByTestId('view-sphere').click();
  await expect(page.locator('canvas.observer-canvas')).toHaveCount(0);
});

test('no console errors or warnings during the session', async () => {
  expect(consoleProblems).toEqual([]);
});

test('screenshot for the record', async () => {
  test.skip(!SCREENSHOT_DIR, 'set SAL_SCREENSHOT_DIR to capture screenshots');
  const dir = SCREENSHOT_DIR ?? '';
  mkdirSync(dir, { recursive: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(dir, 'p01-electron-fa.png') });
});
