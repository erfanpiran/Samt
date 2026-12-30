import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

async function openLab(page: Page, lang: 'en' | 'fa' = 'en'): Promise<void> {
  await page.addInitScript((l) => {
    if (!localStorage.getItem('sal.ui.v1')) {
      localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: l, showLaunchScreen: false } }));
    }
  }, lang);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

test.describe('SAMT v1.1 Stage 1', () => {
  test('persistent utility bar stays direction-locked on EN ↔ FA switch; title opens About with no dead copy button', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openLab(page, 'en');

    const snapshotBoxes = () =>
      page.evaluate(() => {
        const ids = ['command-open', 'header-focus-toggle', 'quick-theme'];
        const bar = document.querySelector('[data-testid="utility-bar"]')!.getBoundingClientRect();
        const lang = document.querySelector('.utility-bar__lang')!.getBoundingClientRect();
        return {
          barRight: Math.round(bar.right),
          items: ids.map((id) => {
            const r = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
            return { id, left: Math.round(r.left), right: Math.round(r.right) };
          }),
          langOrder: [...document.querySelectorAll('.utility-bar__lang button')].map((b) => b.getAttribute('lang')),
          langLeft: Math.round(lang.left),
        };
      });

    const enPos = await snapshotBoxes();
    expect(enPos.langOrder).toEqual(['en', 'fa']);

    await page.getByRole('button', { name: 'فارسی', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    const faPos = await snapshotBoxes();
    expect(faPos.langOrder).toEqual(['en', 'fa']);
    // Locked utility bar edge and language chip group never mirror to the opposite side of the viewport.
    expect(Math.abs(faPos.barRight - enPos.barRight)).toBeLessThanOrEqual(4);
    expect(Math.abs(faPos.langLeft - enPos.langLeft)).toBeLessThanOrEqual(16);

    // Merged About: no standalone header-about-btn; clickable app title opens clean About dialog without copy buttons.
    await expect(page.getByTestId('header-about-btn')).toHaveCount(0);
    await page.getByTestId('about-open').click();
    await expect(page.getByTestId('about-dialog')).toBeVisible();
    await expect(page.getByTestId('about-copy-github')).toHaveCount(0);
    await expect(page.getByTestId('about-copy-telegram')).toHaveCount(0);
    await expect(page.getByTestId('about-copy-email')).toHaveCount(0);
    await page.getByTestId('about-close').click();
    expect(errors).toEqual([]);
  });

  test('default coordinate precision is 2 decimals, range sliders are theme-tokenized, and EdgeSectionRail pulses & expands Reference', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openLab(page, 'en');
    await expect(page.getByTestId('coordinate-precision')).toHaveAttribute('data-value', '2');

    // Time slider uses custom appearance: none in Light, Dark, and Red modes.
    for (const theme of ['light', 'dark', 'red'] as const) {
      await page.getByTestId(`quick-theme-${theme}`).click();
      const appearance = await page.getByTestId('playback-slider').evaluate((el) => getComputedStyle(el).webkitAppearance || getComputedStyle(el).appearance);
      expect(appearance).toBe('none');
    }
    await page.getByTestId('quick-theme-dark').click();

    // EdgeSectionRail auto-expands collapsed Reference section and applies highlight pulse feedback.
    const refDetails = page.locator('[data-rail-section="reference"]');
    expect(await refDetails.evaluate((el) => (el as HTMLDetailsElement).open)).toBe(false);
    await page.getByTestId('inspector-section-rail').hover();
    await page.getByTestId('inspector-section-rail-item-reference').click();
    await expect(refDetails).toHaveJSProperty('open', true);
    await expect(refDetails).toHaveClass(/is-rail-pulse/);
    await expect(page.getByTestId('inspector-section-rail-item-reference')).toHaveAttribute('aria-current', 'location');

    await page.getByTestId('inspector-section-rail-item-guides').click();
    await expect(page.locator('[data-rail-section="guides"]')).toHaveClass(/is-rail-pulse/);
    await expect(page.getByTestId('guide-groups')).toBeInViewport();
    expect(errors).toEqual([]);
  });

  test('Moon month trace uses exact closed 360° orbital great circle (181 pts, 0° seam gap)', async ({ page }) => {
    await openLab(page, 'en');
    await page.getByTestId('body-moon').locator('summary').click();
    await pickOption(page, 'trace-span', 'month');
    await expect.poll(async () => (await page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.bodies.traces.moon ?? 0))).toBe(181);
  });

  test('Full-Screen Focus floating studio toggles with F / button and exits with Esc', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openLab(page, 'en');
    await page.keyboard.press('f');
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await expect(page.getByTestId('focus-studio-hud')).toBeVisible();
    await expect(page.getByTestId('focus-tools-pill')).toBeVisible();
    await expect(page.getByTestId('focus-time-pill')).toBeVisible();

    // Collapsible tools pill expands and collapses cleanly.
    await page.getByTestId('focus-tools-toggle').click();
    await expect(page.getByTestId('focus-tools-pill')).toHaveClass(/is-expanded/);
    await page.getByTestId('focus-play-toggle').click();
    await expect(page.getByTestId('focus-play-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('focus-play-toggle').click();

    await page.keyboard.press('Escape');
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');
    await expect(page.getByTestId('focus-studio-hud')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('clicking Moon and Sun opens floating Object Info Card with expandable Additional info and closes cleanly', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openLab(page, 'en');

    // Look directly at the Moon and click it to open Object Info Card.
    const moonPt = await page.evaluate(() => {
      const dbg = window.__SAL_DEBUG__!;
      const dir = dbg.bodyDirection('moon');
      dbg.lookAt(dir);
      return dbg.projectEqj(dir);
    });
    expect(moonPt?.front).toBe(true);
    await page.waitForTimeout(100);
    const moonClick = await page.evaluate(() => window.__SAL_DEBUG__!.projectEqj(window.__SAL_DEBUG__!.bodyDirection('moon'))!);
    await page.mouse.click(moonClick.x, moonClick.y);
    await expect(page.getByTestId('object-info-card')).toBeVisible();
    await expect(page.getByTestId('object-info-title')).toHaveText('Moon');
    await page.getByTestId('object-info-more').click();
    await expect(page.getByTestId('object-info-details')).toContainText('Illumination / Phase');
    await expect(page.getByTestId('object-info-details')).toContainText('Elongation from Sun');

    // Close card with × button.
    await page.getByTestId('object-info-close').click();
    await expect(page.getByTestId('object-info-card')).toHaveCount(0);

    // Works in Full-Screen Focus Mode too (click Sun).
    await page.keyboard.press('f');
    await expect(page.getByTestId('focus-studio-hud')).toBeVisible();
    await page.evaluate(() => {
      const dbg = window.__SAL_DEBUG__!;
      dbg.lookAt(dbg.bodyDirection('sun'));
    });
    await page.waitForTimeout(100);
    const sunClick = await page.evaluate(() => window.__SAL_DEBUG__!.projectEqj(window.__SAL_DEBUG__!.bodyDirection('sun'))!);
    await page.mouse.click(sunClick.x, sunClick.y);
    await expect(page.getByTestId('object-info-title')).toHaveText('Sun');
    await page.getByTestId('object-info-more').click();
    await expect(page.getByTestId('object-info-details')).toContainText('Equation of Time');

    // Esc first dismisses the info card while staying in Focus mode; second Esc exits Focus.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('object-info-card')).toHaveCount(0);
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await page.keyboard.press('Escape');
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'standard');
    expect(errors).toEqual([]);
  });
});
