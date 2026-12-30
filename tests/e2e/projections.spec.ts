import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function openProjections(page: Page, lang: 'en' | 'fa' = 'en'): Promise<void> {
  await page.addInitScript((l) => {
    if (!localStorage.getItem('sal.ui.v1')) {
      localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: l, showLaunchScreen: false } }));
    }
  }, lang);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await page.getByTestId('view-map').click();
  await expect(page.getByTestId('earth-map-svg')).toBeVisible();
}

const ALL_IDS = [
  'equirectangular',
  'lambert-cylindrical',
  'mercator',
  'stereographic',
  'gnomonic',
  'lambert-azimuthal',
  'azimuthal-equidistant',
  'orthographic',
  'mollweide',
  'hammer-aitoff',
  'sinusoidal',
] as const;

async function activeMapDataUrl(page: Page): Promise<string> {
  const engine = await page.getByTestId('proj-viewport').getAttribute('data-proj-engine');
  if (engine === 'webgl') {
    return page.evaluate(() => document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!.toDataURL('image/png'));
  }
  const custom = page.getByTestId('custom-map-image');
  if ((await custom.count()) > 0) return (await custom.getAttribute('href')) ?? '';
  return (await page.getByTestId('builtin-map-image').getAttribute('href')) ?? '';
}

test.describe('Stage 2 Projections / تسطیح Studio', () => {
  test('view tab is renamed to Projections / تسطیح and switches cleanly across all 11 projections', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openProjections(page, 'en');
    await expect(page.getByTestId('view-map')).toContainText('Projections');

    for (const id of ALL_IDS) {
      await pickOption(page, 'projection-select', id);
      await expect(page.getByTestId('earth-map-svg')).toHaveAttribute('data-projection', id);
      expect(await activeMapDataUrl(page)).toMatch(/^data:image\/png;base64,.+/);
    }

    // Stereographic plane offset slider and formula drawer work cleanly.
    await pickOption(page, 'projection-select', 'stereographic');
    await expect(page.getByTestId('stereo-offset-slider')).toBeVisible();
    await page.getByTestId('proj-formula-toggle').click();
    await expect(page.getByTestId('stereo-circle-params')).toContainText('r₀=');
    await page.getByTestId('aspect-north').click();
    await page.getByTestId('aspect-south').click();
    await page.getByTestId('aspect-observer').click();
    await page.getByTestId('proj-reset-view').click();

    await page.getByRole('button', { name: 'فارسی', exact: true }).click();
    await expect(page.getByTestId('view-map')).toContainText('تسطیح');
    expect(errors).toEqual([]);
  });

  test('toggles Time Zones, Terminator, Twilight, Qibla, Tissot indicatrix, and Circles demo', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openProjections(page, 'en');
    await pickOption(page, 'projection-select', 'mollweide');
    await page.getByTestId('toggle-map-tz').click();
    await expect(page.getByTestId('map-tz-overlay')).toBeAttached();
    await page.getByTestId('toggle-map-terminator').click();
    await expect(page.getByTestId('map-terminator')).toBeAttached();
    await page.getByTestId('toggle-map-twilight').click();
    await expect(page.getByTestId('map-twilight')).toBeAttached();
    await page.getByTestId('toggle-map-qibla').click();
    await expect(page.getByTestId('map-qibla-readout')).toContainText('Qibla:');
    await page.getByTestId('toggle-map-tissot').click();
    await expect(page.getByTestId('map-tissot')).toBeAttached();
    await page.getByTestId('toggle-map-circles').click();
    await expect(page.getByTestId('map-circles-demo')).toBeAttached();
    expect(errors).toEqual([]);
  });

  test('uploads a synthetic equirectangular PNG and warps it live across projections', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openProjections(page, 'en');

    // Generate a 128x64 gradient + checker equirectangular PNG in-browser.
    const pngBase64 = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      for (let y = 0; y < 64; y += 1) {
        for (let x = 0; x < 128; x += 1) {
          ctx.fillStyle = ((x >> 3) + (y >> 3)) % 2 === 0 ? `rgb(${Math.round((x / 127) * 255)}, ${Math.round((y / 63) * 255)}, 140)` : '#1e3a5f';
          ctx.fillRect(x, y, 1, 1);
        }
      }
      return c.toDataURL('image/png').split(',')[1]!;
    });

    const builtinUrl = await activeMapDataUrl(page);
    await page.getByTestId('map-upload-input').setInputFiles({
      name: 'synthetic-equir.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBase64, 'base64'),
    });

    await expect.poll(() => activeMapDataUrl(page)).not.toBe(builtinUrl);
    const eqHref = await activeMapDataUrl(page);
    expect(eqHref).toMatch(/^data:image\/png;base64,.+/);

    await pickOption(page, 'projection-select', 'hammer-aitoff');
    await expect(page.getByTestId('earth-map-svg')).toHaveAttribute('data-projection', 'hammer-aitoff');
    const hammerHref = await activeMapDataUrl(page);
    expect(hammerHref).not.toBe(eqHref);

    await page.getByTestId('map-upload-reset').click();
    await expect(page.getByTestId('custom-map-image')).toHaveCount(0);
    await expect(page.getByTestId('map-upload-reset')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('renders cleanly in Dark/Red themes and mobile 390x844 with zero overflow', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openProjections(page, 'fa');
    await pickOption(page, 'projection-select', 'lambert-azimuthal');
    await page.getByTestId('toggle-map-tissot').click();
    for (const theme of ['dark', 'red'] as const) {
      await page.getByTestId(`quick-theme-${theme}`).click();
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(sw).toBeLessThanOrEqual(391);
    }
    expect(errors).toEqual([]);
  });
});
