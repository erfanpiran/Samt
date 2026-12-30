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

async function analyzeCanvas(page: Page) {
  return page.evaluate(() => {
    const src = document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!;
    const c = document.createElement('canvas');
    c.width = src.width;
    c.height = src.height;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(src, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const px = (x: number, y: number) => {
      const i = (y * c.width + x) * 4;
      return [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!] as const;
    };
    let opaque = 0;
    let chromatic = 0;
    let redViolation = 0;
    for (let i = 0; i < d.length; i += 16) {
      const r = d[i]!;
      const g = d[i + 1]!;
      const b = d[i + 2]!;
      const a = d[i + 3]!;
      if (a < 20) continue;
      opaque += 1;
      if (Math.max(r, g, b) - Math.min(r, g, b) > 10) chromatic += 1;
      if (r < g * 2 || r < b * 2) redViolation += 1;
    }
    return {
      width: c.width,
      height: c.height,
      opaque,
      chromaticFrac: opaque ? chromatic / opaque : 0,
      redViolationFrac: opaque ? redViolation / opaque : 0,
      cornersAlpha: [
        px(2, 2)[3],
        px(c.width - 3, 2)[3],
        px(2, c.height - 3)[3],
        px(c.width - 3, c.height - 3)[3],
      ],
    };
  });
}

test.describe('SAMT v1.1 Stage 6A — Alt Fix, Full Screen, WebGL Projections, Observer & Inline Edits', () => {
  test('Full Screen rename, bare Alt does not flash/hide chrome, and Full-Screen Layers popover toggles overlays', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');

    // Renamed "Full Screen" (no stale "Focus" button label)
    await expect(page.getByTestId('header-focus-toggle')).toContainText('Full Screen');
    await expect(page.getByTestId('dock-focus-toggle')).toContainText('Full Screen');

    // Bare Alt key presses never hide header or switch layout
    await page.keyboard.press('Alt');
    await page.keyboard.press('Alt');
    await expect(page.locator('.header')).toBeVisible();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');

    // Enter Full Screen and use Layers popover
    await page.getByTestId('header-focus-toggle').click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await expect(page.getByTestId('fs-layers-toggle')).toBeVisible();
    await page.getByTestId('fs-layers-toggle').click();
    await expect(page.getByTestId('fs-layers-popover')).toBeVisible();

    // Switch to Observer inside Full Screen and toggle mini-globe from Layers popover
    await page.getByTestId('focus-view-observer').click();
    await expect(page.getByTestId('fs-toggle-obs-globe')).toBeVisible();
    await expect(page.locator('.stage')).toHaveAttribute('data-globe', 'on');
    await page.getByTestId('fs-toggle-obs-globe').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-globe', 'off');
    await page.getByTestId('fs-toggle-obs-globe').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-globe', 'on');

    // Exit Full Screen
    await page.getByTestId('focus-exit').click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');
    expect(errors).toEqual([]);
  });

  test('Projections WebGL engine: clean alpha=0 corners, Red invariant, strict Satellite toggle & World Capitals popover', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('earth-map-svg')).toBeVisible();
    const engine = await page.getByTestId('proj-viewport').getAttribute('data-proj-engine');
    expect(engine).toBe('webgl');

    // Mollweide & Orthographic corners are cleanly alpha=0 outside projection domain
    for (const id of ['mollweide', 'orthographic'] as const) {
      await pickOption(page, 'projection-select', id);
      const stats = await analyzeCanvas(page);
      expect(stats.opaque, `${id} opaque`).toBeGreaterThan(2000);
      expect(stats.chromaticFrac, `${id} chromatic`).toBeGreaterThan(0.75);
      expect(stats.cornersAlpha.every((a) => a === 0), `${id} transparent corners`).toBe(true);
    }

    // Back to Equirectangular: Satellite toggle strictly controls map-sat-overlay (0 when off, 1 when on)
    await pickOption(page, 'projection-select', 'equirectangular');
    const satBtn = page.getByTestId('toggle-map-satellite');
    const initialPressed = await satBtn.getAttribute('aria-pressed');
    if (initialPressed === 'true') {
      await satBtn.click();
    }
    await expect(satBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByTestId('map-sat-overlay')).toHaveCount(0);
    await satBtn.click();
    await expect(satBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('map-sat-overlay')).toHaveCount(1);
    await satBtn.click();
    await expect(page.getByTestId('map-sat-overlay')).toHaveCount(0);

    // Capitals toggle + click Tokyo on map opens popover & sets observer location
    await page.getByTestId('toggle-map-capitals').click();
    await expect(page.getByTestId('map-capitals-overlay')).toHaveCount(1);
    const pt = await page.evaluate(() => {
      const svg = document.querySelector<SVGSVGElement>('[data-testid="earth-map-svg"]')!;
      const p = new DOMPoint(139.6503, -35.6762).matrixTransform(svg.getScreenCTM()!);
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(pt.x, pt.y);
    await expect(page.getByTestId('capital-popover')).toContainText('Tokyo');
    await page.getByTestId('capital-set-observer').click();
    await expect(page.getByTestId('observer-lat')).toHaveValue(/35\.676/);

    // Red Night-Vision invariant in WebGL shader
    await page.getByTestId('quick-theme-red').click();
    const redStats = await analyzeCanvas(page);
    expect(redStats.redViolationFrac).toBe(0);
    expect(errors).toEqual([]);
  });

  test('Observer View: compact corner mini-globe (no full-width top strip), hide/show toggle & Full-Screen panel', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-observer').click();
    await expect(page.getByTestId('fp-viewport')).toBeVisible();

    const vpBox = (await page.getByTestId('fp-viewport').boundingBox())!;
    const globeBox = (await page.getByTestId('sphere-viewport').boundingBox())!;
    // Mini-globe is a compact corner card, NOT a full-width top strip!
    expect(globeBox.width).toBeLessThan(320);
    expect(globeBox.height).toBeLessThan(320);
    expect(vpBox.height).toBeGreaterThan(500);
    expect(globeBox.y).toBeGreaterThan(vpBox.y + 150);

    // Toggle mini-globe hidden/visible via dedicated Observer Control Panel
    await page.getByTestId('obs-toggle-globe').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-globe', 'off');
    await expect(page.getByTestId('sphere-viewport')).toBeHidden();
    await page.getByTestId('obs-toggle-globe').click();
    await expect(page.getByTestId('sphere-viewport')).toBeVisible();

    // Quick capital picker changes observer site
    await pickOption(page, 'obs-capital-picker', 'london');
    await expect(page.getByTestId('obs-site-lat')).toContainText('51.507');

    // Dedicated Observer panel toggles in Full Screen too
    await page.getByTestId('header-focus-toggle').click();
    await expect(page.getByTestId('sky-panel')).toBeVisible();
    await page.getByTestId('obs-panel-close').click();
    await expect(page.getByTestId('sky-panel')).toBeHidden();
    await page.getByTestId('obs-floating-controls-toggle').click();
    await expect(page.getByTestId('sky-panel')).toBeVisible();
    await page.getByTestId('focus-exit').click();

    expect(errors).toEqual([]);
  });

  test('Satellites: natural click-to-edit inline numeric fields commit exact orbital parameters', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-satellites').click();

    // Click inclination inline value, enter exact 63.4°, press Enter
    await page.getByTestId('sat-view-i-val').click();
    const incInput = page.getByTestId('sat-view-i-val-input');
    await expect(incInput).toBeFocused();
    await incInput.fill('63.4');
    await incInput.press('Enter');
    await expect(page.getByTestId('sat-view-i-val')).toContainText('63.40°');

    // Click altitude inline value and verify Persian digits commit cleanly
    await page.getByTestId('sat-view-alt-val').click();
    const altInput = page.getByTestId('sat-view-alt-val-input');
    await altInput.fill('۵۵۰');
    await altInput.press('Enter');
    await expect(page.getByTestId('sat-view-alt-val')).toContainText('550.0');

    // Escape cancels without mutating
    await page.getByTestId('sat-view-e-val').click();
    const eInput = page.getByTestId('sat-view-e-val-input');
    await eInput.fill('0.55');
    await eInput.press('Escape');
    await expect(page.getByTestId('sat-view-e-val')).not.toContainText('0.55');

    expect(errors).toEqual([]);
  });

  test('Mobile 390x844 FA RTL: zero horizontal overflow across Stage 6A views', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page, 'fa', 'dark');

    for (const v of ['map', 'observer', 'gnomon', 'satellites'] as const) {
      await page.getByTestId(`view-${v}`).click();
      await page.waitForTimeout(100);
      if (v === 'map') {
        await expect(page.getByTestId('earth-map-svg')).toBeVisible();
      }
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(sw, `overflow on mobile ${v}`).toBeLessThanOrEqual(391);
    }
    expect(errors).toEqual([]);
  });
});
