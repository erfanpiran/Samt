import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

// P04 coordinate frames, observer/time controls and bindings against the built renderer (Chromium, software WebGL).
// Exact values are read through the read-only debug hook (?debug=1); visible texts are checked in the inspector.

const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];
type V = readonly [number, number, number];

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

async function addNumeric(page: Page, frame: string, lon: string, lat: string, unit: 'hours' | 'degrees' = 'degrees'): Promise<void> {
  await pickOption(page, 'numeric-frame', frame);
  await page.getByTestId('numeric-lon').fill(lon);
  if (frame === 'equatorial') await pickOption(page, 'numeric-lon-unit', unit);
  await page.getByTestId('numeric-lat').fill(lat);
  await page.getByTestId('numeric-add-point').click();
}

const point = (page: Page, id: string) => page.evaluate((pid) => window.__SAL_DEBUG__!.point(pid), id);
const separation = (a: V, b: V): number => {
  const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return Math.atan2(Math.hypot(c[0]!, c[1]!, c[2]!), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);
};
const fixed = (value: number | undefined, digits = 9): string => (value === undefined ? 'undefined' : value.toFixed(digits));

test.describe('P04 coordinate systems', () => {
  test('time and observer controls: UTC ↔ Asia/Tehran (incl. 2021 DST), sidereal time, presets, validation, offline provider', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (request) => {
      if (!request.url().startsWith('http://127.0.0.1:4173') && !request.url().startsWith('data:')) external.push(request.url());
    });
    const problems = collectConsoleProblems(page);
    await open(page);
    await expect(page.getByTestId('time-zone')).toHaveAttribute('data-value', 'Asia/Tehran');
    await expect(page.getByTestId('observer-preset')).toHaveAttribute('data-value', 'tehran');

    await setUtc(page, '2025-03-20 18:30:00');
    await expect(page.getByTestId('time-local')).toHaveValue('2025-03-20 22:00:00');
    await expect(page.getByTestId('time-offset')).toHaveText('+03:30');
    const lst = await page.evaluate(() => window.__SAL_DEBUG__!.observer().lastHours);
    expect(lst).toBeGreaterThan(0);
    await expect(page.getByTestId('time-lst')).not.toHaveText('');

    // Local time in summer 2021 (Iran DST, +04:30 from the time-zone database)
    await page.getByTestId('time-local').fill('2021-07-01 12:00');
    await page.getByTestId('time-local-apply').click();
    await expect(page.getByTestId('time-utc')).toHaveValue('2021-07-01 07:30:00');
    await expect(page.getByTestId('time-offset')).toHaveText('+04:30');

    // Nonexistent local time: rejected with a nearby valid time, nothing changes
    await page.getByTestId('time-local').fill('2021-03-22 00:30');
    await page.getByTestId('time-local-apply').click();
    await expect(page.getByTestId('time-status')).toContainText('does not exist');
    await expect(page.getByTestId('time-utc')).toHaveValue('2021-07-01 07:30:00');

    // Presets and manual site; invalid values are refused
    await pickOption(page, 'observer-preset', 'cape-town');
    await expect(page.getByTestId('observer-lat')).toHaveValue('-33.9249');
    await page.getByTestId('observer-lat').fill('95');
    await page.getByTestId('observer-apply').click();
    await expect(page.getByTestId('observer-status')).toContainText('between −90° and +90°');
    await page.getByTestId('observer-lat').fill('10');
    await page.getByTestId('observer-lon').fill('-75.5');
    await page.getByTestId('observer-height').fill('2600');
    await page.getByTestId('observer-apply').click();
    await expect(page.getByTestId('observer-preset')).toHaveAttribute('data-value', 'custom');
    expect(await page.evaluate(() => window.__SAL_DEBUG__!.observer())).toMatchObject({ latitudeDeg: 10, longitudeDeg: -75.5, heightM: 2600 });

    await page.getByTestId('time-now').click();
    await expect(page.getByTestId('readout-provider')).toHaveText('astronomy-engine 2.1.19');
    expect(external).toEqual([]); // the provider is bundled: no network access
    expect(problems).toEqual([]);
  });

  test('the same direction entered in all four frames gives the same point and the same four readouts', async ({ page }) => {
    await open(page);
    await setUtc(page, '2025-03-20 18:30:00');
    await addNumeric(page, 'equatorial', '5.5', '-5.39', 'hours'); // p1
    const p1 = (await point(page, 'p1'))!;
    const { horizontal, galactic, ecliptic } = p1.angles;
    await addNumeric(page, 'galactic', fixed(galactic.lonDeg), fixed(galactic.latDeg)); // p2
    await addNumeric(page, 'ecliptic', fixed(ecliptic.lonDeg), fixed(ecliptic.latDeg)); // p3
    await addNumeric(page, 'horizontal', fixed(horizontal.lonDeg), fixed(horizontal.latDeg)); // p4
    for (const id of ['p2', 'p3', 'p4']) {
      const other = (await point(page, id))!;
      expect(separation(other.eqj, p1.eqj)).toBeLessThan(1e-9); // 9 typed decimals ≈ 2e-11 rad
    }
    const readouts = async (id: string): Promise<string> => {
      await page.locator(`[data-object="${id}"]`).click();
      return page.getByTestId('point-position').innerText();
    };
    const first = await readouts('p1');
    expect(first).toContain('5.500000 h (82.50000°)');
    expect(first).toContain('-5.39000°');
    for (const id of ['p2', 'p3', 'p4']) expect((await readouts(id)).replace(/\s+/g, ' ')).toBe(first.replace(/\s+/g, ' '));
  });

  test('choosing a frame in the point editor never moves the point; only "Move point" does', async ({ page }) => {
    await open(page);
    await addNumeric(page, 'equatorial', '12', '30', 'hours');
    const before = (await point(page, 'p1'))!.eqj;
    for (const frame of ['horizontal', 'galactic', 'ecliptic', 'equatorial']) {
      await pickOption(page, 'edit-frame', frame);
      await expect(page.getByTestId('edit-lon')).not.toHaveValue('');
    }
    expect((await point(page, 'p1'))!.eqj).toEqual(before);
    await expect(page.getByTestId('undo')).toHaveAttribute('title', /point/); // last history entry is still the point
    await pickOption(page, 'edit-frame', 'galactic');
    await page.getByTestId('edit-lat').fill('0');
    await page.getByTestId('edit-apply').click();
    expect(Math.abs((await point(page, 'p1'))!.angles.galactic.latDeg)).toBeLessThan(1e-9);
  });

  test('inertial vs horizon binding after a time change, and rebinding', async ({ page }) => {
    await open(page);
    await setUtc(page, '2025-03-20 18:30:00');
    await addNumeric(page, 'equatorial', '5.5', '-5.39', 'hours'); // p1 inertial
    await page.locator('[data-binding="horizon"]').first().check();
    await addNumeric(page, 'horizontal', '180', '30'); // p2 horizon-bound
    await expect(page.getByTestId('point-binding')).toContainText('observer’s sky');
    const p1Before = (await point(page, 'p1'))!;
    const p2Before = (await point(page, 'p2'))!;

    await setUtc(page, '2025-03-20 21:30:00');
    const p1After = (await point(page, 'p1'))!;
    const p2After = (await point(page, 'p2'))!;
    expect(p1After.eqj).toEqual(p1Before.eqj); // fixed among the stars
    expect(Math.abs(p1After.angles.horizontal.latDeg - p1Before.angles.horizontal.latDeg)).toBeGreaterThan(1);
    expect(p2After.angles.horizontal.lonDeg).toBeCloseTo(180, 9); // fixed in the sky of the observer
    expect(p2After.angles.horizontal.latDeg).toBeCloseTo(30, 9);
    expect(separation(p2After.eqj, p2Before.eqj)).toBeGreaterThan(0.5);
    await page.locator('[data-object="p2"]').click();
    await expect(page.getByTestId('coord-horizontal')).toContainText('180.00000°');
    await expect(page.getByTestId('coord-horizontal')).toContainText('+30.00000°');

    // Rebinding does not move the point now
    await page.getByTestId('rebind').click();
    await expect(page.getByTestId('point-binding')).toContainText('among the stars');
    expect(separation((await point(page, 'p2'))!.eqj, p2After.eqj)).toBeLessThan(1e-14);
  });

  test('zenith and poles: undefined azimuth / longitude is shown, not invented', async ({ page }) => {
    await open(page);
    await addNumeric(page, 'horizontal', '123', '90');
    await expect(page.getByTestId('coord-horizontal')).toContainText('undefined at the zenith');
    await addNumeric(page, 'horizontal', '0', '-90');
    await expect(page.getByTestId('coord-horizontal')).toContainText('undefined at the nadir');
    await addNumeric(page, 'equatorial', '7', '90', 'hours');
    await expect(page.getByTestId('coord-equatorial')).toContainText('undefined at the pole');
    await expect(page.getByTestId('coord-galactic')).not.toContainText('undefined');
    await addNumeric(page, 'galactic', '0', '90');
    await expect(page.getByTestId('coord-galactic')).toContainText('undefined at the pole');
  });

  test('reference grids and planes are toggles; labels follow the toggles', async ({ page }) => {
    await open(page);
    const info = () => page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!);
    expect((await info()).referenceLines).toEqual({ horizon: 2 }); // default: horizon only (front + back line)
    const before = (await info()).referenceLabels;
    await page.getByTestId('guide-expand-ecliptic').click();
    await page.getByTestId('guide-expand-galactic').click();
    for (const key of ['showEcliptic', 'showEclipticGrid', 'showGalactic', 'showGalacticGrid', 'showHorizonGrid', 'showMeridian']) {
      await page.locator(`[data-display="${key}"]`).check();
    }
    await expect.poll(async () => Object.keys((await info()).referenceLines).sort()).toEqual(['ecliptic', 'eclipticGrid', 'galactic', 'galacticGrid', 'horizon', 'horizonGrid', 'meridian']);
    expect((await info()).referenceLines.eclipticGrid).toBe(20); // 10 curves × (front + back)
    expect((await info()).referenceLabels).toBe(before + 4); // NCP/SCP of date, ecliptic, galactic centre
    await expect(page.locator('.sphere-label--horizon', { hasText: 'Zenith' })).toHaveCount(1);
    await page.locator('[data-display="showHorizon"]').uncheck();
    await expect(page.locator('.sphere-label--horizon')).toHaveCount(0);
    await page.locator('[data-display="showBackSide"]').uncheck();
    expect((await info()).referenceLines.eclipticGrid).toBe(10);
  });

  for (const [width, height] of [
    [1360, 860],
    [1000, 640],
  ] as const) {
    test(`panels do not overflow horizontally with the P04 readouts at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await open(page);
      await addNumeric(page, 'equatorial', '19.8670001', '-28.123456', 'hours');
      for (const language of ['English', 'فارسی']) {
        await page.getByRole('button', { name: language }).click();
        const overflow = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('.panel, .timebar')].map((el) => ({ name: el.className, extra: el.scrollWidth - el.clientWidth })),
        );
        for (const panel of overflow) expect(panel.extra, `${language} ${panel.name}`).toBeLessThanOrEqual(0);
      }
    });
  }

  test('screenshots for the record', async ({ page }) => {
    test.skip(!SCREENSHOT_DIR, 'set SAL_SCREENSHOT_DIR to capture screenshots');
    const dir = SCREENSHOT_DIR as string;
    mkdirSync(dir, { recursive: true });
    await open(page, 'fa');
    await setUtc(page, '2025-03-20 18:30:00');
    await page.getByTestId('guide-expand-ecliptic').click();
    await page.getByTestId('guide-expand-galactic').click();
    for (const key of ['showEcliptic', 'showGalactic', 'showMeridian']) await page.locator(`[data-display="${key}"]`).check();
    await pickOption(page, 'numeric-frame', 'horizontal');
    await page.locator('[data-binding="horizon"]').first().check();
    await addNumeric(page, 'horizontal', '180', '30');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(dir, 'p04-frames-fa.png') });
    await page.getByRole('button', { name: 'English' }).click();
    await page.locator('[data-display="showHorizonGrid"]').check();
    await page.screenshot({ path: join(dir, 'p04-frames-en.png') });
  });
});
