import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en'): Promise<void> {
  await page.addInitScript((lang) => window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: lang }, version: 1 })), language);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await page.getByTestId('view-gnomon').click();
  await expect(page.getByTestId('gnomon-svg')).toBeVisible();
  await page.getByTestId('gnomon-advanced-details').locator('> summary').click();
}

async function tip(page: Page): Promise<{ east: number; north: number; x: number; y: number }> {
  return page.getByTestId('gnomon-tip').evaluate((el) => ({ east: Number(el.getAttribute('data-east-m')), north: Number(el.getAttribute('data-north-m')), x: Number(el.getAttribute('cx')), y: Number(el.getAttribute('cy')) }));
}

test('analytic sunlight verifies signs, physical units and drawn endpoint; settings do not change science', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page);
  const observer = await page.evaluate(() => window.__SAL_DEBUG__!.observer());
  for (const [source, east, north] of [['north', 0, -1], ['east', -1, 0], ['south', 0, 1], ['west', 1, 0]] as const) {
    await pickOption(page, 'gnomon-demo', source);
    await expect(page.getByTestId('gnomon-length')).toHaveText('1 m');
    const p = await tip(page);
    expect(p.east).toBeCloseTo(east, 12); expect(p.north).toBeCloseTo(north, 12);
    expect(p.x).toBeCloseTo(300 + east / 5 * 155, 10);
    expect(p.y).toBeCloseTo(210 - north / 5 * 155, 10);
  }
  await pickOption(page, 'gnomon-unit', 'cm');
  await expect(page.getByTestId('gnomon-height')).toHaveValue('100');
  await expect(page.getByTestId('gnomon-length')).toHaveText('100 cm');
  await page.getByTestId('gnomon-height').fill('200'); await page.getByTestId('gnomon-height').press('Enter');
  await expect(page.getByTestId('gnomon-length')).toHaveText('200 cm');
  await pickOption(page, 'gnomon-unit', 'ft');
  expect(Number(await page.getByTestId('gnomon-height').inputValue())).toBeCloseTo(2 / 0.3048, 5);
  expect(await page.evaluate(() => window.__SAL_DEBUG__!.observer())).toEqual(observer);
  expect(errors).toEqual([]);
});

test('zenith, horizon, night, low-altitude clipping and invalid heights are explicit', async ({ page }) => {
  await open(page);
  await pickOption(page, 'gnomon-demo', 'zenith');
  await expect(page.getByTestId('gnomon-length')).toHaveText('0 m');
  await expect(page.getByTestId('gnomon-bearing')).toHaveText('Undefined');
  await pickOption(page, 'gnomon-demo', 'horizon');
  await expect(page.getByTestId('gnomon-length')).toHaveText('∞');
  await expect(page.getByTestId('gnomon-tip')).toHaveCount(0);
  await pickOption(page, 'gnomon-demo', 'night');
  await expect(page.getByTestId('gnomon-status')).toContainText('no direct-sun shadow');
  await expect(page.getByTestId('gnomon-tip')).toHaveCount(0);
  await pickOption(page, 'gnomon-demo', 'low');
  await expect(page.getByTestId('gnomon-tip')).toHaveAttribute('data-clipped', 'true');
  const p = await tip(page);
  expect(p.east).toBeLessThan(-572); expect(p.x).toBe(145);
  await expect(page.getByTestId('gnomon-length')).toContainText('572.957');
  await page.getByTestId('gnomon-height').fill('-1'); await page.getByTestId('gnomon-height').press('Enter');
  await expect(page.getByTestId('gnomon-panel').getByRole('alert')).toBeVisible();
  expect((await tip(page)).east).toBe(p.east);
});

test('live shadow reuses shared topocentric Sun, UTC and observer independently of sphere origin', async ({ page }) => {
  await open(page);
  await pickOption(page, 'observer-preset', 'tehran');
  await page.getByTestId('time-utc').fill('2026-10-04 09:00:00'); await page.getByTestId('time-utc-apply').click();
  const p = await tip(page);
  await pickOption(page, 'coordinate-precision', 'auto');
  const altitude = Number((await page.getByTestId('gnomon-alt').innerText()).replace('°', ''));
  expect(Math.hypot(p.east, p.north) / (1 / Math.tan(altitude * Math.PI / 180))).toBeCloseTo(1, 6);
  // The sphere origin does not change physical sunlight on the local ground.
  await page.locator('[data-origin="geocentric"]').check();
  expect(await tip(page)).toEqual(p);
  await page.getByTestId('time-utc').fill('2026-10-04 10:00:00'); await page.getByTestId('time-utc-apply').click();
  expect((await tip(page)).east).not.toBe(p.east);
  await pickOption(page, 'observer-preset', 'cape-town');
  expect((await tip(page)).north).not.toBe(p.north);
  await page.getByTestId('view-observer').click();
  await expect(page.locator('canvas.observer-canvas')).toBeVisible();
  await page.getByTestId('view-gnomon').click();
  await expect(page.locator('canvas.observer-canvas')).toHaveCount(0);
  await expect(page.locator('canvas.sphere-canvas')).toHaveCount(1);
});

