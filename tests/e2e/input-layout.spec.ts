import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers';

async function open(page: Page, language: string) {
  await page.addInitScript(lang => localStorage.setItem('sal.ui.v1', JSON.stringify({state:{language:lang},version:1})), language);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
async function contained(page: Page) {
  const errors = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('input,select,.readout .num,.gnomon-readouts bdi,.observer-view__readout')].flatMap(el => {
    const parent = el.closest('.panel,.location-card,.observer-panel,.gnomon-panel,.experiments-workspace,.timebar,.observer-view');
    const r = el.getBoundingClientRect(); if (!parent || !r.width) return [];
    const p = parent.getBoundingClientRect();
    return r.left < p.left - 1 || r.right > p.right + 1 ? [`${el.dataset.testid ?? el.className}: ${r.left}..${r.right} outside ${p.left}..${p.right}`] : [];
  }));
  expect(errors).toEqual([]);
}
for (const language of ['fa','en']) for (const width of [800,1000,1360]) test(`numeric layout ${language} ${width}px all views, long/invalid input and steppers`, async ({page}) => {
  await page.setViewportSize({width,height:width === 1000 ? 640 : 860}); await open(page,language);
  await page.locator('[data-tool="point"]').click();
  await pickOption(page, 'numeric-lon-unit', 'degrees');
  await page.getByTestId('numeric-lon').fill('-123.1234567890123456');
  await page.getByTestId('numeric-lat').fill('-45.1234567890123456');
  await page.getByTestId('numeric-add-point').click();
  await page.getByTestId('radius-enabled').check();
  await page.getByTestId('radius-value').fill('not a number');
  await expect(page.getByTestId('radius-value')).toHaveAttribute('aria-invalid','true');
  await page.getByTestId('radius-value').fill('123456789012345678901');
  await expect(page.getByTestId('radius-value')).toHaveAttribute('aria-invalid','false');
  for (const view of ['sphere','map','observer','gnomon','experiments','satellites']) {
    await page.getByTestId(`view-${view}`).click(); await contained(page);
    if (view === 'gnomon') {
      await page.getByTestId('gnomon-advanced-details').locator('> summary').click();
      const height = page.getByTestId('gnomon-height'); await height.fill('12.5'); await height.press('Enter');
      await height.focus(); await height.press('ArrowUp'); await height.press('Enter');
      expect(Number(await height.inputValue())).toBeGreaterThan(12.5);
    }
    if (process.env['SAL_SCREENSHOT_DIR']) {
      mkdirSync(process.env['SAL_SCREENSHOT_DIR'],{recursive:true});
      await page.screenshot({path:join(process.env['SAL_SCREENSHOT_DIR'],`inputs-${language}-${width}-${view}.png`)});
    }
  }
  await page.getByTestId('observer-height').fill('-123.1234567890123');
  await expect(page.getByTestId('observer-height')).toHaveCSS('direction','ltr');
  await page.getByTestId('observer-height').fill('invalid'); await page.getByTestId('observer-apply').click();
  await expect(page.getByTestId('observer-status')).toHaveAttribute('role','alert'); await contained(page);
  await page.getByTestId('time-utc').fill(''); await expect(page.getByTestId('time-utc')).toHaveAttribute('placeholder',/YYYY/);
});

test('precision and observer panel visibility leave raw coordinates and cameras unchanged', async ({page}) => {
  await open(page,'fa');
  await pickOption(page, 'numeric-lon-unit', 'degrees'); await page.getByTestId('numeric-lon').fill('123.123456789');
  await page.getByTestId('numeric-lat').fill('-45.123456789'); await page.getByTestId('numeric-add-point').click();
  const id = await page.evaluate(() => window.__SAL_DEBUG__!.construction().order[0]!);
  const before = await page.evaluate(id => ({ point:window.__SAL_DEBUG__!.point(id), observer:window.__SAL_DEBUG__!.observer() }),id);
  await pickOption(page, 'coordinate-precision', '2');
  await expect(page.getByTestId('coord-equatorial')).toContainText('123.12°'); await expect(page.getByTestId('coord-equatorial')).toContainText('-45.12°');
  await expect(page.getByTestId('numeric-lon')).toHaveValue('123.123456789');
  expect(await page.evaluate(id => ({point:window.__SAL_DEBUG__!.point(id),observer:window.__SAL_DEBUG__!.observer()}),id)).toEqual(before);
  await page.getByTestId('view-observer').click();
  const sky = await page.evaluate(() => window.__SAL_DEBUG__!.skyCamera());
  const box = await page.getByTestId('fp-viewport').boundingBox();
  await page.getByTestId('observer-info-toggle').click(); await expect(page.getByTestId('sky-panel')).toBeHidden();
  expect(await page.evaluate(() => window.__SAL_DEBUG__!.skyCamera())).toEqual(sky);
  const expandedBox = await page.getByTestId('fp-viewport').boundingBox();
  expect(expandedBox!.height).toBeCloseTo(box!.height, 1);
  expect(expandedBox!.width).toBeGreaterThan(box!.width);
  await page.getByTestId('observer-info-toggle').click(); await expect(page.getByTestId('sky-panel')).toBeVisible();
});
