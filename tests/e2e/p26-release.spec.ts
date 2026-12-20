import { expect, test } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

test('Stage P26: Launch Screen displays bilingual quote, cycles quotes, opens About, and persists Skip', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await page.addInitScript(() => {
    if (!localStorage.getItem('sal.ui.v1')) {
      localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: 'en', appTheme: 'dark' } }));
    }
  });
  await page.goto('/index.html?debug=1');
  await expect(page.getByTestId('launch-screen')).toBeVisible();
  await expect(page.getByTestId('launch-quote')).toBeVisible();
  await expect(page.getByTestId('launch-quote-author')).toContainText('d. ');
  await expect(page.getByTestId('launch-quote-author')).toContainText('درگذشته');

  const firstId = await page.getByTestId('launch-quote').getAttribute('data-quote-id');
  await page.getByTestId('launch-next-quote').click();
  const secondId = await page.getByTestId('launch-quote').getAttribute('data-quote-id');
  expect(secondId).not.toBe(firstId);

  // Open About dialog directly from Launch Screen
  await page.getByTestId('launch-about').click();
  await expect(page.getByTestId('about-dialog')).toBeVisible();
  await expect(page.getByTestId('about-brand-title')).toHaveText('SAMT · سمت');
  await expect(page.getByTestId('about-poem')).toHaveCount(0);
  await expect(page.getByTestId('about-license')).toHaveCount(0);
  await expect(page.getByTestId('about-contact-github')).toContainText('GitHub');
  await expect(page.getByTestId('about-contact-telegram')).toContainText('@nightmilitant');
  await expect(page.getByTestId('about-contact-email')).toContainText('erfanpiran588@gmail.com');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('about-dialog')).toHaveCount(0);

  // Opt out of startup quote screen and verify persistence on reload
  await page.getByTestId('launch-skip-toggle').check();
  await page.getByTestId('launch-enter').click();
  await expect(page.getByTestId('launch-screen')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect(page.getByTestId('launch-screen')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Stage P26: Watermark opens About dialog and Reset view stays on a single toolbar row at 1360x860 EN', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.addInitScript(() => {
    localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: 'en', appTheme: 'dark', showLaunchScreen: false } }));
  });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();

  const rowCheck = await page.evaluate(() => {
    const viewSphere = document.querySelector('[data-testid="view-sphere"]')!.getBoundingClientRect();
    const resetView = document.querySelector('[data-testid="reset-view"]')!.getBoundingClientRect();
    return {
      sameRow: Math.abs(viewSphere.top - resetView.top) <= 2,
      toolbarOverflow: (() => {
        const tb = document.querySelector('.stage__toolbar')!;
        return tb.scrollWidth <= tb.clientWidth + 2;
      })(),
    };
  });
  expect(rowCheck.sameRow).toBe(true);
  expect(rowCheck.toolbarOverflow).toBe(true);

  const wm = page.getByTestId('canvas-watermark');
  await expect(wm).toBeVisible();
  await expect(wm).toHaveText('SAMT · Erfan Piran');
  await wm.click();
  await expect(page.getByTestId('about-dialog')).toBeVisible();
  expect(errors).toEqual([]);
});
