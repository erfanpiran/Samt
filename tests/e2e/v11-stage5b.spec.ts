import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function openApp(page: Page, lang: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light'): Promise<void> {
  await page.addInitScript(
    ([l, t]) => {
      if (!localStorage.getItem('sal.ui.v1')) {
        localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: l, appTheme: t, showLaunchScreen: false } }));
      }
    },
    [lang, theme] as const,
  );
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
}

async function analyzeDataUrl(page: Page, dataUrl: string) {
  return page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let opaque = 0;
    let transparent = 0;
    let chromatic = 0;
    let blueDominant = 0;
    let redViolation = 0;
    const distinctBuckets = new Set<string>();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]!;
      const g = d[i + 1]!;
      const b = d[i + 2]!;
      const a = d[i + 3]!;
      if (a < 20) {
        transparent += 1;
        continue;
      }
      opaque += 1;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 10) chromatic += 1;
      if (b > r + 15) blueDominant += 1;
      if (r < g * 2 || r < b * 2) redViolation += 1;
      distinctBuckets.add(`${r >> 4},${g >> 4},${b >> 4}`);
    }
    return {
      width: c.width,
      height: c.height,
      opaque,
      transparent,
      chromaticFrac: opaque ? chromatic / opaque : 0,
      blueDominantFrac: opaque ? blueDominant / opaque : 0,
      redViolationFrac: opaque ? redViolation / opaque : 0,
      distinctColors: distinctBuckets.size,
    };
  }, dataUrl);
}

async function currentMapDataUrl(page: Page): Promise<string> {
  const engine = await page.getByTestId('proj-viewport').getAttribute('data-proj-engine');
  if (engine === 'webgl') {
    return page.evaluate(() => document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!.toDataURL('image/png'));
  }
  return (await page.getByTestId('builtin-map-image').getAttribute('href')) ?? '';
}

