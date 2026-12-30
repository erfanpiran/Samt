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

async function sampleMapOverlayPng(page: Page): Promise<Uint8ClampedArray> {
  // Composite GL + 2D overlay canvas into raw RGBA bytes in-page for exact per-toggle pixel diffing!
  const bytes = await page.evaluate(() => {
    const gl = document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!;
    const ov = document.querySelector<HTMLCanvasElement>('[data-testid="earth-map-overlay"]')!;
    const w = Math.max(1, ov.width);
    const h = Math.max(1, ov.height);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(gl, 0, 0, w, h);
    ctx.drawImage(ov, 0, 0, w, h);
    return Array.from(ctx.getImageData(0, 0, w, h).data);
  });
  return new Uint8ClampedArray(bytes);
}

function diffPixelCount(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  const n = Math.min(a.length, b.length);
  let changed = 0;
  for (let i = 0; i < n; i += 4) {
    if (
      Math.abs(a[i]! - b[i]!) > 3 ||
      Math.abs(a[i + 1]! - b[i + 1]!) > 3 ||
      Math.abs(a[i + 2]! - b[i + 2]!) > 3 ||
      Math.abs(a[i + 3]! - b[i + 3]!) > 3
    ) {
      changed += 1;
    }
  }
  return changed;
}

function rectsOverlap(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }): boolean {
  const pad = 1;
  return (
    a.x + pad < b.x + b.width &&
    a.x + a.width - pad > b.x &&
    a.y + pad < b.y + b.height &&
    a.y + a.height - pad > b.y
  );
}