test('selected civil-day trace accounts for DST, rebuilds on changes and cursor writes shared UTC', async ({ page }) => {
  await open(page);
  await pickOption(page, 'time-zone', 'America/New_York');
  await page.getByTestId('gnomon-date').fill('2026-03-08');
  await expect(page.getByTestId('gnomon-day-hours')).toHaveText('23');
  await expect(page.getByTestId('gnomon-sample-count')).toHaveText('277 explicit UTC samples');
  await page.getByTestId('gnomon-date').fill('2026-11-01');
  await expect(page.getByTestId('gnomon-day-hours')).toHaveText('25');
  await expect(page.getByTestId('gnomon-sample-count')).toHaveText('301 explicit UTC samples');
  await expect(page.getByTestId('gnomon-noon')).toContainText('2026-11-01');
  await page.getByTestId('gnomon-go-noon').click();
  const utc = await page.evaluate(() => window.__SAL_DEBUG__!.observer().utcMs);
  expect(new Date(utc).toISOString().slice(0, 10)).toBe('2026-11-01');
  await expect(page.getByTestId('gnomon-trace-path').first()).toBeVisible();
  await page.getByTestId('gnomon-cursor').evaluate((el) => {
    const input = el as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, input.min); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(page.getByTestId('gnomon-civil-time')).toContainText('2026-11-01 00:00:00');
});

test('white ground and sphere inset stay accessible at narrow and wide sizes in both languages', async ({ page }) => {
  await open(page);
  for (const lang of ['en', 'fa'] as const) {
    await page.getByRole('button', { name: lang === 'en' ? 'English' : 'فارسی', exact: true }).click();
    for (const [width, height] of [[1360, 860], [1000, 640]] as const) {
      await page.setViewportSize({ width, height });
      await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
      await expect(page.getByTestId('gnomon-svg')).toBeVisible();
      const layout = await page.evaluate(() => {
        const panel = document.querySelector('.gnomon-panel')!, svg = document.querySelector('[data-testid="gnomon-svg"]')!, inset = document.querySelector('.stage__viewport')!;
        return { overflow: panel.scrollWidth - panel.clientWidth, svg: svg.getBoundingClientRect().toJSON() as DOMRect, inset: inset.getBoundingClientRect().toJSON() as DOMRect, bg: getComputedStyle(document.querySelector('.gnomon-ground')!).backgroundColor };
      });
      expect(layout.overflow).toBeLessThanOrEqual(1);
      expect(layout.svg.width).toBeGreaterThan(120); expect(layout.svg.height).toBeGreaterThan(120);
      expect(layout.inset.height).toBeGreaterThanOrEqual(135);
      expect(layout.bg).toBe('rgb(247, 247, 245)');
    }
  }
});

test('P08 screenshots for visual review', async ({ page }) => {
  const directory = process.env['SAL_SCREENSHOT_DIR'];
  test.skip(!directory, 'set SAL_SCREENSHOT_DIR to capture screenshots');
  mkdirSync(directory!, { recursive: true });
  await open(page, 'fa');
  await page.getByTestId('time-utc').fill('2026-10-04 09:00:00'); await page.getByTestId('time-utc-apply').click();
  await page.getByTestId('gnomon-date').fill('2026-10-04');
  await expect(page.getByTestId('gnomon-sample-count')).toBeVisible();
  await page.getByTestId('gnomon-panel').evaluate((panel) => { panel.scrollTop = 0; });
  await page.screenshot({ path: join(directory!, 'p08-gnomon-fa.png') });
  await page.setViewportSize({ width: 1000, height: 640 });
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await pickOption(page, 'gnomon-demo', 'east');
  await page.getByTestId('gnomon-panel').evaluate((panel) => { panel.scrollTop = 0; });
  await page.screenshot({ path: join(directory!, 'p08-gnomon-analytic-en-1000x640.png') });
});
