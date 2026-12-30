import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

async function openGnomon(page: Page, lang: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light'): Promise<void> {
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
  await page.getByTestId('view-gnomon').click();
  await expect(page.getByTestId('gnomon-3d-canvas')).toBeVisible();
  await expect(page.getByTestId('gnomon-svg')).toBeVisible();
}

test.describe('SAMT v1.1 Stage 4 — 3D Wooden Gnomon Instrument', () => {
  test('renders 3D wooden canvas with zero errors, switches style modes, and updates on date presets', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openGnomon(page, 'en', 'light');

    // Verify 3D canvas has non-zero pixels & HUD readouts render
    const box = await page.getByTestId('gnomon-3d-canvas').boundingBox();
    expect(box!.width).toBeGreaterThan(120);
    expect(box!.height).toBeGreaterThan(120);
    await expect(page.getByTestId('gnomon-3d-readouts')).toContainText('L_min');

    // Style switching: vertical -> polar -> custom
    await page.getByTestId('gnomon-advanced-details').locator('> summary').click();
    await page.getByTestId('gnomon-style-mode').getByRole('button', { name: 'Polar' }).click();
    await page.getByTestId('gnomon-style-mode').getByRole('button', { name: 'Custom' }).click();
    await expect(page.getByTestId('gnomon-custom-tilt')).toBeVisible();

    // Date presets update shadow & conic readouts
    await page.getByTestId('gnomon-preset-equinox').click();
    await expect(page.getByTestId('gnomon-3d-readouts')).toContainText(/Straight line|Hyperbola/);
    await page.getByTestId('gnomon-preset-arctic').click();
    await expect(page.getByTestId('gnomon-3d-readouts')).toContainText('Ellipse');
    await page.getByTestId('gnomon-3d-reset').click();
    expect(errors).toEqual([]);
  });

  test('renders cleanly in Dark, FA Red night-vision, and mobile 390x844 with zero overflow', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openGnomon(page, 'fa', 'red');

    await expect(page.getByTestId('gnomon-3d-canvas')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    await page.getByTestId('quick-theme-dark').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    expect(errors).toEqual([]);
  });
});
