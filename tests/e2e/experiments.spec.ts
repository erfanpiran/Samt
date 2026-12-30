import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { collectConsoleProblems, pickOption } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en') {
  await page.addInitScript(lang => window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: lang }, version: 1 })), language);
  await page.goto('/index.html?debug=1&skipLaunch=1'); await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
}
async function toHub(page: Page) {
  await page.getByTestId('view-experiments').click();
  const back = page.getByTestId('exp-back-hub');
  if ((await back.count()) > 0 && (await back.isVisible())) await back.click();
  await expect(page.getByTestId('exp-cards-grid')).toBeVisible();
}
async function load(page: Page, id: string) {
  await toHub(page);
  await pickOption(page, 'preset-select', id);
  await page.getByTestId('preset-load').click();
  await toHub(page);
  await expect(page.getByTestId('preset-reset')).toBeEnabled();
}
async function worksheet(page: Page) {
  await toHub(page);
  await expect(page.getByTestId('experiments-workspace')).toBeVisible();
}
async function openAnalemmaLab(page: Page) {
  await page.getByTestId('view-experiments').click();
  const card = page.getByTestId('exp-card-analemma-events');
  if ((await card.count()) > 0 && (await card.isVisible())) await card.click();
  await expect(page.getByTestId('event-search')).toBeVisible();
}

test('all 21 presets load/reset deterministically with no leftovers; first scene is recoverable', async ({ page }) => {
  const errors = collectConsoleProblems(page); await open(page);
  await page.getByTestId('numeric-lon').fill('6'); await page.getByTestId('numeric-lat').fill('10'); await page.getByTestId('numeric-add-point').click();
  const original = await page.evaluate(() => ({ observer: window.__SAL_DEBUG__!.observer(), point: window.__SAL_DEBUG__!.point('p1') }));
  await page.getByTestId('view-experiments').click();
  await page.getByTestId('preset-select').click();
  const ids = await page.locator('[data-sal-overlay="select"] [data-option-value]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-option-value') ?? ''));
  await page.keyboard.press('Escape');
  expect(ids).toHaveLength(21);
  for (const id of ids) {
    await load(page, id); const initial = await page.evaluate(() => ({ construction: window.__SAL_DEBUG__!.construction(), observer: window.__SAL_DEBUG__!.observer() }));
    expect(Object.values(initial.construction.statuses).every(s => s === 'ok')).toBe(true);
    await page.getByTestId('numeric-lon').fill('2'); await page.getByTestId('numeric-lat').fill('11'); await page.getByTestId('numeric-add-point').click();
    await page.getByTestId('preset-reset').click();
    expect(await page.evaluate(() => window.__SAL_DEBUG__!.construction())).toEqual(initial.construction);
    expect(await page.evaluate(() => window.__SAL_DEBUG__!.observer())).toEqual(initial.observer);
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  }
  await toHub(page);
  await page.getByTestId('preset-restore').click();
  expect(await page.evaluate(() => ({ observer: window.__SAL_DEBUG__!.observer(), point: window.__SAL_DEBUG__!.point('p1') }))).toEqual(original);
  expect(await page.evaluate(() => window.__SAL_DEBUG__!.construction().order)).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('P03 buttons use the preset system; editable copy validates JSON before changing the scene', async ({ page }) => {
  await open(page); await worksheet(page); await page.locator('[data-example="octant"]').click(); await expect(page.getByTestId('angle-sum')).toContainText('270');
  await worksheet(page); await page.getByTestId('preset-copy').click();
  const editor = page.getByTestId('preset-editor'), value = JSON.parse(await editor.inputValue());
  value.title.en = 'Edited octant'; value.title.fa = 'اکتانت ویرایش‌شده';
  await editor.fill(JSON.stringify({ ...value, version: 900 })); const before = await page.evaluate(() => window.__SAL_DEBUG__!.observer());
  await page.getByTestId('preset-apply-copy').click(); await expect(page.getByTestId('preset-error')).toBeVisible(); expect(await page.evaluate(() => window.__SAL_DEBUG__!.observer())).toEqual(before);
  await editor.fill(JSON.stringify(value)); await page.getByTestId('preset-apply-copy').click(); await worksheet(page); await expect(page.getByTestId('preset-active')).toHaveText('Edited octant');
  await worksheet(page); await pickOption(page, 'preset-select', 'octant'); await page.getByTestId('preset-load').click(); await worksheet(page); await expect(page.getByTestId('preset-active')).toHaveText('Octant triangle');
});

