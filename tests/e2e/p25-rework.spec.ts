import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'dark') {
  await page.addInitScript(({ language, theme }) => {
    if (!localStorage.getItem('sal.ui.v1')) {
      localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language, appTheme: theme } }));
    }
    localStorage.removeItem('sal.learning.v1');
  }, { language, theme });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test('Stage P25: dark sphere styles produce visually distinct canvas pixels', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'dark');

  const canvas = page.locator('canvas.sphere-canvas');
  await page.getByTestId('sphere-style-monochrome').click();
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const monoPng = await canvas.screenshot();

  await page.getByTestId('sphere-style-classic').click();
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const classicPng = await canvas.screenshot();

  await page.getByTestId('sphere-style-wireframe').click();
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const wirePng = await canvas.screenshot();

  expect(Buffer.compare(monoPng, classicPng)).not.toBe(0);
  expect(Buffer.compare(classicPng, wirePng)).not.toBe(0);
  expect(Buffer.compare(monoPng, wirePng)).not.toBe(0);
  expect(errors).toEqual([]);
});

test('Stage P25: Teaching opens directly to 8 topics (no Lesson Plan) with working Prev/Next & Polar Triangle', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await page.getByTestId('mode-lessons').click();
  await expect(page.getByTestId('lessons-tab-course')).toHaveCount(0);
  await expect(page.getByTestId('course-companion-panel')).toHaveCount(0);
  await expect(page.getByTestId('topic-counter')).toHaveText('1 / 8');

  const t1 = await page.getByTestId('active-topic-title').innerText();
  await page.getByTestId('topic-next').click();
  await expect(page.getByTestId('topic-counter')).toHaveText('2 / 8');
  const t2 = await page.getByTestId('active-topic-title').innerText();
  expect(t2).not.toBe(t1);
  expect(t2).toContain('Polar Triangle');

  // Step through to topic 8 and back
  for (let i = 2; i < 8; i += 1) {
    await page.getByTestId('topic-next').click();
  }
  await expect(page.getByTestId('topic-counter')).toHaveText('8 / 8');
  await expect(page.getByTestId('topic-next')).toBeDisabled();
  await page.getByTestId('topic-prev').click();
  await expect(page.getByTestId('topic-counter')).toHaveText('7 / 8');
  expect(errors).toEqual([]);
});

test('Stage P25: Olympiad Lab v2 loads 24 problems, removes Exam mode, and Prev/Next updates problems', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await page.getByTestId('mode-olympiad').click();
  await expect(page.getByTestId('olympiad-submode-exam')).toHaveCount(0);
  await expect(page.getByTestId('olympiad-timer')).toHaveCount(0);
  await expect(page.getByTestId('olympiad-counter')).toHaveText('1 / 24');

  const p1 = await page.getByTestId('olympiad-problem-title').innerText();
  await page.getByTestId('olympiad-next').click();
  await expect(page.getByTestId('olympiad-counter')).toHaveText('2 / 24');
  const p2 = await page.getByTestId('olympiad-problem-title').innerText();
  expect(p2).not.toBe(p1);
  await page.getByTestId('olympiad-prev').click();
  await expect(page.getByTestId('olympiad-counter')).toHaveText('1 / 24');
  await expect(page.getByTestId('olympiad-problem-title')).toHaveText(p1);
  expect(errors).toEqual([]);
});

test('Stage P25: Sundials 6 modes, Satellites view, and Earth Map time zones / footprint / Qibla render cleanly', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  // Gnomon & Sundials
  await page.getByTestId('view-gnomon').click();
  await pickOption(page, 'gnomon-dial-mode', 'vertical');
  await expect(page.getByTestId('gnomon-vertical-lines')).toBeAttached();
  await pickOption(page, 'gnomon-dial-mode', 'polar');
  await expect(page.getByTestId('gnomon-polar-lines')).toBeAttached();
  await pickOption(page, 'gnomon-dial-mode', 'analemmatic');
  await expect(page.getByTestId('gnomon-analemmatic-dial')).toBeAttached();
  await pickOption(page, 'gnomon-dial-mode', 'inclined');
  await expect(page.getByTestId('gnomon-inclined-length')).toBeVisible();

  // Dedicated Satellites view
  await page.getByTestId('view-satellites').click();
  await expect(page.getByTestId('satellites-view')).toBeVisible();
  await expect(page.getByTestId('sat-orbit-sense')).toContainText('Prograde');
  await page.getByTestId('sat-view-i').fill('120');
  await expect(page.getByTestId('sat-orbit-sense')).toContainText('Retrograde');

  // Earth Map overlays
  await page.getByTestId('view-map').click();
  await page.getByTestId('toggle-map-tz').check();
  await expect(page.getByTestId('map-tz-overlay')).toBeAttached();
  await page.getByTestId('toggle-map-satellite').check();
  await expect(page.getByTestId('map-sat-overlay')).toBeAttached();
  await page.getByTestId('toggle-map-qibla').check();
  await expect(page.getByTestId('map-qibla-readout')).toContainText('Qibla:');
  expect(errors).toEqual([]);
});
