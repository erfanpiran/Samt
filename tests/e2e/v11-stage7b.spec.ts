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

test.describe('SAMT v1.1 Stage 7B — Lessons Expansion, Olympiad Studio Overhaul & Experiment SVG Polish', () => {
  test('Lessons studio: 14 bilingual topics, reading progress, formula math & Try Live navigation', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'light');

    await page.getByTestId('mode-lessons').click();
    await expect(page.getByTestId('guided-lessons-panel')).toBeVisible();
    await expect(page.getByTestId('topic-counter')).toHaveText('1 / 14');
    await expect(page.getByTestId('lessons-progress')).toContainText('1 / 14');

    // Topic 9: Spherical Area, Excess & Solid Angle -> Try Live opens Octant on Sphere
    await page.getByTestId('topic-item-9').click();
    await expect(page.getByTestId('active-topic-title')).toContainText('Spherical Area');
    await expect(page.getByTestId('lesson-formula')).toContainText('Ω_cap');
    await expect(page.getByTestId('lesson-live-verification')).toContainText('Girard');
    await expect(page.getByTestId('lessons-progress')).toContainText('2 / 14');
    await page.getByTestId('lesson-try-live').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-view', 'sphere');

    // Topic 10: Map & Sphere Projections -> Try Live opens Projections Studio
    await page.getByTestId('topic-item-10').click();
    await expect(page.getByTestId('active-topic-title')).toContainText('Map & Sphere Projections');
    await expect(page.getByTestId('lesson-formula')).toContainText('sec²φ');
    await page.getByTestId('lesson-try-live').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-view', 'map');

    // Topic 11: Sundials -> Try Live opens 3D Sundial
    await page.getByTestId('topic-item-11').click();
    await expect(page.getByTestId('active-topic-title')).toContainText('Sundials');
    await page.getByTestId('lesson-try-live').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-view', 'gnomon');

    // Topic 12: Keplerian Orbits -> Try Live opens Satellites Studio
    await page.getByTestId('topic-item-12').click();
    await expect(page.getByTestId('active-topic-title')).toContainText('Keplerian Orbits');
    await page.getByTestId('lesson-try-live').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-view', 'satellites');

    // Persian RTL rendering check
    await page.getByRole('button', { name: 'فارسی' }).click();
    await expect(page.getByTestId('active-topic-title')).toContainText('مدارهای کپلری');
    expect(errors).toEqual([]);
  });

  test('Olympiad studio: category pills, Solved Progress Bar, Persian digits, Hint/Solution & new Area/Mercator/Stereographic grading', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'dark');

    await page.getByTestId('mode-olympiad').click();
    await expect(page.getByTestId('olympiad-lab-panel')).toBeVisible();
    await expect(page.getByTestId('olympiad-progress-count')).toContainText('0 / 31');

    // Filter to Projections & Astrolabe -> solve Mercator area distortion with Persian digits (۴ & ۲)
    await page.getByTestId('oly-cat-projections').click();
    await page.getByTestId('olympiad-problem-select').click();
    await page.locator('[data-option-value="oly-27-mercator-area-distortion"]').click();
    await expect(page.getByTestId('olympiad-problem-title')).toContainText('Mercator');
    await page.getByTestId('olympiad-show-hint').click();
    await expect(page.getByTestId('olympiad-hints-list')).toBeVisible();
    await page.getByTestId('answer-input-q27a').fill('۴');
    await page.getByTestId('answer-input-q27b').fill('۲٫۰۰');
    await page.getByTestId('olympiad-submit').click();
    await expect(page.getByTestId('grade-q27a')).toHaveAttribute('data-status', 'correct');
    await expect(page.getByTestId('grade-q27b')).toHaveAttribute('data-status', 'correct');
    await expect(page.getByTestId('olympiad-progress-count')).toContainText('1 / 31');
    await expect(page.getByTestId('olympiad-solution')).toHaveAttribute('open', '');

    // Solve Stereographic Astrolabe radius (r = 5.77 cm)
    await page.getByTestId('olympiad-problem-select').click();
    await page.locator('[data-option-value="oly-28-polar-stereographic-radius"]').click();
    await page.getByTestId('answer-input-q28a').fill('5.77');
    await page.getByTestId('olympiad-submit').click();
    await expect(page.getByTestId('grade-q28a')).toHaveAttribute('data-status', 'correct');
    await expect(page.getByTestId('olympiad-progress-count')).toContainText('2 / 31');

    // Solve Spherical Cap Solid Angle (0.8418 sr, 6.70%)
    await page.getByTestId('oly-cat-geometry').click();
    await page.getByTestId('olympiad-problem-select').click();
    await page.locator('[data-option-value="oly-25-spherical-cap-solid-angle"]').click();
    await page.getByTestId('answer-input-q25a').fill('0.8418');
    await page.getByTestId('answer-input-q25b').fill('6.70');
    await page.getByTestId('olympiad-submit').click();
    await expect(page.getByTestId('grade-q25a')).toHaveAttribute('data-status', 'correct');
    await expect(page.getByTestId('grade-q25b')).toHaveAttribute('data-status', 'correct');
    await expect(page.getByTestId('olympiad-progress-count')).toContainText('3 / 31');

    // Simulate in SAMT navigates cleanly
    await page.getByTestId('olympiad-visual-verify').click();
    await expect(page.locator('.stage')).toHaveAttribute('data-view', 'sphere');

    expect(errors).toEqual([]);
  });

  test('Non-globe Experiment SVGs render cleanly in Red Night-Vision & mobile 390x844 with zero overflow', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openApp(page, 'en', 'red');

    await page.getByTestId('view-experiments').click();
    await page.getByTestId('exp-card-horizon-dip').click();
    await expect(page.getByTestId('oly-dip-svg')).toHaveClass(/exp-svg-modern/);

    await page.getByTestId('exp-back-hub').click();
    await page.getByTestId('exp-card-kepler-coverage').click();
    await expect(page.getByTestId('oly-sat-svg')).toHaveClass(/exp-svg-modern/);

    await page.getByTestId('exp-back-hub').click();
    await page.getByTestId('exp-card-eclipses').click();
    await expect(page.getByTestId('eclipse-disks')).toHaveClass(/exp-svg-modern/);
    await expect(page.getByTestId('eclipse-geometry')).toHaveClass(/exp-svg-modern/);

    // Verify computed stroke colors in Red mode obey R >= 2*G and R >= 2*B
    const redViolations = await page.evaluate(() => {
      const checkRgb = (str: string) => {
        const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(str);
        if (!m) return false;
        const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
        if (r === 0 && g === 0 && b === 0) return false;
        return r < g * 2 || r < b * 2;
      };
      const els = Array.from(document.querySelectorAll('[data-testid="eclipse-disks"] *, [data-testid="eclipse-geometry"] *'));
      return els.filter((el) => {
        const cs = getComputedStyle(el);
        return checkRgb(cs.fill) || checkRgb(cs.stroke);
      }).length;
    });
    expect(redViolations).toBe(0);

    // Mobile 390×844 FA RTL check across Lessons, Olympiad & Experiment diagrams
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'فارسی' }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    await page.getByTestId('mode-lessons').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    await page.getByTestId('mode-olympiad').click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    expect(errors).toEqual([]);
  });
});
