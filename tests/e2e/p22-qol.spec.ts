import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light') {
  await page.addInitScript(({ language, theme }) => {
    localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language, appTheme: theme } }));
    localStorage.removeItem('sal.learning.v1');
  }, { language, theme });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test('Stage P22: Minimal mode hides verbose prose without removing DOM nodes; panels remain functional', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await expect(page.getByTestId('tool-hint')).toBeVisible();
  await page.getByTestId('toggle-minimal-mode').click();
  await expect(page.locator('html')).toHaveAttribute('data-verbosity', 'minimal');
  await expect(page.getByTestId('tool-hint')).toBeHidden();
  await expect(page.locator('.header__title p')).toBeHidden();
  // DOM node preserved & controls stay functional
  await expect(page.getByTestId('numeric-add-point')).toBeVisible();
  await page.getByTestId('numeric-add-point').click();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.construction().order.length)).toBe(1);

  await page.getByTestId('toggle-minimal-mode').click();
  await expect(page.locator('html')).toHaveAttribute('data-verbosity', 'guided');
  await expect(page.getByTestId('tool-hint')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Stage P22: sphereStyle switches monochrome -> classic -> wireframe cleanly with zero console errors', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await page.getByTestId('control-center-open').click();
  await page.getByTestId('cc-tab-display').click();
  for (const style of ['classic', 'wireframe', 'monochrome'] as const) {
    await page.getByTestId('cc-sphere-style').locator(`[data-option-value="${style}"]`).click();
    await expect(page.locator('html')).toHaveAttribute('data-sphere-style', style);
    await expect(page.getByTestId('cc-sphere-style').locator(`[data-option-value="${style}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await page.getByTestId('control-center-close').click();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.activeScenes)).toBe(1);
  expect(errors).toEqual([]);
});

test('Stage P22: Lines-Only mode hides floating labels while keeping canvas rendered; Reset All clears workspace', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await page.getByTestId('numeric-add-point').click();
  await page.locator('[data-testid="formula-inspector"] > summary').click();
  await page.getByTestId('toggle-pzx').check();
  await expect(page.getByTestId('pzx-vertex-P')).toBeVisible();

  await page.getByTestId('toggle-labels-only').click();
  await expect(page.locator('html')).toHaveAttribute('data-labels', 'hidden');
  await expect(page.locator('.sphere-labels')).toBeHidden();
  await expect(page.getByTestId('pzx-vertex-P')).toBeHidden();
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();

  await page.getByTestId('reset-all').click();
  await expect(page.getByTestId('dock-status')).toContainText('Workspace reset');
  await expect(page.locator('html')).toHaveAttribute('data-labels', 'visible');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.construction().order.length)).toBe(0);
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.olympiad.pzxArcs)).toBe(0);
  expect(errors).toEqual([]);
});

test('Stage P22: About dialog opens with bilingual attribution and closes on Escape', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'dark');

  await page.getByTestId('about-open').click();
  await expect(page.getByTestId('about-dialog')).toBeVisible();
  await expect(page.getByTestId('about-attribution')).toContainText('Erfan Piran');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('about-dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'فارسی', exact: true }).click();
  await page.getByTestId('about-open').click();
  await expect(page.getByTestId('about-attribution')).toContainText('عرفان پیران');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('about-dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Stage P22: Lesson 0 renders SmartTriangleDiagram SVG and steps cleanly through all 4 proofs', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await page.getByTestId('mode-lessons').click();
  await expect(page.getByTestId('guided-lessons-panel')).toBeVisible();
  await expect(page.getByTestId('smart-triangle-diagram')).toHaveAttribute('data-step', '0');

  for (const step of [1, 2, 3] as const) {
    await page.getByTestId('lesson-next').click();
    await expect(page.getByTestId('smart-triangle-diagram')).toHaveAttribute('data-step', String(step));
  }
  await expect(page.getByTestId('lesson-formula')).toContainText('cos a cos C');
  expect(errors).toEqual([]);
});
