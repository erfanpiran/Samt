import { expect, test } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

test('Stage P27: frosted launch screen, clean poem-free About dialog, collapsible bodies, viewing angle presets, demo badge, precession & 3D satellite', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: 'en', appTheme: 'dark', sphereStyle: 'monochrome', immersiveTeaching: 'never' } }));
  });
  await page.goto('/index.html?debug=1');

  // Atmospheric frosted Launch Screen
  const launch = page.getByTestId('launch-screen');
  await expect(launch).toBeVisible();
  const blur = await launch.evaluate((el) => getComputedStyle(el).backdropFilter);
  expect(blur).toContain('blur');

  await page.getByTestId('launch-about').click();
  await expect(page.getByTestId('about-dialog')).toBeVisible();
  await expect(page.getByTestId('about-poem')).toHaveCount(0);
  await expect(page.getByTestId('about-contact-github')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('launch-enter').click();

  // Collapsible Sun/Moon default closed; expand cleanly
  const sunCard = page.getByTestId('body-sun');
  await expect(sunCard).not.toHaveAttribute('open', '');
  await sunCard.locator('summary').click();
  await expect(sunCard).toHaveAttribute('open', '');

  // Stellarium Demo · Under Development badge
  await expect(page.getByTestId('stellarium-demo-badge')).toContainText('Demo');

  // Viewing Angle preset strip + yaw slider
  await page.getByTestId('cam-preset-ncp').click();
  await expect.poll(async () => page.getByTestId('readout-pitch').innerText()).not.toBe('0.0°');

  // Precession bidirectional coupling
  await page.getByTestId('formula-inspector').locator('summary').click();
  await page.getByTestId('toggle-precession-cone').check();
  await page.getByTestId('precession-epoch-slider').fill('-2800');
  await page.getByTestId('precession-epoch-slider').dispatchEvent('change');
  await expect(page.getByTestId('precession-readout')).toContainText('Thuban');
  await expect(page.getByTestId('precession-gamma-marker')).toBeAttached();

  // Analytical 3D satellite overlay on Celestial Sphere
  await page.getByTestId('view-satellites').click();
  await page.getByTestId('sat-show-on-sphere').check();
  await page.getByTestId('view-sphere').click();
  await expect(page.getByTestId('sat3d-body-marker')).toBeAttached();
  await expect(page.getByTestId('sat3d-node-asc')).toBeAttached();

  // Teaching Topic 2: Polar Triangle labels visible, live verification widget rendered
  await page.getByTestId('mode-lessons').click();
  await page.getByTestId('topic-next').click();
  await expect(page.getByTestId('active-topic-title')).toContainText('Polar Triangle');
  await expect(page.getByTestId('polar-vertex-A')).toBeVisible();
  await expect(page.getByTestId('lesson-live-verification')).toContainText('Live Polar Duality');

  expect(errors).toEqual([]);
});
