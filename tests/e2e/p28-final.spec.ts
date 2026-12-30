import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers';

async function openLab(page: Page, lang: 'en' | 'fa'): Promise<void> {
  await page.goto(`/?debug&skipLaunch=1&lang=${lang}`);
  await page.waitForSelector('canvas.sphere-canvas');
  if (lang === 'en') await page.getByRole('button', { name: 'English' }).click();
  else await page.getByRole('button', { name: 'فارسی' }).click();
}

test.describe('Stage P28 final polish, rail, magnetic snap, Teaching width & Persian terms', () => {
  test('header About button, official SAMT subtitle, and Samt GitHub link', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await openLab(page, 'en');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SAMT — Spherical Astronomy Modeling Toolkit');

    await expect(page.getByTestId('header-about-btn')).toHaveCount(0);
    await page.getByTestId('about-open').click();
    await expect(page.getByTestId('about-dialog')).toBeVisible();
    await expect(page.getByTestId('about-dialog')).toContainText('Spherical Astronomy Modeling Toolkit');
    await expect(page.getByTestId('about-contact-github')).toBeVisible();
    await expect(page.getByTestId('about-copy-github')).toHaveCount(0);
    await page.getByTestId('about-close').click();
    await expect(page.getByTestId('about-dialog')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('EdgeSectionRail expands on hover and scrolls Inspector to Guide Lines', async ({ page }) => {
    await openLab(page, 'en');
    const rail = page.getByTestId('inspector-section-rail');
    await expect(rail).toBeVisible();
    await rail.hover();
    await expect(rail).toHaveClass(/is-expanded/);
    await page.getByTestId('inspector-section-rail-item-guides').click();
    await expect(page.getByTestId('guide-groups')).toBeInViewport();
  });

  test('magnetic snap commits exact P coordinates when clicking within 5° of P', async ({ page }) => {
    await openLab(page, 'en');
    await page.locator('[data-tool="point"]').click();

    const nearP = await page.evaluate(() => {
      const dbg = window.__SAL_DEBUG__!;
      // Look directly at a slight offset from P so P is centered on the front hemisphere
      dbg.lookAt([0.4, 0, 0.9165]);
      return dbg.projectEqj([Math.sin((4.5 * Math.PI) / 180), 0, Math.cos((4.5 * Math.PI) / 180)]);
    });
    expect(nearP?.front).toBe(true);
    await page.waitForTimeout(150);
    const pt = await page.evaluate(() =>
      window.__SAL_DEBUG__!.projectEqj([Math.sin((4.5 * Math.PI) / 180), 0, Math.cos((4.5 * Math.PI) / 180)]),
    );
    await page.mouse.move(pt!.x, pt!.y);
    await expect(page.getByTestId('snap-ring-tag')).toBeVisible();
    await page.mouse.click(pt!.x, pt!.y);

    const check = await page.evaluate(() => {
      const dbg = window.__SAL_DEBUG__!;
      const id = dbg.construction().order[0]!;
      const eqj = dbg.point(id)?.eqj ?? null;
      const ncpDate = dbg.marker('ncp-date');
      const ang = (a: readonly [number, number, number], b: readonly [number, number, number]) =>
        Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
      if (!eqj) return null;
      const dJ2000 = ang(eqj, [0, 0, 1]);
      const dDate = ncpDate ? ang(eqj, ncpDate) : Infinity;
      return { eqj, minErrRad: Math.min(dJ2000, dDate) };
    });
    expect(check).not.toBeNull();
    expect(check!.minErrRad).toBeLessThan(1e-7);
  });

  test('Teaching default width fits proofs comfortably without resizing; Under Construction placeholder visible', async ({ page }) => {
    await openLab(page, 'en');
    await page.getByTestId('formula-inspector').locator('summary').click();
    await expect(page.getByTestId('under-construction-placeholder')).toContainText('Under Construction');

    await page.getByTestId('mode-lessons').click();
    const box = await page.getByTestId('guided-lessons-panel').boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(350);
    await expect(page.getByTestId('teaching-section-rail')).toBeVisible();

    await page.getByTestId('mode-olympiad').click();
    await expect(page.getByTestId('olympiad-section-rail')).toBeVisible();
  });

  test('super-minimal mode enlarges icons and hit targets', async ({ page }) => {
    await openLab(page, 'en');
    await page.getByTestId('control-center-open').click();
    await page.getByTestId('verbosity-mode').getByRole('button', { name: 'Icons' }).click();
    await page.getByTestId('control-center-close').click();
    await expect(page.locator('html')).toHaveAttribute('data-verbosity', 'super-minimal');

    const toolBox = await page.locator('[data-tool="point"]').boundingBox();
    const iconBox = await page.locator('[data-tool="point"] svg').boundingBox();
    expect(toolBox?.height ?? 0).toBeGreaterThanOrEqual(38);
    expect(iconBox?.width ?? 0).toBeGreaterThanOrEqual(20);
  });

  test('Persian equinox/solstice labels use standard astronomical terminology and SceneExport renders cleanly', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await openLab(page, 'fa');
    await page.getByTestId('view-experiments').click();
    await page.getByTestId('exp-card-analemma-events').click();
    await pickOption(page, 'event-kind', 'march-equinox');
    await expect(page.getByTestId('event-kind')).toContainText('اعتدال بهاری');
    await pickOption(page, 'event-kind', 'june-solstice');
    await expect(page.getByTestId('event-kind')).toContainText('انقلاب تابستانی');
    await pickOption(page, 'event-kind', 'september-equinox');
    await expect(page.getByTestId('event-kind')).toContainText('اعتدال پاییزی');
    await pickOption(page, 'event-kind', 'december-solstice');
    await expect(page.getByTestId('event-kind')).toContainText('انقلاب زمستانی');

    await page.getByTestId('view-sphere').click();
    await page.getByTestId('control-center-open').click();
    await page.getByTestId('cc-tab-export').click();
    await page.getByTestId('export-preview-button').click();
    await expect(page.getByTestId('export-preview')).toBeVisible();
    await page.getByTestId('control-center-close').click();
    expect(errors).toEqual([]);
  });
});
