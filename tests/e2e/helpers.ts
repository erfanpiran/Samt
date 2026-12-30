import type { Browser, Locator, Page } from '@playwright/test';

/** Selects an option from a SegmentedControl, Radix SelectField, or native <select>. */
export async function pickOption(
  page: Page,
  target: string | Locator,
  choice: string | { label: string },
): Promise<void> {
  const loc = typeof target === 'string' ? page.getByTestId(target) : target;
  const tag = await loc.evaluate((el) => el.tagName.toLowerCase());
  if (tag === 'select') {
    await loc.selectOption(choice);
    return;
  }
  const role = await loc.getAttribute('role');
  if (role === 'group') {
    if (typeof choice === 'string') {
      await loc.locator(`[data-option-value="${choice}"]`).click();
    } else {
      await loc.getByRole('button', { name: choice.label, exact: true }).click();
    }
    return;
  }
  await loc.click();
  if (target === 'projection-select') {
    const picker = page.getByTestId('projection-picker-panel');
    await picker.waitFor({ state: 'visible' });
    if (typeof choice === 'string') {
      await picker.locator(`[data-option-value="${choice}"]`).click();
    } else {
      await picker.locator('[data-option-value]').filter({ hasText: choice.label }).first().click();
    }
    await picker.waitFor({ state: 'hidden' });
    return;
  }
  const menu = page.locator('[data-sal-overlay="select"]');
  await menu.waitFor({ state: 'visible' });
  if (typeof choice === 'string') {
    await menu.locator(`[data-option-value="${choice}"]`).click();
  } else {
    await menu.locator('[data-option-value]').filter({ hasText: choice.label }).first().click();
  }
  await menu.waitFor({ state: 'hidden' });
}

export interface PixelAnalysis {
  readonly width: number;
  readonly height: number;
  /** Bounding box of every pixel that is not (near) pure white. */
  readonly box: { left: number; top: number; right: number; bottom: number } | null;
  readonly cornersWhite: boolean;
  readonly nonWhiteCount: number;
}

/** Decodes a PNG in a blank page (no extra dependency) and analyses its pixels. */
export async function analyzePng(browser: Browser, png: Buffer, whiteThreshold = 250, expectedCorner: readonly [number, number, number] = [255, 255, 255]): Promise<PixelAnalysis> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(
      async ({ base64, threshold, expected }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        ctx.drawImage(image, 0, 0);
        const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        let left = width;
        let top = height;
        let right = -1;
        let bottom = -1;
        let count = 0;
        const isWhite = (i: number): boolean => (data[i] ?? 0) >= threshold && (data[i + 1] ?? 0) >= threshold && (data[i + 2] ?? 0) >= threshold;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            if (!isWhite((y * width + x) * 4)) {
              count += 1;
              if (x < left) left = x;
              if (x > right) right = x;
              if (y < top) top = y;
              if (y > bottom) bottom = y;
            }
          }
        }
        const corner = (x: number, y: number): boolean => {
          const i = (y * width + x) * 4;
          return data[i] === expected[0] && data[i + 1] === expected[1] && data[i + 2] === expected[2];
        };
        return {
          width,
          height,
          box: right < 0 ? null : { left, top, right, bottom },
          cornersWhite: corner(0, 0) && corner(width - 1, 0) && corner(0, height - 1) && corner(width - 1, height - 1),
          nonWhiteCount: count,
        };
      },
      { base64: png.toString('base64'), threshold: whiteThreshold, expected: expectedCorner },
    );
  } finally {
    await page.close();
  }
}

/** Hides overlays so a screenshot of the viewport contains only the 3D scene. */
export async function hideOverlays(page: Page): Promise<void> {
  // Inline <style> is refused by the strict CSP (by design); the CSSOM is allowed.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        for (const element of document.querySelectorAll<HTMLElement>('.stage__toolbar, .stage__hint, .stage__legend, .sphere-labels, .mode-badge, .construction-overlay, .body-overlay, .viewport-dock, .canvas-watermark')) {
          element.style.display = 'none';
        }
        // Let ResizeObserver resize the WebGL canvas and the demand-rendered loop repaint it.
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

export function collectConsoleProblems(page: Page): string[] {
  const problems: string[] = [];
  const softwareGl = process.env['SAL_E2E_SOFTWARE_GL'] === '1';
  page.on('console', (message) => {
    const text = message.text();
    if (softwareGl && message.type() === 'warning' && /GPU stall due to ReadPixels|glBlitFramebuffer: Blit feedback loop/.test(text)) return;
    if (message.type() === 'error' || message.type() === 'warning') problems.push(`[${message.type()}] ${text}`);
  });
  page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));
  return problems;
}
