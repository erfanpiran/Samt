import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function openApp(page: Page, lang: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light'): Promise<void> {
  await page.addInitScript(
    ([l, t]) => {
      if (!localStorage.getItem('sal.ui.v1')) {
        localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: l, appTheme: t, showLaunchScreen: false } }));
      }
    },
    [lang, theme] as const,
  );
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

test.describe('SAMT v1.1 Stage 3 — 3D Satellite Tool & Orbital Workbench', () => {
  test('creates a Molniya satellite from 3D construction tools, renders markers & sightline, anchors dynamic point, and opens ObjectInfoCard', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'dark');

    // Open the first-class Satellite construction tool
    await page.locator('button[data-tool="satellite"]').click();
    await expect(page.getByTestId('sat-tool-editor')).toBeVisible();

    // Load Molniya preset (e = 0.74, ω = 270°, i = 63.4°)
    await page.getByTestId('sat-tool-preset-molniya').click();
    await expect(page.getByTestId('sat-tool-name')).toHaveValue(/Molniya/);
    await expect(page.getByTestId('sat-tool-kpi')).toContainText('km/s');

    // Markers (Ω / ☋ / P / A) and live body pill render on the 3D sphere
    await expect(page.getByTestId('sat3d-body-marker')).toBeAttached();
    await expect(page.getByTestId('sat3d-node-asc')).toBeAttached();
    await expect(page.getByTestId('sat3d-node-desc')).toBeAttached();
    await expect(page.getByTestId('sat3d-perigee')).toBeAttached();
    await expect(page.getByTestId('sat3d-apogee')).toBeAttached();

    // Enable dynamic Observer -> Satellite sightline and anchor a live point
    await page.getByTestId('sat-tool-sightline').check();
    await page.getByTestId('sat-tool-anchor').click();
    const order = await page.evaluate(() => window.__SAL_DEBUG__!.construction().order);
    expect(order.length).toBe(1);
    const pointId = order[0]!;
    const pBefore = await page.evaluate((id) => window.__SAL_DEBUG__!.point(id), pointId);
    expect(pBefore?.binding).toBe('satellite');

    // Advancing simulation clock moves the satellite AND updates the anchored dynamic point!
    await page.getByTestId('time-utc').fill('2026-01-01 03:00:00');
    await page.getByTestId('time-utc-apply').click();
    const pAfter = await page.evaluate((id) => window.__SAL_DEBUG__!.point(id), pointId);
    expect(pAfter?.eqj).not.toEqual(pBefore?.eqj);

    // Click the satellite marker on the 3D canvas BEFORE anchoring so we verify the Keplerian Satellite ObjectInfoCard directly
    const satScreen = await page.evaluate(() => {
      const p = window.__SAL_DEBUG__!.point(window.__SAL_DEBUG__!.construction().order[0]!);
      if (!p) return null;
      return window.__SAL_DEBUG__!.projectEqj(p.eqj);
    });
    expect(satScreen).not.toBeNull();
    if (satScreen?.front) {
      await page.mouse.click(satScreen.x, satScreen.y);
      await expect(page.getByTestId('object-info-card')).toBeVisible();
      await page.getByTestId('object-info-more').click();
      await expect(page.getByTestId('object-info-details')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('Satellites studio workbench: presets, 2D ellipse, Polar Sky-Pass Radar, Jump to Max, and Projections sync', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');

    await page.getByTestId('view-satellites').click();
    await expect(page.getByTestId('satellites-view')).toBeVisible();
    await expect(page.getByTestId('sat-diagram-svg')).toBeVisible();
    await expect(page.getByTestId('sat-polar-radar')).toBeVisible();

    // Load ISS preset & verify 24h upcoming passes table + Jump to Max Elevation
    await page.getByTestId('sat-preset-iss').click();
    await expect(page.getByTestId('sat-passes-table')).toBeVisible();
    const jumpBtn = page.getByTestId('sat-jump-max-0');
    if ((await jumpBtn.count()) > 0) {
      await jumpBtn.click();
      await expect(page.getByTestId('sat-visibility-badge')).toContainText('Visible');
    }

    // Add a second custom satellite and switch presets
    await page.getByTestId('sat-studio-add').click();
    await page.getByTestId('sat-preset-molniya').click();
    await expect(page.getByTestId('sat-list').locator('[role="tab"]')).toHaveCount(2);

    // Syncs cleanly into Stage 2 Projections / تسطیح map view when satellite layer is enabled
    await page.getByTestId('view-map').click();
    const satToggle = page.getByTestId('toggle-map-satellite');
    if ((await satToggle.getAttribute('aria-pressed')) !== 'true') await satToggle.click();
    await expect(page.getByTestId('map-sat-overlay')).toBeAttached();
    expect(errors).toEqual([]);
  });

  test('renders cleanly in FA Red night-vision and mobile 390x844 with zero overflow', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page, 'fa', 'red');

    await page.getByTestId('view-satellites').click();
    await expect(page.getByTestId('sat-diagram-svg')).toBeVisible();
    await expect(page.getByTestId('sat-polar-radar')).toBeVisible();
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(sw).toBeLessThanOrEqual(391);
    await pickOption(page, 'quick-theme', 'dark');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    expect(errors).toEqual([]);
  });
});
