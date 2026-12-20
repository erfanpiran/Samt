import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

// P05 Sun/Moon, simulation time and body-linked constructions against the built renderer (Chromium, software WebGL).

const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];

async function open(page: Page, language: 'en' | 'fa' = 'en'): Promise<void> {
  await page.addInitScript((lang) => {
    if (!window.localStorage.getItem('sal.ui.v1')) window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: lang }, version: 1 }));
  }, language);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

async function setUtc(page: Page, text: string): Promise<void> {
  await page.getByTestId('time-utc').fill(text);
  await page.getByTestId('time-utc-apply').click();
  await expect(page.getByTestId('time-utc')).toHaveValue(text);
}

const info = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!);
const observer = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.observer());
const point = (page: Page, id: string) => page.evaluate((pid) => window.__SAL_DEBUG__!.point(pid), id);

test.describe('P05 Sun, Moon and simulation time', () => {
  test('both bodies appear with origin labels, readouts, true-disk rings, traces and the enlargement legend', async ({ page }) => {
    const problems = collectConsoleProblems(page);
    await open(page);
    await setUtc(page, '2025-03-20 09:00:00'); // 12:30 in Tehran: Sun up
    await expect(page.getByTestId('time-local')).toHaveValue('2025-03-20 12:30:00');
    await expect(page.locator('.body-marker--sun .body-marker__label')).toHaveText('Sun · topocentric');
    await expect(page.locator('.body-marker--moon .body-marker__label')).toHaveText('Moon · topocentric');
    await expect(page.getByTestId('body-sun-horizon')).toHaveText('above the horizon');
    await expect(page.getByTestId('sun-state')).toContainText('Day');
    await expect(page.getByTestId('body-sun-geo')).toContainText('km');
    await expect(page.getByTestId('marker-legend')).toContainText('enlarged');
    await expect.poll(async () => (await info(page)).bodies.traces.sun ?? 0).toBe(145); // ±12 h every 10 min
    expect((await info(page)).bodies.rings).toBe(2);
    expect((await info(page)).bodyExaggeration.sun).toBeGreaterThan(2);
    await page.locator('[data-origin="geocentric"]').check();
    await expect(page.locator('.body-marker--moon .body-marker__label')).toHaveText('Moon · geocentric');
    await pickOption(page, 'trace-span', 'off');
    await expect.poll(async () => Object.keys((await info(page)).bodies.traces).length).toBe(0);
    expect(problems).toEqual([]);
  });

  test('deterministic example: the 2024-04-08 eclipse from Mazatlán shows lunar parallax', async ({ page }) => {
    await open(page);
    await page.getByTestId('example-eclipse').click();
    await expect(page.getByTestId('time-utc')).toHaveValue('2024-04-08 18:18:00');
    const topo = Number.parseFloat(await page.getByTestId('separation-topocentric').innerText());
    const geo = Number.parseFloat(await page.getByTestId('separation-geocentric').innerText());
    expect(topo).toBeLessThan(0.1);
    expect(geo).toBeGreaterThan(0.3);
    await page.getByTestId('body-moon').locator('summary').click();
    const parallax = Number.parseFloat(await page.getByTestId('body-moon-parallax').innerText());
    expect(parallax).toBeGreaterThan(0.3);
    await expect(page.getByTestId('body-sun-horizon')).toHaveText('above the horizon');
  });

  test('observer changes move the horizon and the topocentric Moon, not the geocentric Moon', async ({ page }) => {
    await open(page);
    await setUtc(page, '2025-03-20 18:30:00');
    const geoBefore = (await page.getByTestId('body-moon-geo').textContent()) ?? '';
    const parallaxBefore = (await page.getByTestId('body-moon-parallax').textContent()) ?? '';
    const topoBefore = (await page.getByTestId('body-moon-topo').textContent()) ?? '';
    await pickOption(page, 'observer-preset', 'cape-town');
    await expect(page.getByTestId('body-moon-topo')).not.toHaveText(topoBefore);
    await expect(page.getByTestId('body-moon-parallax')).not.toHaveText(parallaxBefore);
    await expect(page.getByTestId('body-moon-geo')).toHaveText(geoBefore);
  });

  test('play/pause advances time from elapsed time; steps, reset and the timeline work; bodies move', async ({ page }) => {
    const problems = collectConsoleProblems(page);
    await open(page);
    await setUtc(page, '2025-03-20 12:00:00');
    const start = (await observer(page)).utcMs;
    const moonBefore = await page.locator('.body-marker--moon').getAttribute('style');

    await pickOption(page, 'playback-step', 'hour');
    await page.getByTestId('playback-step-forward').click();
    await expect(page.getByTestId('time-utc')).toHaveValue('2025-03-20 13:00:00');
    await page.getByTestId('playback-step-back').click();
    await expect(page.getByTestId('time-utc')).toHaveValue('2025-03-20 12:00:00');

    const buildsBefore = (await info(page)).referenceGeometryBuilds;
    const framesBefore = (await info(page)).frames;
    await pickOption(page, 'playback-speed', '3600');
    await page.getByTestId('playback-toggle').click();
    await expect(page.getByTestId('playback-toggle')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(1500);
    await page.getByTestId('playback-toggle').click();
    await expect(page.getByTestId('playback-toggle')).toHaveAttribute('aria-pressed', 'false');
    const after = (await observer(page)).utcMs;
    // ≈ 1.5 h of simulated time for ≈ 1.5 s of real time (generous bounds: CI timing), independent of frame rate
    expect(after - start).toBeGreaterThan(0.8 * 3_600_000);
    expect(after - start).toBeLessThan(3 * 3_600_000);
    await page.waitForTimeout(400);
    expect((await observer(page)).utcMs).toBe(after); // paused means paused
    // playback only moved transforms: no reference geometry was rebuilt, while frames were rendered
    expect((await info(page)).referenceGeometryBuilds).toBe(buildsBefore);
    expect((await info(page)).frames).toBeGreaterThan(framesBefore + 10);
    await expect(page.locator('.body-marker--moon')).not.toHaveAttribute('style', moonBefore ?? '');

    await page.getByTestId('playback-reset').click();
    const windowStart = (await observer(page)).utcMs;
    expect(windowStart).toBeLessThanOrEqual(start);
    await page.getByTestId('playback-slider').fill('500');
    await expect.poll(async () => (await observer(page)).utcMs).toBeGreaterThan(windowStart);
    expect(problems).toEqual([]);
  });

  test('below-horizon state is clear; refraction adds an apparent altitude but keeps the geometric one', async ({ page }) => {
    await open(page);
    await setUtc(page, '2025-03-20 21:00:00'); // 00:30 Tehran: Sun below
    await expect(page.getByTestId('body-sun-horizon')).toHaveText('below the horizon');
    await expect(page.locator('.body-marker--sun')).toHaveClass(/is-below/);
    await expect(page.getByTestId('sun-state')).toContainText('Night');
    await expect(page.getByTestId('body-sun-apparent')).toHaveCount(0);
    await page.getByTestId('refraction').check();
    await page.getByTestId('body-sun').locator('summary').click();
    await expect(page.getByTestId('body-sun-apparent')).toBeVisible();
    await expect(page.getByTestId('body-sun-topo')).toContainText('altitude (geometric)');
  });

  test('snapshot vs linked body points; constructions keep their binding through playback steps', async ({ page }) => {
    await open(page);
    await setUtc(page, '2025-03-20 18:30:00');
    await pickOption(page, 'numeric-frame', 'equatorial');
    await page.getByTestId('numeric-lon').fill('5.5');
    await page.getByTestId('numeric-lat').fill('-5.39');
    await page.getByTestId('numeric-add-point').click(); // p1 inertial
    await page.getByTestId('body-moon').locator('summary').click();
    await page.getByTestId('snapshot-moon').click(); // p2 snapshot
    await expect(page.getByTestId('point-snapshot')).toContainText('Moon, topocentric');
    await page.getByTestId('linked-moon').click(); // p3 linked
    await expect(page.getByTestId('point-binding')).toContainText('Follows the Moon (topocentric)');
    const before = { p1: (await point(page, 'p1'))!.eqj, p2: (await point(page, 'p2'))!.eqj, p3: (await point(page, 'p3'))!.eqj };
    expect(before.p2).toEqual(before.p3);

    await pickOption(page, 'playback-step', 'hour');
    await page.getByTestId('playback-step-forward').click();
    await page.getByTestId('playback-step-forward').click();
    const after = { p1: (await point(page, 'p1'))!.eqj, p2: (await point(page, 'p2'))!.eqj, p3: (await point(page, 'p3'))!.eqj };
    expect(after.p1).toEqual(before.p1); // inertial point unchanged
    expect(after.p2).toEqual(before.p2); // snapshot unchanged
    expect(after.p3).not.toEqual(before.p3); // linked point follows the Moon

    await page.locator('[data-object="p3"]').click();
    await page.getByTestId('freeze').click();
    await expect(page.getByTestId('point-snapshot')).toBeVisible();
    await page.getByTestId('playback-step-forward').click();
    expect((await point(page, 'p3'))!.eqj).toEqual(after.p3);
  });

  test('an arc mixing geocentric and topocentric body points is flagged, never silently mixed', async ({ page }) => {
    await open(page);
    await page.getByTestId('body-sun').locator('summary').click();
    await page.getByTestId('linked-sun').click(); // p1 topocentric
    await page.locator('[data-origin="geocentric"]').check();
    await page.getByTestId('body-moon').locator('summary').click();
    await page.getByTestId('linked-moon').click(); // p2 geocentric
    await page.locator('button[data-tool="arc"]').click();
    for (const id of ['p1', 'p2']) {
      const v = (await point(page, id))!.eqj;
      await page.evaluate((eqj) => window.__SAL_DEBUG__!.lookAt(eqj), v);
      await page.waitForTimeout(100);
      const p = (await page.evaluate((eqj) => window.__SAL_DEBUG__!.projectEqj(eqj), v))!;
      expect(p.front).toBe(true);
      await page.mouse.click(p.x, p.y);
    }
    await expect(page.getByTestId('tool-message')).toContainText('mixes geocentric and topocentric');
    await expect(page.getByTestId('mixed-origins')).toBeVisible();
    await expect(page.locator('[data-object="a1"] .badge--below')).toHaveText('mixed origins');
  });

  test('screenshots for the record', async ({ page }) => {
    test.skip(!SCREENSHOT_DIR, 'set SAL_SCREENSHOT_DIR to capture screenshots');
    const dir = SCREENSHOT_DIR as string;
    mkdirSync(dir, { recursive: true });
    await open(page, 'fa');
    await page.getByTestId('example-eclipse').click();
    await pickOption(page, 'playback-step', 'hour');
    await page.getByTestId('playback-step-back').click();
    await page.evaluate(() => window.__SAL_DEBUG__!.lookAt(window.__SAL_DEBUG__!.bodyDirection('sun')));
    await page.getByTestId('playback-step-back').click(); // 2 h before maximum: the Moon approaches the Sun
    await page.screenshot({ path: join(dir, 'p05-eclipse-mazatlan-fa.png') });
    await page.getByRole('button', { name: 'English' }).click();
    await setUtc(page, '2025-03-20 14:00:00');
    await pickOption(page, 'observer-preset', 'tehran');
    await page.screenshot({ path: join(dir, 'p05-tehran-evening-en.png') });
  });
});
