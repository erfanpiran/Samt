import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

// P06 Earth map: offline Natural Earth map, click and numeric location entry into the same observer state,
// seam/poles, the synchronized sphere inset, named locations, height datum and explicit time zones.

const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];

async function open(page: Page, language: 'en' | 'fa' = 'en'): Promise<void> {
  await page.addInitScript((lang) => {
    if (!window.localStorage.getItem('sal.ui.v1')) window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: lang }, version: 1 }));
  }, language);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

/** Client coordinates of a geographic location on the map (through the SVG's own transform). */
async function mapPoint(page: Page, latitudeDeg: number, longitudeDeg: number): Promise<{ x: number; y: number }> {
  return page.evaluate(
    ([lat, lon]) => {
      const svg = document.querySelector<SVGSVGElement>('[data-testid="earth-map-svg"]')!;
      const p = new DOMPoint(lon, -lat).matrixTransform(svg.getScreenCTM()!);
      return { x: p.x, y: p.y };
    },
    [latitudeDeg, longitudeDeg] as const,
  );
}

const observer = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.observer());

test.describe('P06 Earth map and observer location', () => {
  test('map view: offline map, sphere kept as a synchronized inset on white, no external requests', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('http://127.0.0.1:4173') && !r.url().startsWith('data:')) external.push(r.url());
    });
    const problems = collectConsoleProblems(page);
    await open(page);
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('earth-map')).toBeVisible();
    const engine = await page.getByTestId('proj-viewport').getAttribute('data-proj-engine');
    if (engine === 'webgl') {
      const url = await page.evaluate(() => document.querySelector<HTMLCanvasElement>('[data-testid="projection-gl-canvas"]')!.toDataURL('image/png'));
      expect(url).toMatch(/^data:image\/png;base64,.+/);
    } else {
      await expect(page.getByTestId('builtin-map-image')).toHaveAttribute('href', /^data:image\/png;base64,.+/);
    }
    const inset = await page.getByTestId('sphere-viewport').boundingBox();
    expect(inset!.width).toBeGreaterThan(100);
    expect(inset!.height).toBeGreaterThan(100);
    await expect(page.getByTestId('inset-caption')).toBeVisible();
    const frames = (await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).frames;
    await pickOption(page, 'observer-preset', 'cape-town'); // the inset re-renders with the new horizon
    await expect.poll(async () => (await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).frames).toBeGreaterThan(frames);
    expect((await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).activeScenes).toBe(1);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.stage')!).backgroundColor)).toBe('rgb(247, 247, 245)');
    await page.getByTestId('view-sphere').click();
    await expect(page.getByTestId('earth-map')).toHaveCount(0);
    expect(external).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('the map does not move or rescale when the pointer enters it (hint ↔ hover readout keep one height)', async ({ page }) => {
    for (const size of [
      { width: 1360, height: 860 },
      { width: 1000, height: 640 },
    ]) {
      await page.setViewportSize(size);
      await open(page);
      await page.getByTestId('view-map').click();
      const svgBox = () => page.evaluate(() => document.querySelector('[data-testid="earth-map-svg"]')!.getBoundingClientRect().toJSON() as DOMRect);
      const before = await svgBox();
      await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await expect(page.getByTestId('map-hover')).toContainText('°,');
      const after = await svgBox();
      expect(after.top).toBe(before.top);
      expect(after.height).toBe(before.height);
      expect(after.width).toBe(before.width);
    }
  });

  test('a map click and numeric entry produce the same observer location', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-map').click();
    const utcBefore = (await observer(page)).utcMs;
    const p = await mapPoint(page, -33.9249, 18.4241);
    await page.mouse.click(p.x, p.y);
    const clicked = await observer(page);
    // the click can land up to ~1 screen pixel away (pointer coordinates are whole pixels): tolerance = 1.5 px in degrees
    const a = await mapPoint(page, 0, 0);
    const b = await mapPoint(page, 0, 10);
    const degPerPx = 10 / (b.x - a.x);
    expect(Math.abs(clicked.latitudeDeg + 33.9249)).toBeLessThan(1.5 * degPerPx);
    expect(Math.abs(clicked.longitudeDeg - 18.4241)).toBeLessThan(1.5 * degPerPx);
    expect(clicked.utcMs).toBe(utcBefore);
    await expect(page.getByTestId('observer-lat')).toHaveValue(String(clicked.latitudeDeg));
    await expect(page.getByTestId('observer-lon')).toHaveValue(String(clicked.longitudeDeg));
    // numeric entry (D°M′S″) → the map marker sits at exactly that place
    await page.getByTestId('observer-lat').fill('35°41′21.12″ N');
    await page.getByTestId('observer-lon').fill('51 23 20.4 E');
    await page.getByTestId('observer-apply').click();
    const typed = await observer(page);
    expect(typed.latitudeDeg).toBeCloseTo(35.6892, 6);
    expect(typed.longitudeDeg).toBeCloseTo(51.389, 6);
    const marker = page.getByTestId('map-observer');
    await expect(marker).toHaveCount(1);
    expect(Number(await marker.getAttribute('data-x'))).toBeCloseTo(51.389, 6);
    expect(Number(await marker.getAttribute('data-y'))).toBeCloseTo(-35.6892, 6);
    await expect(page.getByTestId('location-geodetic')).toContainText('35°41′21.12″ N');
    await expect(page.getByTestId('location-geocentric')).toContainText('φ − φ′ = 655.63″');
  });

  test('the ±180° seam and the poles behave sensibly', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-map').click();
    const box = (await page.getByTestId('earth-map-svg').boundingBox())!;
    const left = await mapPoint(page, -16, -180);
    await page.mouse.click(left.x + 0.2, left.y);
    expect(Math.abs((await observer(page)).longitudeDeg)).toBeGreaterThan(179);
    await page.getByTestId('observer-lat').fill('-16');
    await page.getByTestId('observer-lon').fill('180');
    await page.getByTestId('observer-apply').click();
    expect((await observer(page)).longitudeDeg).toBe(180);
    await expect(page.getByTestId('map-observer')).toHaveCount(2); // drawn on both map edges
    await page.getByTestId('observer-lon').fill('190');
    await page.getByTestId('observer-apply').click();
    expect((await observer(page)).longitudeDeg).toBe(-170); // wrapped
    const top = await mapPoint(page, 90, 40);
    await page.mouse.click(top.x, Math.max(box.y + 1, top.y + 0.3));
    expect((await observer(page)).latitudeDeg).toBeGreaterThan(89);
    await page.getByTestId('observer-lat').fill('91');
    await page.getByTestId('observer-apply').click();
    await expect(page.getByTestId('observer-status')).toContainText('between −90° and +90°');
    await page.getByTestId('observer-lat').fill('90');
    await page.getByTestId('observer-apply').click();
    expect((await observer(page)).latitudeDeg).toBe(90);
    await expect(page.locator('.sphere-label--horizon', { hasText: 'Zenith' })).toHaveCount(1);
  });

  test('location changes move the horizon, zenith and topocentric Moon but not the UTC instant or the time zone', async ({ page }) => {
    await open(page);
    await page.getByTestId('time-utc').fill('2025-03-20 18:30:00');
    await page.getByTestId('time-utc-apply').click();
    const topo = (await page.getByTestId('body-moon-topo').textContent()) ?? '';
    const geo = (await page.getByTestId('body-moon-geo').textContent()) ?? '';
    await page.getByTestId('view-map').click();
    await pickOption(page, 'observer-preset', 'greenwich');
    await expect(page.getByTestId('time-utc')).toHaveValue('2025-03-20 18:30:00');
    await expect(page.getByTestId('time-zone')).toHaveAttribute('data-value', 'Asia/Tehran');
    await expect(page.getByTestId('zone-suggestion')).toContainText('Time zone unchanged (Asia/Tehran)');
    await expect(page.getByTestId('body-moon-topo')).not.toHaveText(topo);
    await expect(page.getByTestId('body-moon-geo')).toHaveText(geo);
    await page.getByTestId('use-suggested-zone').click(); // explicit choice only
    await expect(page.getByTestId('time-zone')).toHaveAttribute('data-value', 'Europe/London');
    await expect(page.getByTestId('time-local')).toHaveValue('2025-03-20 18:30:00');
  });

  test('named locations and the height datum (persisted)', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-map').click();
    await page.getByTestId('observer-lat').fill('32.6539');
    await page.getByTestId('observer-lon').fill('51.666');
    await page.getByTestId('observer-height').fill('1570');
    await page.getByTestId('observer-apply').click();
    await page.getByTestId('location-name').fill('Isfahan test');
    await page.getByTestId('location-save').click();
    await expect(page.getByTestId('location-list')).toContainText('Isfahan test');
    await expect(page.getByTestId('observer-preset')).toHaveAttribute('data-value', /^named:/);
    await page.getByTestId('location-rename').fill('Isfahan');
    await page.getByTestId('location-rename-apply').click();
    await expect(page.getByTestId('location-list')).toContainText('Isfahan');
    await page.getByTestId('location-undulation').fill('-20');
    await page.getByTestId('location-datum-apply').click();
    await expect(page.getByTestId('location-height')).toContainText('h = 1550.0 m');
    await pickOption(page, 'location-datum', 'ellipsoid');
    await page.getByTestId('location-datum-apply').click();
    await expect(page.getByTestId('location-height')).toContainText('h = 1570.0 m');
    await page.reload();
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    await expect(page.getByTestId('observer-lat')).toHaveValue('32.6539');
    await page.getByTestId('view-map').click();
    await expect(page.getByTestId('location-list')).toContainText('Isfahan');
    await expect(page.getByTestId('location-datum')).toHaveAttribute('data-value', 'ellipsoid');
    await pickOption(page, 'observer-preset', 'tehran');
    await page.locator('[data-named-location]').first().click();
    await page.getByTestId('location-delete').click();
    await expect(page.getByTestId('location-list')).toHaveCount(0);
  });

  test('screenshots for the record', async ({ page }) => {
    test.skip(!SCREENSHOT_DIR, 'set SAL_SCREENSHOT_DIR to capture screenshots');
    const dir = SCREENSHOT_DIR as string;
    mkdirSync(dir, { recursive: true });
    await open(page, 'fa');
    await page.getByTestId('time-utc').fill('2025-03-20 18:30:00');
    await page.getByTestId('time-utc-apply').click();
    await page.getByTestId('view-map').click();
    await page.screenshot({ path: join(dir, 'p06-earth-map-fa.png') });
    await page.getByRole('button', { name: 'English' }).click();
    await pickOption(page, 'observer-preset', 'tromso');
    await page.screenshot({ path: join(dir, 'p06-earth-map-tromso-en.png') });
  });
});
