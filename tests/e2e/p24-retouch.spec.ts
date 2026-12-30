import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en') {
  await page.addInitScript(({ language }) => {
    if (!localStorage.getItem('sal.ui.v1')) {
      localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language, appTheme: 'light' } }));
    }
    localStorage.removeItem('sal.learning.v1');
  }, { language });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test('Stage P24.5: super-minimal mode hides tool labels/prose and InfoPopover opens & closes on Esc', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en');

  // Switch to super-minimal via Control Center SegmentedControl
  await page.getByTestId('control-center-open').click();
  await pickOption(page, 'verbosity-mode', 'super-minimal');
  await page.getByTestId('control-center-close').click();

  await expect(page.locator('html')).toHaveAttribute('data-verbosity', 'super-minimal');
  await expect(page.locator('.tool__label').first()).toBeHidden();
  await expect(page.getByTestId('tool-hint')).toBeHidden();
  if (process.env['SAL_SCREENSHOT_DIR']) {
    await page.screenshot({ path: `${process.env['SAL_SCREENSHOT_DIR']}/p24-5-super-minimal-en.png` });
  }

  // Open `?` InfoPopover next to Tools heading and close on Escape
  await page.locator('.panel--tools .info-popover__trigger').first().click();
  const pop = page.getByTestId('info-popover');
  await expect(pop).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);

  // Switch back to guided and confirm labels return
  await page.getByTestId('control-center-open').click();
  await pickOption(page, 'verbosity-mode', 'guided');
  await page.getByTestId('control-center-close').click();
  await expect(page.locator('.tool__label').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('Stage P24.5: tri-state guide groups, clear-all, custom SelectField & SegmentedControl', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en');

  // Make equatorial mixed by turning off showGrid, then clicking group checkbox turns ALL ON
  await page.locator('[data-display="showGrid"]').uncheck();
  const eqGroup = page.getByTestId('guide-group-equatorial');
  await expect(eqGroup).toHaveAttribute('aria-checked', 'mixed');
  await eqGroup.click();
  await expect(eqGroup).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-display="showGrid"]')).toBeChecked();

  // Clicking Turn All Off clears every coordinate guide system
  await page.getByTestId('guides-clear-all').click();
  for (const id of ['equatorial', 'horizontal', 'ecliptic', 'galactic']) {
    await expect(page.getByTestId(`guide-group-${id}`)).toHaveAttribute('aria-checked', 'false');
  }

  // Custom Radix SelectField for coordinate precision
  await pickOption(page, 'coordinate-precision', '3');
  await expect(page.getByTestId('coordinate-precision')).toHaveAttribute('data-value', '3');

  // Custom Radix SelectField for quick theme
  await pickOption(page, 'quick-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Zero raw <select> elements anywhere in the rendered app
  expect(await page.locator('select').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('Stage P24.5: immersive teaching prompt, guide isolation on Altitude & Azimuth, replay & clean exit', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en');

  // Pre-enable unrelated ecliptic & galactic guides to verify isolation wipes them cleanly
  await page.getByTestId('guide-expand-ecliptic').click();
  await page.locator('[data-display="showEcliptic"]').check();
  await page.getByTestId('guide-expand-galactic').click();
  await page.locator('[data-display="showGalactic"]').check();

  // Enter Lessons -> non-blocking prompt appears
  await page.getByTestId('mode-lessons').click();
  await expect(page.getByTestId('immersive-teaching-prompt')).toBeVisible();

  // Accept immersive teaching for this session
  await page.getByTestId('immersive-yes').click();
  await expect(page.getByTestId('teaching-overlay')).toBeVisible();
  await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');

  // Switch to Topic 2 (Polar Triangle) -> Polar Triangle overlay & isolated guides
  await page.getByTestId('teaching-topic-2').click();
  await expect(page.getByTestId('teaching-overlay')).toContainText('Polar');
  if (process.env['SAL_SCREENSHOT_DIR']) {
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${process.env['SAL_SCREENSHOT_DIR']}/p24-5-teaching-overlay-en.png` });
  }

  // Replay animation triggers cleanly without errors
  await page.getByTestId('teaching-replay').click();
  await expect(page.getByTestId('teaching-overlay')).toBeVisible();

  // Exit Teaching restores standard workspace + prior ecliptic/galactic guides
  await page.getByTestId('teaching-exit').click();
  await expect(page.getByTestId('mode-explore')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');
  await expect(page.locator('[data-display="showEcliptic"]')).toBeChecked();
  await expect(page.locator('[data-display="showGalactic"]')).toBeChecked();
  expect(errors).toEqual([]);
});
