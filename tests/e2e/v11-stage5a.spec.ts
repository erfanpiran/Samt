import { expect, test, type Page } from '@playwright/test';

async function openApp(page: Page, opts: { lang?: 'en' | 'fa'; width?: number; height?: number; mockBridge?: boolean } = {}) {
  const { lang = 'en', width = 1440, height = 900, mockBridge = true } = opts;
  await page.setViewportSize({ width, height });
  if (mockBridge) {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).labBridge = {
        getAppInfo: async () => ({ name: 'SAMT', version: '1.1.0', electron: '44.5.1', chrome: '132.0.0', platform: 'win32', packaged: false }),
        getAlwaysOnTop: async () => false,
        setAlwaysOnTop: async (v: boolean) => v,
        project: async () => ({ status: 'canceled' }),
        stellarium: async () => ({ status: 'error', code: 'disconnected' }),
        onCloseRequested: () => () => undefined,
        approveClose: () => undefined,
        saveWindowImage: async () => ({ status: 'canceled' }),
        saveSceneImage: async () => ({ status: 'canceled' }),
        saveCsv: async () => ({ status: 'canceled' }),
        log: () => undefined,
        openExternal: async () => true,
        setAppearance: async () => undefined,
      };
    });
  }
  await page.addInitScript((l: string) => {
    window.localStorage.setItem(
      'sal.ui.v1',
      JSON.stringify({ state: { language: l, showLaunchScreen: false, appTheme: 'light' }, version: 1 }),
    );
  }, lang);
  await page.goto('/?debug=1');
  await expect(page.getByTestId('sphere-viewport')).toBeVisible();
  await page.waitForFunction(() => Boolean(window.__SAL_DEBUG__?.getInfo()));
}

test.describe('SAMT v1.1 Stage 5A verification gates', () => {
  test('Project menu opens fully inside viewport across EN/FA desktop and mobile', async ({ page }) => {
    for (const cfg of [
      { lang: 'en' as const, width: 1440, height: 900 },
      { lang: 'fa' as const, width: 1440, height: 900 },
      { lang: 'en' as const, width: 390, height: 844 },
      { lang: 'fa' as const, width: 390, height: 844 },
    ]) {
      await openApp(page, cfg);
      const trigger = page.getByTestId('project-menu');
      await trigger.scrollIntoViewIfNeeded();
      await trigger.click();
      const popup = page.getByTestId('project-menu-popup');
      await expect(popup).toBeVisible();
      const box = await popup.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(cfg.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(cfg.height);
      await page.keyboard.press('Escape');
      await expect(popup).toBeHidden();
    }
  });

  test('Direct Light <-> Dark theme switching without cycling through Red (normal and Focus)', async ({ page }) => {
    await openApp(page, { lang: 'en', width: 1440, height: 900 });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByTestId('quick-theme-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('quick-theme-light').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByTestId('quick-theme-red').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'red');

    // Full-screen Focus HUD direct 3-way picker
    await page.getByTestId('header-focus-toggle').click();
    await expect(page.getByTestId('focus-studio-hud')).toBeVisible();
    await page.getByTestId('focus-theme-picker-light').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByTestId('focus-theme-picker-dark').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByTestId('focus-theme-picker-light').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('Master Control Panel removes Sphere workspace aspect, merges presets, and keeps Export live', async ({ page }) => {
    await openApp(page, { lang: 'en', width: 1440, height: 900 });
    await page.getByTestId('control-center-open').click();
    const drawer = page.getByTestId('control-center-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).not.toContainText('Sphere workspace aspect');
    await expect(page.getByTestId('workspace-ratio')).toHaveCount(0);
    await expect(page.getByTestId('workspace-unified-presets')).toBeVisible();

    // Switch seamlessly to Export tab inside the same non-blocking drawer
    await page.getByTestId('cc-tab-export').click();
    await expect(page.getByTestId('cc-panel-export')).toBeVisible();
    await expect(page.getByTestId('export-preview-button')).toBeVisible();
  });

  test('Camera pitch slider matches 89.5° limit and Right-Click+drag enables over-the-pole rotation without Alt interference', async ({ page }) => {
    await openApp(page, { lang: 'en', width: 1440, height: 900 });
    const slider = page.getByTestId('camera-pitch-slider');
    await expect(slider).toHaveAttribute('min', '-89.5');
    await expect(slider).toHaveAttribute('max', '89.5');

    const info0 = await page.evaluate(() => window.__SAL_DEBUG__?.getInfo());
    expect(info0?.maxPitchDeg).toBe(89.5);

    const canvas = page.locator('canvas.sphere-canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    const cx = box!.x + box!.width / 2;
    const cy = box!.y + box!.height / 2;

    // Bare Alt press must NOT hide or toggle header/settings panel.
    await page.keyboard.press('Alt');
    await expect(page.locator('.header')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');

    // Right-Click drag enables continuous over-the-pole trackball rotation + pill hint.
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button: 'right' });
    for (let i = 1; i <= 8; i += 1) {
      await page.mouse.move(cx, cy + i * 45);
    }
    await expect(page.getByTestId('modifier-hint-pill')).toBeVisible();
    await page.mouse.up({ button: 'right' });

    const infoAfter = await page.evaluate(() => window.__SAL_DEBUG__?.getInfo());
    expect(infoAfter!.up[1]).toBeLessThan(0.5);
  });

  test('Triangle solver shows Four-Part Cotangent & Polar Triangle; examples moved to Experiments', async ({ page }) => {
    await openApp(page, { lang: 'en', width: 1440, height: 900 });
    // ToolsPanel no longer contains Octant / Great-vs-Small / PresetPanel
    await expect(page.locator('.panel--tools [data-example="octant"]')).toHaveCount(0);
    await expect(page.locator('.panel--tools [data-testid="preset-select"]')).toHaveCount(0);

    // Triangle solver compact grid + Four-Part Cotangent + Polar Triangle
    await page.getByTestId('triangle-solver').locator('summary').first().click();
    await page.getByTestId('triangle-a').fill('52');
    await page.getByTestId('triangle-b').fill('78');
    await page.getByTestId('triangle-C').fill('64');
    await page.getByTestId('triangle-solve').click();
    await expect(page.getByTestId('triangle-polar-panel')).toBeVisible();
    await page.getByTestId('triangle-derivation').locator('summary').click();
    await expect(page.getByTestId('triangle-derivation')).toContainText('cot(');

    // Experiments contains moved examples & presets
    await page.getByTestId('view-experiments').click();
    await expect(page.getByTestId('experiments-drawing-presets')).toBeVisible();
    await expect(page.locator('[data-testid="exp-cards-grid"] [data-example="octant"]')).toBeVisible();
    await expect(page.locator('[data-testid="experiments-drawing-presets"] [data-testid="preset-select"]')).toBeVisible();
  });
});