test('actual worker finds USNO equinox, supports no-event/out-of-range and shared UTC cursor', async ({ page }) => {
  const errors = collectConsoleProblems(page); await open(page); await openAnalemmaLab(page);
  await page.getByTestId('event-start').fill('2026-03-19 00:00:00'); await page.getByTestId('event-end').fill('2026-03-22 00:00:00'); await page.getByTestId('event-search').click();
  await expect(page.getByTestId('event-result')).toContainText('2026-03-20 14:'); await page.getByTestId('event-result').getByRole('button').click();
  const utc = await page.evaluate(() => window.__SAL_DEBUG__!.observer().utcMs); expect(Math.abs(utc - Date.UTC(2026, 2, 20, 14, 46))).toBeLessThan(120000);
  await page.getByTestId('observer-lat').fill('80'); await page.getByTestId('observer-lon').fill('0'); await page.getByTestId('observer-height').fill('0'); await page.getByTestId('observer-apply').click();
  await pickOption(page, 'event-kind', 'sunrise'); await page.getByTestId('event-start').fill('2026-06-20 00:00:00'); await page.getByTestId('event-end').fill('2026-06-22 00:00:00'); await page.getByTestId('event-search').click();
  await expect(page.getByTestId('event-result')).toContainText('No event');
  await page.getByTestId('event-end').fill('2026-01-01 00:00:00'); await page.getByTestId('event-search').click(); await expect(page.getByTestId('event-result')).toContainText('Invalid range'); expect(errors).toEqual([]);
});

test('bounded worker calculation cancels; leaving the sheet stops outstanding work', async ({ page }) => {
  await open(page); await openAnalemmaLab(page); await pickOption(page, 'event-kind', 'moonrise');
  await page.getByTestId('event-start').fill('2026-01-01 00:00:00'); await page.getByTestId('event-end').fill('2027-01-01 00:00:00');
  await page.getByTestId('event-search').click(); await page.getByTestId('experiment-cancel').click(); await expect(page.getByTestId('experiment-job')).toHaveAttribute('data-status', 'cancelled'); await expect(page.getByTestId('event-result')).toHaveCount(0);
  await page.getByTestId('event-search').click(); await page.getByTestId('view-sphere').click(); await openAnalemmaLab(page); await expect(page.getByTestId('experiment-job')).toHaveAttribute('data-status', 'cancelled');
});

test('annual civil-clock analemma makes historical DST explicit and retains time-zone sampling', async ({ page }) => {
  const errors = collectConsoleProblems(page); await open(page); await load(page, 'analemma-tehran-2022'); await openAnalemmaLab(page);
  await expect(page.getByTestId('analemma-summary')).toContainText('365 / 0 / 0 / +03:30, +04:30'); await expect(page.getByTestId('analemma-svg')).toBeVisible();
  expect(await page.getByTestId('analemma-svg').locator('g').first().locator('path').count()).toBe(3);
  await page.getByTestId('analemma-year').fill('2023'); await page.getByTestId('analemma-compute').click(); await expect(page.getByTestId('analemma-summary')).toContainText('365 / 0 / 0 / +03:30');
  await page.getByTestId('analemma-year').fill('2026'); await page.getByTestId('analemma-clock').fill('02:30'); await page.getByTestId('analemma-zone').fill('America/New_York'); await page.getByTestId('analemma-compute').click(); await expect(page.getByTestId('analemma-summary')).toContainText('365 / 1 / 0');
  await pickOption(page, 'analemma-sample', { label: '2026-03-08 · skipped-gap' }); await expect(page.getByTestId('analemma-readout')).toContainText('—'); expect(errors).toEqual([]);
});

test('P–Z–S live teaching matches geometric lengths and supports southern latitude', async ({ page }) => {
  await open(page); await load(page, 'astronomical-south');
  await page.getByTestId('exp-card-sphere-geometry').click();
  await expect(page.getByTestId('astronomical-triangle')).toContainText('PZ=123.92°'); await expect(page.getByTestId('astronomical-triangle')).toContainText('∠P=45.00°');
  await toHub(page);
  await page.getByTestId('preset-restore').click(); await expect(page.getByTestId('preset-reset')).toBeDisabled();
});

test('screenshots and fa/en minimum layouts keep white workspace and synchronized sphere visible', async ({ page }) => {
  const dir = process.env['SAL_SCREENSHOT_DIR']; test.skip(!dir, 'set SAL_SCREENSHOT_DIR to capture screenshots');
  await open(page, 'fa'); await load(page, 'analemma-tehran-2022'); await expect(page.getByTestId('analemma-svg')).toBeVisible();
  await page.getByTestId('analemma-svg').scrollIntoViewIfNeeded(); mkdirSync(dir!, { recursive: true }); await page.screenshot({ path: join(dir!, 'p09-analemma-fa.png') });
  await page.getByRole('button', { name: 'English', exact: true }).click(); await page.setViewportSize({ width: 1000, height: 640 }); await page.getByTestId('analemma-svg').scrollIntoViewIfNeeded();
  await page.getByTestId('analemma-svg').evaluate(svg => { const panel = svg.closest('.experiments-workspace') as HTMLElement; panel.scrollTop += svg.getBoundingClientRect().top - panel.getBoundingClientRect().top - 48; });
  const layout = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth, sphere: document.querySelector('.stage__viewport')!.getBoundingClientRect().toJSON(), white: getComputedStyle(document.querySelector('.experiments-workspace')!).backgroundColor }));
  expect(layout.overflow).toBe(false); expect(layout.sphere.width).toBeGreaterThanOrEqual(149); expect(layout.sphere.height).toBeGreaterThanOrEqual(149); expect(layout.white).toBe('rgb(247, 247, 245)');
  await page.screenshot({ path: join(dir!, 'p09-analemma-en-1000x640.png') });
});
