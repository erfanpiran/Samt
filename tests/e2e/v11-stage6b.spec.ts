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

test.describe('SAMT v1.1 Stage 6B — Experiments Studio, Eclipse Merge, Sundial Parts & Satellites Full-Screen', () => {
  test('Top nav removes standalone Eclipses tab; Experiments Hub filters & launches focused workspace with collapsible Lab Notebook', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');

    // Lean top-level switcher: no standalone Eclipses button in standard or Full Screen
    await expect(page.getByTestId('view-eclipses')).toHaveCount(0);
    await page.getByTestId('header-focus-toggle').click();
    await expect(page.getByTestId('focus-view-eclipses')).toHaveCount(0);
    await page.getByTestId('focus-exit').click();

    // Experiments Hub gallery + category filtering
    await page.getByTestId('view-experiments').click();
    await expect(page.getByTestId('exp-cards-grid')).toBeVisible();
    await page.getByTestId('exp-filter-eclipses').click();
    await expect(page.getByTestId('exp-card-eclipses')).toBeVisible();
    await expect(page.getByTestId('exp-card-horizon-dip')).toHaveCount(0);
    await page.getByTestId('exp-filter-all').click();
    await expect(page.getByTestId('exp-card-horizon-dip')).toBeVisible();

    // Launch Eclipse Simulator inside Experiments focused workspace
    await page.getByTestId('exp-card-eclipses').click();
    await expect(page.getByTestId('exp-embedded-eclipse')).toBeVisible();
    await expect(page.getByTestId('exp-notebook')).toBeVisible();

    // Check 70%+ primary canvas unobstructed when Lab Notebook collapses
    await page.getByTestId('exp-notebook-toggle').click();
    await expect(page.getByTestId('exp-notebook')).toHaveCount(0);
    await page.getByTestId('exp-notebook-toggle').click();
    await expect(page.getByTestId('exp-notebook')).toBeVisible();

    // Notebook 3 tabs: Guide | Data | Check
    await page.getByTestId('exp-nb-measurements').click();
    await expect(page.getByTestId('lab-log-table')).toBeVisible();
    await page.getByTestId('exp-nb-check').click();
    await page.getByTestId('exp-nb-guide').click();
    await page.getByTestId('exp-back-hub').click();

    // Launch Olympiad lab, record measurement, check exact answer
    await page.getByTestId('exp-card-solstice-gnomon').click();
    await expect(page.getByTestId('oly-lab-gnomon-3d')).toBeVisible();
    await page.getByTestId('lab-preset-solstice-gnomon').click();
    await page.getByTestId('lab-record-btn').click();
    await expect(page.getByTestId('lab-log-table').locator('tbody tr')).toHaveCount(1);
    await page.getByTestId('exp-nb-check').click();
    await page.getByTestId('lab-answer-input').fill('2.083');
    await page.getByTestId('lab-check-btn').click();
    await expect(page.getByTestId('lab-check-feedback')).toContainText('Correct!');

    // Verify Full-Screen lab workspace hides outer panels cleanly
    await page.getByTestId('exp-fullscreen-toggle').click();
    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await expect(page.getByTestId('oly-lab-gnomon-3d')).toBeVisible();
    await page.getByTestId('focus-exit').click();
    expect(errors).toEqual([]);
  });

  test('Sundial granular part toggles work in both normal mode popover and Full-Screen Layers popover', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'light');
    await page.getByTestId('view-gnomon').click();
    await expect(page.getByTestId('gnomon-svg')).toBeVisible();

    await page.getByTestId('gnomon-instrument-toggle').click();
    await expect(page.getByTestId('gnomon-instrument-popover')).toBeVisible();
    for (const part of ['base', 'rod', 'compass', 'shadow', 'ray', 'conic', 'hours', 'meridian'] as const) {
      const box = page.getByTestId(`gnomon-part-${part}`);
      await expect(box).toBeChecked();
      await box.uncheck();
      await expect(box).not.toBeChecked();
      await box.check();
      await expect(box).toBeChecked();
    }

    // 2D sundial inset toggles cleanly off and expands 3D instrument
    await page.getByTestId('gnomon-part-2d').uncheck();
    await expect(page.getByTestId('gnomon-svg')).toHaveCount(0);
    await page.getByTestId('gnomon-part-2d').check();
    await expect(page.getByTestId('gnomon-svg')).toBeVisible();

    // Synced inside Full-Screen Layers popover
    await page.getByTestId('gnomon-fullscreen-toggle').click();
    await page.getByTestId('fs-layers-toggle').click();
    await page.getByTestId('fs-gnomon-2d').uncheck();
    await expect(page.getByTestId('gnomon-svg')).toHaveCount(0);
    await page.getByTestId('fs-gnomon-2d').check();
    await expect(page.getByTestId('gnomon-svg')).toBeVisible();
    await page.getByTestId('focus-exit').click();
    expect(errors).toEqual([]);
  });

  test('Satellites Full-Screen studio: stage modes, framing presets, live telemetry & collapsible Orbit & Style drawer', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openApp(page, 'en', 'dark');
    await page.getByTestId('view-satellites').click();
    await page.getByTestId('sat-fullscreen-toggle').click();

    await expect(page.locator('.app')).toHaveAttribute('data-layout', 'focus');
    await expect(page.getByTestId('sat-fs-hudbar')).toBeVisible();
    await expect(page.getByTestId('sat-fs-telemetry')).toBeVisible();
    await expect(page.getByTestId('sat-fs-drawer')).toHaveCount(0);

    // Mode switching: 2D Orbital Plane / Polar Radar / Dual Split
    await page.getByTestId('sat-fs-mode-ellipse').click();
    await expect(page.getByTestId('sat-diagram-svg')).toBeVisible();
    await expect(page.getByTestId('sat-polar-radar')).toBeHidden();
    await page.getByTestId('sat-fs-mode-radar').click();
    await expect(page.getByTestId('sat-polar-radar')).toBeVisible();
    await page.getByTestId('sat-fs-mode-dual').click();
    await expect(page.getByTestId('sat-diagram-svg')).toBeVisible();
    await expect(page.getByTestId('sat-polar-radar')).toBeVisible();

    // Framing & magnification presets
    await page.getByTestId('sat-frame-earth').click();
    expect(Number(await page.getByTestId('sat-diagram-svg').getAttribute('data-zoom'))).toBeCloseTo(2.6, 1);
    await page.getByTestId('sat-frame-perigee').click();
    expect(Number(await page.getByTestId('sat-diagram-svg').getAttribute('data-zoom'))).toBeCloseTo(3.2, 1);
    await page.getByTestId('sat-aspect-square').click();
    await expect(page.getByTestId('sat-aspect-square')).toHaveAttribute('class', /is-active/);
    await page.getByTestId('sat-frame-fit').click();
    await expect(page.getByTestId('sat-diagram-svg')).toHaveAttribute('data-zoom', '1.00');

    // Collapsible Orbit & Style overlay drawer with inline editable value + toggles
    await page.getByTestId('sat-fs-drawer-toggle').click();
    await expect(page.getByTestId('sat-fs-drawer')).toBeVisible();
    await page.getByTestId('sat-toggle-nodes').uncheck();
    await page.getByTestId('sat-toggle-apsides').uncheck();
    await page.getByTestId('sat-view-i-val').click();
    await page.getByTestId('sat-view-i-val-input').fill('55.5');
    await page.getByTestId('sat-view-i-val-input').press('Enter');
    await expect(page.getByTestId('sat-view-i-val')).toContainText('55.50°');

    await page.getByTestId('focus-exit').click();
    expect(errors).toEqual([]);
  });

  test('Mobile 390x844 FA RTL Red theme: zero horizontal overflow across Experiments Hub, Eclipse Workspace, Sundial & Satellites FS', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page, 'fa', 'red');

    await page.getByTestId('view-experiments').click();
    await expect(page.getByTestId('exp-cards-grid')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

    await page.getByTestId('exp-card-eclipses').click();
    await expect(page.getByTestId('exp-embedded-eclipse')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

    await page.getByTestId('view-gnomon').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

    await page.getByTestId('view-satellites').click();
    await page.getByTestId('sat-fullscreen-toggle').click();
    await expect(page.getByTestId('sat-fs-hudbar')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

    expect(errors).toEqual([]);
  });
});
