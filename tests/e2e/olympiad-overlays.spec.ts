import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers';

async function open(page: Page, language: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light') {
  await page.addInitScript(({ language, theme }) => {
    localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language, appTheme: theme } }));
  }, { language, theme });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

test('Stage P18: Formula Inspector toggles P–Z–X triangle, triple Sun paths, twilight circles and highlights arcs', async ({ page }) => {
  await open(page, 'en', 'light');
  await page.locator('[data-testid="formula-inspector"] > summary').click();
  await expect(page.getByTestId('formula-cosine')).toBeVisible();
  await expect(page.getByTestId('formula-parallactic')).toBeVisible();
  await expect(page.getByTestId('formula-dip')).toBeVisible();

  await page.getByTestId('toggle-pzx').check();
  await page.getByTestId('toggle-triple-sun').check();
  await page.getByTestId('toggle-twilight-circles').check();

  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.olympiad)).toMatchObject({
    pzxArcs: 3,
    triplePaths: 3,
    twilightCircles: 3,
    almucantar: 0,
    areaFill: 0,
    greatCircle: 0,
    precessionCone: 0,
    rateVector: 0,
  });
  await expect(page.getByTestId('pzx-vertex-P')).toBeVisible();
  await expect(page.getByTestId('pzx-vertex-Z')).toBeVisible();
  await expect(page.getByTestId('pzx-vertex-X')).toBeVisible();

  await page.getByTestId('formula-cosine').click();
  await expect(page.getByTestId('formula-cosine')).toHaveClass(/is-highlighted/);
  await expect(page.getByTestId('formula-clear-highlight')).toBeVisible();

  await pickOption(page, 'olympiad-threshold', '-18');
  await expect(page.getByTestId('formula-diurnal')).toContainText('H₀=');
  await page.getByTestId('formula-clear-highlight').click();
  await expect(page.getByTestId('formula-clear-highlight')).toHaveCount(0);

  // Switch to Observer view and verify twilight toggle works cleanly without errors
  await page.getByTestId('view-observer').click();
  await expect(page.getByTestId('fp-viewport')).toBeVisible();
});

test('Stage P18: Map terminator/twilight, Experiments EoT curve, and Gnomon conic/sundial overlays', async ({ page }) => {
  await open(page, 'fa', 'dark');
  await page.getByTestId('view-map').click();
  await page.getByTestId('toggle-map-terminator').click();
  await page.getByTestId('toggle-map-twilight').click();
  await expect(page.getByTestId('map-terminator')).toBeAttached();
  await expect(page.getByTestId('map-twilight')).toBeAttached();

  await page.getByTestId('view-experiments').click();
  await page.getByTestId('exp-card-analemma-events').click();
  await page.getByTestId('toggle-eot-chart').check();
  await expect(page.getByTestId('eot-svg')).toBeVisible();
  await expect(page.getByTestId('eot-live-readout')).toContainText('min');

  await page.getByTestId('view-gnomon').click();
  await expect(page.getByTestId('gnomon-conic')).toBeVisible();
  await page.getByTestId('gnomon-advanced-details').locator('> summary').click();
  await page.getByTestId('toggle-sundial-lines').check();
  await expect(page.getByTestId('gnomon-sundial-lines')).toBeVisible();
});

test('Stage P18: observing-red mode keeps overlays legible and non-blue', async ({ page }) => {
  await open(page, 'en', 'red');
  await page.locator('[data-testid="formula-inspector"] > summary').click();
  await page.getByTestId('toggle-pzx').check();
  await page.getByTestId('toggle-triple-sun').check();
  await page.getByTestId('toggle-twilight-circles').check();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.olympiad.pzxArcs)).toBe(3);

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
});
