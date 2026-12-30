import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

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

async function readOverlayCanvasRgba(page: Page): Promise<Uint8ClampedArray> {
  const bytes = await page.evaluate(() => {
    const ov = document.querySelector<HTMLCanvasElement>('[data-testid="earth-map-overlay"]')!;
    const c = document.createElement('canvas');
    c.width = ov.width;
    c.height = ov.height;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(ov, 0, 0);
    return Array.from(ctx.getImageData(0, 0, c.width, c.height).data);
  });
  return new Uint8ClampedArray(bytes);
}

function diffRgbaPixels(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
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

test.describe('SAMT v1.1 Stage 7C — Live Overlay Canvas Stack, NE50m Atlas, Portaled Layers Popover & Centered Lessons', () => {
  test('Projections: isolated stacking order, no default clutter dots, Caspian Sea water blue, and live sequential overlay-canvas diffs', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('earth-map-overlay')).toBeVisible();
    await page.waitForTimeout(180);

    // 1. Compositor stacking invariants (guards against WebGL overpainting 2D overlays on Windows GPUs)
    const stack = await page.evaluate(() => {
      const vp = document.querySelector<HTMLElement>('[data-testid="proj-viewport"]')!;
      const gl = document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!;
      const ov = document.querySelector<HTMLCanvasElement>('[data-testid="earth-map-overlay"]')!;
      const svg = document.querySelector<SVGSVGElement>('[data-testid="earth-map-svg"]')!;
      return {
        isolation: getComputedStyle(vp).isolation,
        glZ: Number(getComputedStyle(gl).zIndex),
        ovZ: Number(getComputedStyle(ov).zIndex),
        svgZ: Number(getComputedStyle(svg).zIndex),
        ovW: ov.width,
        ovH: ov.height,
        glW: gl.width,
        glH: gl.height,
        namedCount: document.querySelectorAll('[data-named]').length,
      };
    });
    expect(stack.isolation).toBe('isolate');
    expect(stack.ovW).toBeGreaterThan(200);
    expect(stack.ovH).toBeGreaterThan(100);
    expect(stack.ovZ).toBeGreaterThan(stack.glZ);
    expect(stack.svgZ).toBeGreaterThan(stack.ovZ);
    // Zero messy default preset/named dots on the map
    expect(stack.namedCount).toBe(0);

    // 2. Caspian Sea (41.5°N, 50.5°E) renders unmistakable water blue with NE 1:50m atlas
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
      return { r: d[0]!, g: d[1]!, b: d[2]!, a: d[3]! };
    });
    expect(caspian.a).toBeGreaterThan(200);
    expect(caspian.b).toBeGreaterThan(caspian.g + 10);
    expect(caspian.b).toBeGreaterThan(caspian.r + 20);

    // 3. Toggle ALL 8 vector overlays OFF first, then ON sequentially WITHOUT reloading — assert direct overlay-canvas pixel diff!
    const vectorToggles = [
      'toggle-map-graticule',
      'toggle-map-tz',
      'toggle-map-capitals',
      'toggle-map-qibla',
      'toggle-map-satellite',
      'toggle-map-gc-path',
      'toggle-map-tissot',
      'toggle-map-circles',
    ] as const;

    for (const id of vectorToggles) {
      const btn = page.getByTestId(id);
      if ((await btn.getAttribute('aria-pressed')) === 'true') await btn.click();
    }
    await page.waitForTimeout(120);

    for (const id of vectorToggles) {
      const before = await readOverlayCanvasRgba(page);
      await page.getByTestId(id).click();
      await page.waitForTimeout(120);
      const after = await readOverlayCanvasRgba(page);
      const changed = diffRgbaPixels(before, after);
      expect(changed, `${id} must draw non-zero pixels directly onto earth-map-overlay`).toBeGreaterThan(30);
    }

    expect(errors).toEqual([]);
  });

  test('Full-Screen Layers button opens portaled fs-layers-popover inside viewport across Sphere, Projections, Observer & Sundial', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'dark');
    await page.getByTestId('header-focus-toggle').click();
    await expect(page.getByTestId('focus-studio-hud')).toBeVisible();

    for (const viewId of ['sphere', 'map', 'observer', 'gnomon'] as const) {
      await page.getByTestId(`focus-view-${viewId}`).click();
      await page.waitForTimeout(120);

      const trigger = page.getByTestId('fs-layers-toggle');
      await trigger.click();
      const popover = page.getByTestId('fs-layers-popover');
      await expect(popover, `fs-layers-popover visible on ${viewId}`).toBeVisible();

      const info = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('[data-testid="fs-layers-popover"]')!;
        const r = el.getBoundingClientRect();
        return {
          inBody: el.parentElement === document.body,
          zIndex: Number(getComputedStyle(el).zIndex),
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
          vw: window.innerWidth,
          vh: window.innerHeight,
        };
      });
      expect(info.inBody, `${viewId} popover portaled to document.body`).toBe(true);
      expect(info.zIndex).toBeGreaterThanOrEqual(800);
      expect(info.width).toBeGreaterThan(120);
      expect(info.height).toBeGreaterThan(80);
      expect(info.left).toBeGreaterThanOrEqual(0);
      expect(info.top).toBeGreaterThanOrEqual(0);
      expect(info.right).toBeLessThanOrEqual(info.vw);
      expect(info.bottom).toBeLessThanOrEqual(info.vh);

      // Escape cleanly closes popover without exiting Full Screen
      await page.keyboard.press('Escape');
      await expect(popover).toHaveCount(0);
      await expect(page.getByTestId('focus-studio-hud')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('Guided Lessons step pill numbers and proof card numbers are centered in EN (LTR) and FA (RTL)', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    for (const cfg of [
      { lang: 'en' as const, w: 1440, h: 900 },
      { lang: 'fa' as const, w: 1440, h: 900 },
      { lang: 'en' as const, w: 390, h: 844 },
    ]) {
      await page.setViewportSize({ width: cfg.w, height: cfg.h });
      await openApp(page, cfg.lang, 'light');
      await page.getByTestId('mode-lessons').click();
      if (cfg.w < 768) {
        const sheetBtn = page.locator('.mobile-sheet-bar__btn').first();
        if (await sheetBtn.isVisible().catch(() => false)) await sheetBtn.click();
      }
      await expect(page.getByTestId('guided-lessons-panel')).toBeVisible();
      await page.waitForTimeout(120);

      const offsets = await page.evaluate(() => {
        const pills = Array.from(document.querySelectorAll<HTMLElement>('.lesson-pill')).map((el) => {
          const span = el.querySelector<HTMLElement>('.num') ?? el;
          const pr = el.getBoundingClientRect();
          const sr = span.getBoundingClientRect();
          return {
            dx: Math.abs((pr.left + pr.right) / 2 - (sr.left + sr.right) / 2),
            dy: Math.abs((pr.top + pr.bottom) / 2 - (sr.top + sr.bottom) / 2),
            text: span.textContent?.trim(),
          };
        });
        const nums = Array.from(document.querySelectorAll<HTMLElement>('.proof-card__num')).map((el) => {
          const r = el.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const tr = range.getBoundingClientRect();
          return {
            dx: Math.abs((r.left + r.right) / 2 - (tr.left + tr.right) / 2),
            dy: Math.abs((r.top + r.bottom) / 2 - (tr.top + tr.bottom) / 2),
          };
        });
        return { pills, nums };
      });
      expect(offsets.pills.length).toBe(14);
      for (const p of offsets.pills) {
        expect(p.dx, `pill ${p.text} horizontal center (${cfg.lang} ${cfg.w})`).toBeLessThanOrEqual(2);
        expect(p.dy, `pill ${p.text} vertical center (${cfg.lang} ${cfg.w})`).toBeLessThanOrEqual(2.5);
      }
      for (const n of offsets.nums) {
        expect(n.dx, `proof-card__num horizontal center (${cfg.lang} ${cfg.w})`).toBeLessThanOrEqual(2.5);
        expect(n.dy, `proof-card__num vertical center (${cfg.lang} ${cfg.w})`).toBeLessThanOrEqual(3);
      }
    }
    expect(errors).toEqual([]);
  });
});
