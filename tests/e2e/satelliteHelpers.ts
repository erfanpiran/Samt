import { expect, type Page } from '@playwright/test';
export async function openSatellitePanel(page: Page) { await page.getByTestId('satellite-panel').locator(':scope > summary').click(); }
export async function addClassicalSatellite(page: Page) {
  await openSatellitePanel(page); await page.getByTestId('sat-add').click(); await page.getByTestId('sat-name').fill('Educational satellite');
  await page.getByTestId('sat-save').click(); await expect(page.getByTestId('sat-readout')).toBeVisible();
  await expect(page.locator('.satellite-overlay .cpoint')).toHaveCount(1);
}
