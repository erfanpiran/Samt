import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

async function openExperiments(page: Page, lang: 'en' | 'fa' = 'en', theme: 'light' | 'dark' | 'red' = 'light'): Promise<void> {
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
  await page.getByTestId('view-experiments').click();
  await expect(page.getByTestId('exp-cards-grid')).toBeVisible();
}

test.describe('SAMT v1.1 Stage 4/6B — Hands-On Olympiad Experiments Studio', () => {
  test('all 5 Olympiad labs launch from hub, configure instruments, record measurements & grade answers in Lab Notebook', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await openExperiments(page, 'en', 'light');

    const labs = [
      { id: 'solstice-gnomon', ans: '2.083' },
      { id: 'conic-analemmatic', ans: '0.2839' },
      { id: 'horizon-dip', ans: '74.45' },
      { id: 'noon-pv-eot', ans: '70.26' },
      { id: 'kepler-coverage', ans: '42.44' },
    ] as const;

    let count = 0;
    for (const lab of labs) {
      await page.getByTestId(`exp-card-${lab.id}`).click();
      await page.getByTestId(`lab-preset-${lab.id}`).click();
      if (lab.id === 'horizon-dip') await expect(page.getByTestId('oly-dip-svg')).toBeVisible();
      if (lab.id === 'kepler-coverage') await expect(page.getByTestId('oly-sat-svg')).toBeVisible();
      if (lab.id === 'solstice-gnomon' || lab.id === 'conic-analemmatic' || lab.id === 'noon-pv-eot') {
        await expect(page.getByTestId('oly-lab-gnomon-3d')).toBeVisible();
      }
      await page.getByTestId('lab-record-btn').click();
      count += 1;
      await expect(page.getByTestId('lab-log-table').locator('tbody tr')).toHaveCount(count);

      await page.getByTestId('exp-nb-check').click();
      await page.getByTestId('lab-answer-input').fill('999');
      await page.getByTestId('lab-check-btn').click();
      await expect(page.getByTestId('lab-check-feedback')).toContainText('Off by');
      await page.getByTestId('lab-answer-input').fill(lab.ans);
      await page.getByTestId('lab-check-btn').click();
      await expect(page.getByTestId('lab-check-feedback')).toContainText('Correct!');

      await page.getByTestId('exp-back-hub').click();
      await expect(page.getByTestId('exp-cards-grid')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('renders FA RTL Red night-vision and mobile 390x844 with zero overflow', async ({ page }) => {
    const errors = collectConsoleProblems(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await openExperiments(page, 'fa', 'red');

    await page.getByTestId('exp-card-horizon-dip').click();
    await expect(page.getByTestId('oly-dip-svg')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    expect(errors).toEqual([]);
  });
});
