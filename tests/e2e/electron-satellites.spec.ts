import { expect, test } from '@playwright/test';
import refs from '../fixtures/satellite-references.json';
import { launchApp, closeApp } from './electronApp';
import { addClassicalSatellite } from './satelliteHelpers';
import { pickOption } from './helpers';

test('native Electron satellite modes run offline under the production CSP, existing screenshot and scene export remain available', async () => {
  const {app,page}=await launchApp();
  try {
    const errors:string[]=[]; page.on('pageerror',e=>errors.push(e.message));
    await page.context().setOffline(true);
    await addClassicalSatellite(page); await page.getByTestId('sat-center').click(); await page.getByTestId('sat-track').check();
    await page.getByTestId('scene-export-open').click(); await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible(); await page.getByTestId('scene-export-close').click();
    await page.getByTestId('sat-add').click(); await page.getByTestId('sat-name').fill('Vallado 6251'); await pickOption(page, 'sat-mode', 'tle'); await page.getByTestId('sat-source').fill(refs.passSearch.lines.join('\n')); await page.getByTestId('sat-save').click();
    await page.getByTestId('time-utc').fill('2006-06-25 19:46:44'); await page.getByTestId('time-utc-apply').click();
    await page.getByTestId('sat-passes').click(); await expect(page.getByTestId('sat-pass-results')).toBeVisible();
    expect(await page.getByTestId('sat-pass-results').locator('.satellite-pass').count()).toBeGreaterThan(0);
    await expect(page.locator('.satellite-overlay .cpoint')).toHaveCount(2); expect(errors).toEqual([]);
  } finally { await closeApp(app); }
});
