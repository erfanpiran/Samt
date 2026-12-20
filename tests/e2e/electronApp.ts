import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const projectRoot = resolve(__dirname, '../..');

// SAL_E2E_APP_PATH can point at a packaged app.asar to test the packaged layout (resources/app.asar).
export const appPath = process.env['SAL_E2E_APP_PATH'] ? resolve(process.env['SAL_E2E_APP_PATH']) : projectRoot;

export function launchArgs(extra: readonly string[] = []): string[] {
  const args = process.env['SAL_PACKAGED_EXECUTABLE'] ? [] : [appPath];
  // Containers/CI on Linux only: Chromium's sandbox needs privileges there, and there is no GPU.
  if (process.env['SAL_E2E_NO_SANDBOX'] === '1') args.push('--no-sandbox');
  if (process.env['SAL_E2E_SOFTWARE_GL'] === '1') args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist');
  args.push(...extra);
  return args;
}

export async function launchApp(extraArgs: readonly string[] = []): Promise<{ app: ElectronApplication; page: Page }> {
  const executablePath = process.env['SAL_PACKAGED_EXECUTABLE'];
  expect(existsSync(executablePath ?? (process.env['SAL_E2E_APP_PATH'] ? appPath : join(projectRoot, 'out/main/index.js'))), 'run the build/package recipe first').toBe(true);
  // Each app gets a new profile: never read/change the owner's persisted language, display or locations,
  // nor inherit settings changed by a previous test file. Keep profiles in the ignored workspace .tmp.
  const profiles = join(projectRoot, '.tmp', 'electron-e2e');
  mkdirSync(profiles, { recursive: true });
  const userData = mkdtempSync(join(profiles, executablePath ? 'پروفایل-آزمایش-' : 'profile-'));
  const app = await electron.launch({ ...(executablePath ? { executablePath, cwd: resolve(executablePath, '..') } : {}), args: launchArgs([`--user-data-dir=${userData}`, ...extraArgs]), env: { ...process.env, ELECTRON_RENDERER_URL: '' } });
  expect(resolve(await app.evaluate(({ app: instance }) => instance.getPath('userData')))).toBe(resolve(userData));
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible({ timeout: 30_000 });
  const enterBtn = page.getByTestId('launch-enter');
  if (await enterBtn.isVisible().catch(() => false)) {
    await enterBtn.click();
    await expect(page.getByTestId('launch-screen')).toHaveCount(0);
  }
  return { app, page };
}

/** Test cleanup owns an isolated profile. Destroy windows so unsaved-work dialogs do not block teardown.
 * Product close behavior is exercised explicitly by electron-project.spec.ts using BrowserWindow.close(). */
export async function closeApp(app: ElectronApplication): Promise<void> {
  if (app.process().exitCode !== null) return;
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(window => window.destroy()));
  await app.close();
}

/** Replaces the native save dialog in the main process with a fixed answer (the native dialog itself is not automatable). */
export async function stubSaveDialog(app: ElectronApplication, answer: { canceled: boolean; filePath?: string }, delayMs = 0): Promise<void> {
  await app.evaluate(
    ({ dialog }, { answer: stubAnswer, delay }) => {
      dialog.showSaveDialog = (async () => {
        if (delay > 0) await new Promise((resolveDelay) => setTimeout(resolveDelay, delay));
        return stubAnswer;
      }) as unknown as typeof dialog.showSaveDialog;
    },
    { answer, delay: delayMs },
  );
}

export async function contentGeometry(app: ElectronApplication): Promise<{ width: number; height: number; scaleFactor: number }> {
  return app.evaluate(({ BrowserWindow, screen }) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (!window) throw new Error('no window');
    const [width, height] = window.getContentSize();
    return { width: width ?? 0, height: height ?? 0, scaleFactor: screen.getDisplayMatching(window.getBounds()).scaleFactor };
  });
}

export interface PngProbe {
  readonly width: number;
  readonly height: number;
  readonly pixels: readonly (readonly [number, number, number, number])[];
  readonly nonWhiteInRect: number;
}

/** Decodes PNG bytes inside the page (no extra dependency) and samples pixels / counts non-white pixels in a rectangle. */
export async function probePng(
  page: Page,
  png: Buffer,
  points: readonly (readonly [number, number])[],
  rect: { x: number; y: number; width: number; height: number },
): Promise<PngProbe> {
  return page.evaluate(
    async ({ base64, probePoints, probeRect }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('no 2d context');
      context.drawImage(image, 0, 0);
      const pixel = (x: number, y: number): [number, number, number, number] => {
        const data = context.getImageData(x, y, 1, 1).data;
        return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
      };
      const area = context.getImageData(probeRect.x, probeRect.y, probeRect.width, probeRect.height).data;
      let nonWhite = 0;
      for (let i = 0; i < area.length; i += 4) {
        if ((area[i] ?? 255) < 250 || (area[i + 1] ?? 255) < 250 || (area[i + 2] ?? 255) < 250) nonWhite += 1;
      }
      return { width: image.width, height: image.height, pixels: probePoints.map(([x, y]) => pixel(x, y)), nonWhiteInRect: nonWhite };
    },
    { base64: png.toString('base64'), probePoints: points.map(([x, y]): [number, number] => [x, y]), probeRect: rect },
  );
}
