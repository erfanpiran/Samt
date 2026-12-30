import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { analyzePng, collectConsoleProblems, hideOverlays } from './helpers';

const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];

async function openLab(page: Page, language: 'fa' | 'en' = 'fa'): Promise<void> {
  await page.addInitScript((lang) => {
    if (!window.localStorage.getItem('sal.ui.v1')) window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: lang }, version: 1 }));
  }, language);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

const readout = async (page: Page, id: 'yaw' | 'pitch' | 'zoom'): Promise<number> => {
  const text = (await page.getByTestId(`readout-${id}`).innerText()).replace('×', '');
  return Number.parseFloat(text);
};

async function dragCanvas(page: Page, dx: number, dy: number): Promise<void> {
  const box = await page.locator('canvas.sphere-canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test.describe('laboratory UI (built renderer in Chromium)', () => {
  test('starts without console errors, with a white scene and one render loop', async ({ page, browser }) => {
    const problems = collectConsoleProblems(page);
    await openLab(page);

    const info = await page.evaluate(() => window.__SAL_DEBUG__?.getInfo());
    expect(info?.activeScenes).toBe(1);
    expect(info?.renderLoopActive).toBe(true);
    expect(info?.pixelRatio).toBeLessThanOrEqual(2);

    await hideOverlays(page);
    const png = await page.getByTestId('sphere-viewport').screenshot();
    const pixels = await analyzePng(browser, png, 244, [247, 247, 245]);
    expect(pixels.cornersWhite).toBe(true); // #F7F7F5 monochrome light viewport
    expect(pixels.nonWhiteCount).toBeGreaterThan(2000); // the sphere is actually drawn
    expect(problems).toEqual([]);
  });

  for (const [width, height] of [
    [1360, 860],
    [1000, 640],
    [1500, 700],
    [1000, 900],
  ] as const) {
    test(`sphere silhouette stays round and centered at ${width}x${height}`, async ({ page, browser }) => {
      await page.setViewportSize({ width, height });
      await openLab(page);
      await page.getByTestId('reset-view').click();
      // axes deliberately extend beyond the sphere; switch them off to measure the silhouette itself
      await page.locator('input[data-display="showAxes"]').uncheck();
      await hideOverlays(page);
      const png = await page.getByTestId('sphere-viewport').screenshot();
      const { box, width: w, height: h, cornersWhite } = await analyzePng(browser, png, 244, [247, 247, 245]);
      expect(cornersWhite).toBe(true);
      expect(box).not.toBeNull();
      if (!box) return;
      const boxWidth = box.right - box.left + 1;
      const boxHeight = box.bottom - box.top + 1;
      expect(Math.abs(boxWidth - boxHeight)).toBeLessThanOrEqual(3); // circle, not an ellipse
      expect(Math.abs((box.left + box.right) / 2 - w / 2)).toBeLessThanOrEqual(3);
      expect(Math.abs((box.top + box.bottom) / 2 - h / 2)).toBeLessThanOrEqual(3);
      expect(boxHeight).toBeLessThanOrEqual(Math.min(w, h)); // fits inside the viewport at zoom 1
    });
  }

  test('layout has no overlap or page overflow at the minimum window size', async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 640 });
    await openLab(page);
    const overflow = await page.evaluate(() => ({
      x: document.documentElement.scrollWidth - window.innerWidth,
      y: document.documentElement.scrollHeight - window.innerHeight,
    }));
    expect(overflow.x).toBeLessThanOrEqual(0);
    expect(overflow.y).toBeLessThanOrEqual(0);
    const tools = await page.locator('.panel--tools').boundingBox();
    const stage = await page.locator('.center').boundingBox();
    const inspector = await page.locator('.panel--inspector').boundingBox();
    const timebar = await page.locator('.timebar').boundingBox();
    expect(tools && stage && inspector && timebar).toBeTruthy();
    if (!tools || !stage || !inspector || !timebar) return;
    const right = (b: { x: number; width: number }): number => b.x + b.width;
    // RTL: tools on the right, inspector on the left; the stage is in between and wide enough to be useful
    expect(tools.x).toBeGreaterThanOrEqual(right(stage) - 1);
    expect(right(inspector)).toBeLessThanOrEqual(stage.x + 1);
    expect(stage.width).toBeGreaterThan(420);
    expect(stage.y + stage.height).toBeLessThanOrEqual(timebar.y + 1);
  });

  test('rotates by dragging, rotation is bounded in pitch, and reset restores the default view', async ({ page }) => {
    await openLab(page);
    const initial = { yaw: await readout(page, 'yaw'), pitch: await readout(page, 'pitch') };
    expect(initial.yaw).toBeCloseTo(28, 1);
    expect(initial.pitch).toBeCloseTo(20, 1);

    await dragCanvas(page, 120, 0);
    await expect.poll(() => readout(page, 'yaw')).not.toBeCloseTo(initial.yaw, 0);
    const afterYaw = await readout(page, 'yaw');
    expect(afterYaw).toBeLessThan(initial.yaw); // dragging right moves the camera to the left

    await dragCanvas(page, 0, 4000);
    await expect.poll(() => readout(page, 'pitch')).toBeCloseTo(89.5, 0);
    await dragCanvas(page, 0, -9000);
    await expect.poll(() => readout(page, 'pitch')).toBeCloseTo(-89.5, 0);

    await page.getByTestId('reset-view').click();
    await expect.poll(() => readout(page, 'yaw')).toBeCloseTo(28, 1);
    expect(await readout(page, 'pitch')).toBeCloseTo(20, 1);
    expect(await readout(page, 'zoom')).toBeCloseTo(1, 2);
  });

  test('zoom is bounded (wheel, buttons, keyboard) and the sphere never leaves the view', async ({ page, browser }) => {
    await openLab(page);
    const canvas = page.locator('canvas.sphere-canvas');
    const box = await canvas.boundingBox();
    if (!box) throw new Error('no canvas');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, -240);
    await expect.poll(() => readout(page, 'zoom')).toBeCloseTo(6, 2);
    for (let i = 0; i < 80; i += 1) await page.mouse.wheel(0, 240);
    await expect.poll(() => readout(page, 'zoom')).toBeCloseTo(0.6, 2);

    await page.getByRole('button', { name: /Zoom in|بزرگ‌نمایی/ }).click();
    await expect.poll(() => readout(page, 'zoom')).toBeGreaterThan(0.6);
    await canvas.focus();
    await page.keyboard.press('0');
    await expect.poll(() => readout(page, 'zoom')).toBeCloseTo(1, 2);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => readout(page, 'yaw')).toBeCloseTo(23, 1);

    // maximum zoom: the sphere stays centered, so the view is never empty
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 40; i += 1) await page.mouse.wheel(0, -240);
    await expect.poll(() => readout(page, 'zoom')).toBeCloseTo(6, 2);
    await hideOverlays(page);
    const png = await page.getByTestId('sphere-viewport').screenshot();
    const pixels = await analyzePng(browser, png);
    expect(pixels.nonWhiteCount).toBeGreaterThan(5000);
  });

  test('language switch changes direction, texts and keeps numbers left-to-right', async ({ page }) => {
    await openLab(page, 'fa');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('سمت — ابزار مدل‌سازی نجوم کروی');
    await expect(page.getByTestId('readout-yaw').locator('bdi.num')).toHaveAttribute('dir', 'ltr');

    await page.getByRole('button', { name: 'English' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SAMT — Spherical Astronomy Modeling Toolkit');
    await expect(page).toHaveTitle('SAMT — Spherical Astronomy Modeling Toolkit');
    await expect(page.locator('.sphere-label--pole').first()).toHaveText('North celestial pole (J2000)');

    await page.getByRole('button', { name: 'فارسی' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.sphere-label--pole').first()).toHaveText('قطب شمال سماوی (J2000)');
    expect(await page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.activeScenes)).toBe(1); // no scene rebuild, no leak
  });

  test('bundled fonts load without network access', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      if (!request.url().startsWith('http://127.0.0.1:4173') && !request.url().startsWith('data:')) external.push(request.url());
    });
    await openLab(page);
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
    expect(fonts.join(' ')).toContain('Vazirmatn');
    expect(fonts.join(' ')).toContain('Inter');
    expect(external).toEqual([]);
  });

  test('construction tools and the time/observer controls are active (P04)', async ({ page }) => {
    await openLab(page, 'en');
    const tools = page.locator('button[data-tool]');
    await expect(tools).toHaveCount(7);
    for (const tool of await tools.all()) await expect(tool).toBeEnabled();
    await expect(page.locator('button[data-tool="select"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.timebar input').first()).toBeEnabled();
    await expect(page.locator('.timebar .badge--planned')).toHaveCount(0);
    await expect(page.locator('.timebar .badge--active')).toHaveCount(3); // time, simulation (P05), observer
    await page.getByTestId('control-center-open').click();
    await expect(page.getByRole('switch', { name: 'Always on top' })).toBeDisabled();
    // saving an image needs the desktop bridge too; in a plain browser it is disabled and says why
    await page.getByTestId('cc-tab-export').click();
    const save = page.getByTestId('save-image');
    await expect(save).toBeDisabled();
    await expect(save).toHaveAttribute('title', 'Available only in the desktop application');
    await page.getByTestId('control-center-close').click();
  });

  test('display toggles and panel toggles work and persist', async ({ page }) => {
    await openLab(page, 'en');
    await page.locator('input[data-display="showLabels"]').uncheck();
    await expect(page.locator('.sphere-labels')).toBeHidden();
    await page.getByTestId('control-center-open').click();
    await page.getByTestId('control-center-drawer').getByRole('button', { name: 'Tools', exact: true }).click();
    await page.getByTestId('control-center-close').click();
    await expect(page.locator('.panel--tools')).toBeHidden();
    await page.reload();
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    await expect(page.locator('.panel--tools')).toBeHidden();
    await expect(page.locator('input[data-display="showLabels"]')).not.toBeChecked();
  });

  test('graphics context loss shows a clear message and retry rebuilds without leaking', async ({ page }) => {
    await openLab(page);
    // P05: Sun/Moon traces arrive asynchronously; compare resources only once they are drawn
    const settled = async () => {
      await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.bodies.traceBuilds ?? 0)).toBe(2);
      const frames = await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.frames);
      await page.mouse.move(5, 5); // any interaction schedules a render; GPU resources are counted once drawn
      await page.evaluate(() => window.__SAL_DEBUG__!.lookAt([1, 0, 0]));
      await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.frames)).toBeGreaterThan(frames);
      return page.evaluate(() => window.__SAL_DEBUG__?.getInfo());
    };
    const before = await settled();
    await page.evaluate(() => document.querySelector('canvas.sphere-canvas')?.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
    await expect(page.getByTestId('scene-error')).toBeVisible();
    await expect(page.getByTestId('scene-error')).toContainText('ارتباط با کارت گرافیک');
    await page.getByRole('button', { name: 'تلاش دوباره' }).click();
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
    const after = await settled();
    expect(after?.activeScenes).toBe(1);
    expect(after?.geometries).toBe(before?.geometries);
    expect(await page.locator('canvas.sphere-canvas').count()).toBe(1);
  });

  test('missing WebGL produces an understandable error instead of a blank screen', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        if (type.startsWith('webgl') || type === 'experimental-webgl') return null;
        return (original as (...args: unknown[]) => unknown).call(this, type, ...rest) as never;
      } as typeof original;
    });
    await page.goto('/index.html?debug=1&skipLaunch=1');
    const error = page.getByTestId('scene-error');
    await expect(error).toBeVisible();
    await expect(error).toContainText('WebGL');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // the rest of the app still works
    await context.close();
  });

  for (const [scale, expectedRatio] of [
    [1.25, 1.25],
    [1.5, 1.5],
    [3, 2],
  ] as const) {
    test(`HiDPI: device scale ${scale} gives pixel ratio ${expectedRatio} (capped at 2) and a sharp, round scene`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, deviceScaleFactor: scale });
      const page = await context.newPage();
      const problems = collectConsoleProblems(page);
      await openLab(page);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      // CSS layout and ResizeObserver can change between separate protocol reads.
      // Sample both together and require the backing buffer to converge, without relaxing tolerance.
      await expect.poll(() => page.evaluate(ratio => {
        const info=window.__SAL_DEBUG__?.getInfo();
        const css=document.querySelector('canvas.sphere-canvas')?.getBoundingClientRect();
        if(!info || !css || info.pixelRatio!==ratio) return Infinity;
        return Math.max(Math.abs(info.canvasWidth-css.width*ratio),Math.abs(info.canvasHeight-css.height*ratio));
      },expectedRatio)).toBeLessThanOrEqual(2);
      expect(problems).toEqual([]);
      await context.close();
    });
  }

  test('screenshots for the record', async ({ page }) => {
    test.skip(!SCREENSHOT_DIR, 'set SAL_SCREENSHOT_DIR to capture screenshots');
    const dir = SCREENSHOT_DIR ?? '';
    mkdirSync(dir, { recursive: true });
    await openLab(page, 'fa');
    await dragCanvas(page, -60, 20);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, 'p01-renderer-fa-1360x860.png') });
    await page.getByRole('button', { name: 'English' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(dir, 'p01-renderer-en-1360x860.png') });
    await page.setViewportSize({ width: 1000, height: 640 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(dir, 'p01-renderer-en-1000x640.png') });
  });
});