test.describe('SAMT v1.1 Stage 5B — Projections, Sundial, Experiments & Satellites', () => {
  test('Projections: full-color inverse-warped world map across projections & polar/oblique centers + Full-Screen picker/layer bar', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('earth-map-svg')).toBeVisible();

    // Check several projections (cylindrical, pseudocylindrical, azimuthal disk, polar/oblique).
    for (const id of ['equirectangular', 'mollweide', 'orthographic', 'stereographic', 'hammer-aitoff'] as const) {
      await pickOption(page, 'projection-select', id);
      await expect(page.getByTestId('earth-map-svg')).toHaveAttribute('data-projection', id);
      const href = await currentMapDataUrl(page);
      expect(href).toMatch(/^data:image\/png;base64,.+/);
      const stats = await analyzeDataUrl(page, href!);
      expect(stats.opaque, `${id} opaque`).toBeGreaterThan(2000);
      expect(stats.chromaticFrac, `${id} full-color non-monochrome`).toBeGreaterThan(0.8);
      expect(stats.distinctColors, `${id} ocean/land/coast palette`).toBeGreaterThanOrEqual(4);
      if (id === 'mollweide' || id === 'orthographic' || id === 'hammer-aitoff') {
        expect(stats.transparent, `${id} alpha mask outside domain`).toBeGreaterThan(1000);
      }
    }

    // Polar aspect still renders full-color & transparent outside hemisphere.
    await pickOption(page, 'projection-select', 'orthographic');
    await page.getByTestId('aspect-north').click();
    const northHref = await currentMapDataUrl(page);
    const northStats = await analyzeDataUrl(page, northHref!);
    expect(northStats.chromaticFrac).toBeGreaterThan(0.7);
    expect(northStats.transparent).toBeGreaterThan(1000);

    // Enter Full-Screen mode and confirm visual Projection Picker AND bottom icon-pill layer bar both work.
    await page.getByTestId('projections-fullscreen-btn').click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await expect(page.getByTestId('projection-select')).toBeVisible();
    await expect(page.getByTestId('projections-layer-bar')).toBeVisible();
    await pickOption(page, 'projection-select', 'sinusoidal');
    await expect(page.getByTestId('earth-map-svg')).toHaveAttribute('data-projection', 'sinusoidal');
    await page.getByTestId('toggle-map-tz').click();
    await expect(page.getByTestId('toggle-map-tz')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('map-tz-overlay')).toBeAttached();
    await page.getByTestId('toggle-map-tissot').click();
    await expect(page.getByTestId('map-tissot')).toBeAttached();
    await page.getByTestId('focus-exit').click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');

    // Red Night-Vision map obeys R >= 2*G and R >= 2*B strictly.
    await page.getByTestId('quick-theme-red').click();
    const redHref = await currentMapDataUrl(page);
    const redStats = await analyzeDataUrl(page, redHref!);
    expect(redStats.redViolationFrac).toBe(0);
    expect(redStats.blueDominantFrac).toBe(0);

    // Observer view hides "view direction" readout details by default.
    await page.getByTestId('quick-theme-light').click();
    await page.getByTestId('view-observer').click();
    await expect(page.getByTestId('fp-readout')).toBeHidden();
    await page.getByTestId('look-details-toggle').click();
    await expect(page.getByTestId('fp-readout')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Sundial: base/gnomon style switching, collapsible settings, icon controls & Full-Screen mode', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-gnomon').click();
    await expect(page.getByTestId('gnomon-3d-canvas')).toBeVisible();
    await expect(page.getByTestId('gnomon-svg')).toHaveClass(/gnomon-2d-modern/);

    // Merged Instrument & Parts popover switches base & object styles cleanly.
    await page.getByTestId('gnomon-instrument-toggle').click();
    await expect(page.getByTestId('gnomon-instrument-popover')).toBeVisible();
    for (const base of ['marble', 'slate', 'astrolabe', 'walnut'] as const) {
      await page.getByTestId('gnomon-base-style').locator(`[data-option-value="${base}"]`).click();
      await expect(page.getByTestId('gnomon-base-style').locator(`[data-option-value="${base}"]`)).toHaveAttribute('aria-pressed', 'true');
    }
    for (const obj of ['fin', 'obelisk', 'ring', 'rod'] as const) {
      await page.getByTestId('gnomon-object-style').locator(`[data-option-value="${obj}"]`).click();
      await expect(page.getByTestId('gnomon-object-style').locator(`[data-option-value="${obj}"]`)).toHaveAttribute('aria-pressed', 'true');
    }

    // Advanced parameters start collapsed and open on demand.
    await expect(page.getByTestId('gnomon-height-slider')).toBeHidden();
    await page.locator('[data-testid="gnomon-advanced-details"] > summary').click();
    await expect(page.getByTestId('gnomon-height-slider')).toBeVisible();
    await expect(page.getByTestId('gnomon-dial-mode')).toBeVisible();

    // Full-Screen mode toggles cleanly and hides side panel.
    await page.getByTestId('gnomon-fullscreen-toggle').click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await expect(page.getByTestId('gnomon-panel')).toHaveCount(0);
    await expect(page.getByTestId('gnomon-3d-canvas')).toBeVisible();
    await page.getByTestId('focus-exit').click();
    await expect(page.getByTestId('gnomon-panel')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Experiments: visual launchpad cards launch directly into interactive labs and integrated Eclipse simulator', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-experiments').click();
    await expect(page.getByTestId('exp-cards-grid')).toBeVisible();

    // Direct launch into integrated Eclipse simulator inside Experiments (standalone tab merged in Stage 6B).
    await page.getByTestId('exp-card-eclipses').click();
    await expect(page.getByTestId('exp-embedded-eclipse')).toBeVisible();
    await expect(page.getByTestId('eclipse-workspace')).toBeVisible();

    // Return to Experiments Hub and launch moved Octant Triangle directly on sphere.
    await page.getByTestId('exp-back-hub').click();
    await page.getByTestId('exp-card-solstice-gnomon').click();
    await expect(page.getByTestId('oly-lab-gnomon-3d')).toBeVisible();
    await page.getByTestId('exp-back-hub').click();
    await page.locator('[data-example="octant"]').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-view', 'sphere');
    await expect(page.getByTestId('angle-sum')).toContainText('270');

    expect(errors).toEqual([]);
  });

  test('Satellites: zoom & pan controls work on both 2D diagrams, name & color selection stay intact', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-satellites').click();

    await expect(page.getByTestId('sat-diagram-svg')).toHaveAttribute('data-zoom', '1.00');
    await page.getByTestId('sat-ellipse-zoom-in').click();
    const ez1 = Number(await page.getByTestId('sat-diagram-svg').getAttribute('data-zoom'));
    expect(ez1).toBeGreaterThan(1.1);
    await page.getByTestId('sat-ellipse-zoom-out').click();
    await page.getByTestId('sat-ellipse-zoom-reset').click();
    await expect(page.getByTestId('sat-diagram-svg')).toHaveAttribute('data-zoom', '1.00');

    await expect(page.getByTestId('sat-polar-radar')).toHaveAttribute('data-zoom', '1.00');
    await page.getByTestId('sat-radar-zoom-in').click();
    const rz1 = Number(await page.getByTestId('sat-polar-radar').getAttribute('data-zoom'));
    expect(rz1).toBeGreaterThan(1.1);
    await page.getByTestId('sat-radar-zoom-reset').click();
    await expect(page.getByTestId('sat-polar-radar')).toHaveAttribute('data-zoom', '1.00');

    // Name editing & color swatch selection remain prominent and live.
    const nameInput = page.getByLabel('Satellite name');
    await nameInput.fill('SAMT-Test');
    await expect(page.getByTestId('sat-list')).toContainText('SAMT-Test');
    const secondSwatch = page.locator('.sat-swatch').nth(2);
    await secondSwatch.click();
    await expect(secondSwatch).toHaveClass(/is-active/);

    expect(errors).toEqual([]);
  });

  test('Mobile 390x844 FA RTL: zero horizontal overflow across all Stage 5B views', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page, 'fa', 'dark');

    for (const v of ['map', 'gnomon', 'experiments', 'satellites'] as const) {
      await page.getByTestId(`view-${v}`).click();
      await page.waitForTimeout(100);
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(sw, `overflow on mobile ${v}`).toBeLessThanOrEqual(391);
    }

    expect(errors).toEqual([]);
  });
});
