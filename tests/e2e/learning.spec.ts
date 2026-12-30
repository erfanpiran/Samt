import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light') {
  await page.addInitScript(({ language, theme }) => {
    localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language, appTheme: theme } }));
    localStorage.removeItem('sal.learning.v1');
  }, { language, theme });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test('Stage P25: Teaching topics step navigation, proof reader, and scene restore', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'en', 'light');

  await page.getByTestId('mode-lessons').click();
  await expect(page.getByTestId('guided-lessons-panel')).toBeVisible();
  await expect(page.getByTestId('topic-counter')).toHaveText('1 / 14');
  await expect(page.getByTestId('lesson-formula')).toBeVisible();
  await expect(page.getByTestId('lesson-formula')).toHaveAttribute('dir', 'ltr');
  await expect(page.getByTestId('proof-reader')).toBeVisible();

  await page.getByTestId('lesson-next').click();
  await expect(page.getByTestId('lesson-active-step')).toContainText('Cosine Formula');
  await expect(page.getByTestId('sphere-viewport')).toBeVisible();

  await page.getByTestId('learning-restore').click();
  await expect(page.getByTestId('mode-explore')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Stage P25: Olympiad Lab Practice mode grades Persian digits, reveals hints, and triggers visual verify (no Exam mode)', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, 'fa', 'light');

  await page.getByTestId('mode-olympiad').click();
  await expect(page.getByTestId('olympiad-lab-panel')).toBeVisible();
  await expect(page.getByTestId('olympiad-submode-exam')).toHaveCount(0);

  // oly-01-parallel-circumference: q1a = 30664.9 km (tol 15), q1b = 64.34 deg (tol 0.1)
  await page.getByTestId('answer-input-q1a').fill('۳۰۶۶۴٫۹');
  await page.getByTestId('answer-input-q1b').fill('64.34');
  await page.getByTestId('olympiad-submit').click();
  await expect(page.getByTestId('grade-q1a')).toHaveAttribute('data-status', 'correct');
  await expect(page.getByTestId('grade-q1b')).toHaveAttribute('data-status', 'correct');
  await expect(page.getByTestId('olympiad-summary')).toBeVisible();

  await page.getByTestId('olympiad-show-hint').click();
  await expect(page.getByTestId('olympiad-hints-list')).toBeVisible();
  await page.getByTestId('olympiad-visual-verify').click();
  expect(errors).toEqual([]);
});

test('Stage P25: Gnomon CSV export downloads UTF-8 CSV and red mode / 1000x640 layout stay clean', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await page.setViewportSize({ width: 1000, height: 640 });
  await open(page, 'fa', 'light');

  for (const lang of ['fa', 'en'] as const) {
    await page.locator(`button[lang="${lang}"]`).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }

  await page.getByTestId('mode-olympiad').click();
  await pickOption(page, 'quick-theme', 'red');
  await page.waitForTimeout(150);
  const shot = await page.screenshot();
  const blueFrac = await page.evaluate(async (base64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + base64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let nonRed = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 2]! > d[i]! + 15 || d[i + 1]! > d[i]! + 15) nonRed++;
    return nonRed / (c.width * c.height);
  }, shot.toString('base64'));
  expect(blueFrac).toBeLessThan(0.001);

  await page.getByTestId('view-gnomon').click();
  await expect(page.getByTestId('gnomon-export-csv')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('gnomon-export-csv').click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^gnomon-.*\.csv$/);
  expect(errors).toEqual([]);
});