test.describe('SAMT v1.1 Stage 7A — Accurate World Map, Pixel-Diff Overlays, Point Color/UX, Satellite Bugs & Sundial Merge', () => {
  test('Caspian Sea (41.5°N, 50.5°E) renders water blue (NOT land green) and side panel holds controls outside Full Screen', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('projections-side-panel')).toBeVisible();
    await expect(page.getByTestId('projection-gl-canvas')).toBeVisible();

    // Sample the rendered WebGL map pixel right in the center of the Caspian Sea (41.5°N, 50.5°E)!
    await page.getByTestId('toggle-map-graticule').click(); // turn off grid so we sample pure map color
    await page.getByTestId('toggle-map-sun').click(); // ensure no marker covers Caspian
    await page.getByTestId('toggle-map-observer').click();
    await page.waitForTimeout(120);

    const caspian = await page.evaluate(() => {
      const svg = document.querySelector<SVGSVGElement>('[data-testid="earth-map-svg"]')!;
      const gl = document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!;
      const pt = new DOMPoint(50.5, -41.5).matrixTransform(svg.getScreenCTM()!);
      const rect = gl.getBoundingClientRect();
      const px = Math.round(((pt.x - rect.left) / rect.width) * gl.width);
      const py = Math.round(((pt.y - rect.top) / rect.height) * gl.height);
      const c = document.createElement('canvas');
      c.width = gl.width;
      c.height = gl.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(gl, 0, 0);
      const d = ctx.getImageData(px, py, 1, 1).data;
      return { r: d[0]!, g: d[1]!, b: d[2]!, a: d[3]!, px, py };
    });
    expect(caspian.a).toBeGreaterThan(200);
    // Water blue strictly exceeds land green: B > G + 10 and B > R + 20!
    expect(caspian.b, `Caspian pixel ${JSON.stringify(caspian)}`).toBeGreaterThan(caspian.g + 10);
    expect(caspian.b, `Caspian pixel ${JSON.stringify(caspian)}`).toBeGreaterThan(caspian.r + 20);

    // Side panel disappears cleanly in Full Screen and floating bottom bar appears.
    await page.getByTestId('projections-fullscreen-btn').click();
    await expect(page.getByTestId('projections-side-panel')).toHaveCount(0);
    await expect(page.getByTestId('projections-layer-bar')).toBeVisible();
    await page.getByTestId('focus-exit').click();
    await expect(page.getByTestId('projections-side-panel')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Every projection overlay toggle produces a real non-zero composite pixel diff', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('earth-map-overlay')).toBeVisible();
    await page.waitForTimeout(150);

    const toggles = [
      'toggle-map-graticule',
      'toggle-map-tz',
      'toggle-map-terminator',
      'toggle-map-twilight',
      'toggle-map-capitals',
      'toggle-map-qibla',
      'toggle-map-satellite',
      'toggle-map-gc-path',
      'toggle-map-tissot',
      'toggle-map-circles',
    ] as const;

    // Normalize all to OFF first so every assertion measures OFF -> ON cleanly!
    for (const id of toggles) {
      const btn = page.getByTestId(id);
      if ((await btn.getAttribute('aria-pressed')) === 'true') await btn.click();
    }
    await page.waitForTimeout(150);
    const vpBefore = (await page.getByTestId('proj-viewport').boundingBox())!;

    for (const id of toggles) {
      const before = await sampleMapOverlayPng(page);
      await page.getByTestId(id).click();
      await page.waitForTimeout(120);
      const after = await sampleMapOverlayPng(page);
      const changed = diffPixelCount(before, after);
      expect(changed, `${id} must visibly change pixels`).toBeGreaterThan(25);
      // Map viewport must NOT shrink when overlays/readouts turn on!
      const vpNow = (await page.getByTestId('proj-viewport').boundingBox())!;
      expect(Math.abs(vpNow.height - vpBefore.height), `${id} keeps viewport height stable`).toBeLessThanOrEqual(2);
    }
    expect(errors).toEqual([]);
  });

  test('Point color swatch applies end-to-end (exact & click), circle tools hide Add Point and show inline Radius', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'dark');

    // Select pink swatch, place exact point, verify marker dot & label both use pink token
    await page.getByTestId('point-swatch-pink').click();
    await page.getByTestId('numeric-lon').fill('2');
    await page.getByTestId('numeric-lat').fill('20');
    await page.getByTestId('numeric-add-point').click();

    const firstColors = await page.evaluate(() => {
      const pt = document.querySelector('.cpoint')!;
      const dot = pt.querySelector('.cpoint__dot')!;
      const lbl = pt.querySelector('.cpoint__label')!;
      return {
        dataColor: pt.getAttribute('data-color'),
        dotBg: getComputedStyle(dot).backgroundColor,
        lblColor: getComputedStyle(lbl).color,
      };
    });
    expect(firstColors.dataColor).toBe('pink');
    expect(firstColors.dotBg).toBe(firstColors.lblColor);

    // Switch to green swatch and click directly on sphere -> click-on-sphere inherits green!
    await page.getByTestId('point-swatch-green').click();
    await page.locator('[data-tool="point"]').click();
    const box = (await page.locator('canvas.sphere-canvas').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.48);
    await expect(page.locator('.cpoint[data-color="green"]')).toHaveCount(1);

    // Great Circle & Small Circle tools hide Add Point and put Radius inline!
    await page.locator('[data-tool="great-circle"]').click();
    await expect(page.getByTestId('numeric-add-point')).toHaveCount(0);
    await expect(page.getByTestId('numeric-add-gc')).toBeVisible();

    await page.locator('[data-tool="small-circle"]').click();
    await expect(page.getByTestId('numeric-add-point')).toHaveCount(0);
    await expect(page.getByTestId('numeric-add-sc')).toBeVisible();
    await expect(page.getByTestId('numeric-radius')).toBeVisible();
    const latBox = (await page.getByTestId('numeric-lat').boundingBox())!;
    const radBox = (await page.getByTestId('numeric-radius').boundingBox())!;
    expect(Math.abs(radBox.y - latBox.y)).toBeLessThan(20);
    expect(errors).toEqual([]);
  });

  test('Satellites: InlineEditableNumber stays synced after preset/slider updates, and Full Screen has zero overlap at 1440×900 and 390×844', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'dark');
    await page.getByTestId('view-satellites').click();

    // Load GEO preset -> click inclination & altitude inline editors -> must open with live GEO values!
    await page.getByTestId('sat-preset-geo').click();
    await page.getByTestId('sat-view-i-val').click();
    await expect(page.getByTestId('sat-view-i-val-input')).toHaveValue('0');
    await page.getByTestId('sat-view-i-val-input').press('Escape');

    // Load Molniya preset -> must open with live Molniya inclination (63.4)!
    await page.getByTestId('sat-preset-molniya').click();
    await page.getByTestId('sat-view-i-val').click();
    await expect(page.getByTestId('sat-view-i-val-input')).toHaveValue('63.4');
    await page.getByTestId('sat-view-i-val-input').press('Escape');

    // Move slider -> inline editor opens with exact updated slider value!
    await page.getByTestId('sat-view-raan').fill('123');
    await page.getByTestId('sat-view-raan-val').click();
    await expect(page.getByTestId('sat-view-raan-val-input')).toHaveValue('123');
    await page.getByTestId('sat-view-raan-val-input').press('Escape');

    // Full-Screen zero-overlap check at 1440×900
    await page.getByTestId('sat-fullscreen-toggle').click();
    await page.getByTestId('sat-fs-drawer-toggle').click();
    await page.waitForTimeout(150);
    const rectsD = await page.evaluate(() => {
      const g = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().toJSON();
      return {
        focusTop: g('.focus-hud__top'),
        topbar: g('.sat-studio__topbar'),
        hud: g('[data-testid="sat-fs-hudbar"]'),
        drawer: g('[data-testid="sat-fs-drawer"]'),
        tel: g('[data-testid="sat-fs-telemetry"]'),
        focusTime: g('[data-testid="focus-time-pill"]'),
      };
    });
    expect(rectsOverlap(rectsD.focusTop, rectsD.topbar), '1440 focusTop vs topbar').toBe(false);
    expect(rectsOverlap(rectsD.topbar, rectsD.hud), '1440 topbar vs hud').toBe(false);
    expect(rectsOverlap(rectsD.hud, rectsD.drawer), '1440 hud vs drawer').toBe(false);
    expect(rectsOverlap(rectsD.drawer, rectsD.tel), '1440 drawer vs tel').toBe(false);
    expect(rectsOverlap(rectsD.tel, rectsD.focusTime), '1440 tel vs focusTime').toBe(false);

    // Full-Screen zero-overlap check at 390×844
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const rectsM = await page.evaluate(() => {
      const g = (sel: string) => document.querySelector(sel)!.getBoundingClientRect().toJSON();
      return {
        focusTop: g('.focus-hud__top'),
        topbar: g('.sat-studio__topbar'),
        hud: g('[data-testid="sat-fs-hudbar"]'),
        tel: g('[data-testid="sat-fs-telemetry"]'),
        focusTime: g('[data-testid="focus-time-pill"]'),
      };
    });
    expect(rectsOverlap(rectsM.focusTop, rectsM.topbar), '390 focusTop vs topbar').toBe(false);
    expect(rectsOverlap(rectsM.tel, rectsM.focusTime), '390 tel vs focusTime').toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    expect(errors).toEqual([]);
  });

  test('Sundial merged Instrument & Parts popover works cleanly in normal & Full-Screen modes', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-gnomon').click();
    await page.getByTestId('gnomon-instrument-toggle').click();
    await expect(page.getByTestId('gnomon-instrument-popover')).toBeVisible();
    await page.getByTestId('gnomon-base-style').locator('[data-option-value="marble"]').click();
    await page.getByTestId('gnomon-object-style').locator('[data-option-value="fin"]').click();
    await page.getByTestId('gnomon-part-2d').uncheck();
    await expect(page.getByTestId('gnomon-svg')).toHaveCount(0);
    await page.getByTestId('gnomon-fullscreen-toggle').click();
    await expect(page.getByTestId('gnomon-instrument-popover')).toBeVisible();
    await page.getByTestId('gnomon-part-2d').check();
    await expect(page.getByTestId('gnomon-svg')).toBeVisible();
    await page.getByTestId('focus-exit').click();
    await expect(page.getByTestId('projection-gl-canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('Projections still supports side-panel pickOption across projections in FA RTL', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'fa', 'red');
    await page.getByTestId('view-map').click();
    await pickOption(page, 'projection-select', 'orthographic');
    await expect(page.getByTestId('earth-map-svg')).toHaveAttribute('data-projection', 'orthographic');
    expect(errors).toEqual([]);
  });
});
