import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { analyzePng, collectConsoleProblems, pickOption } from './helpers';
import scenarios from '../fixtures/p07-checklist-scenarios.json';

// P07 observer view: first-person camera on the observer's ENU basis, explicit rectangular FOV (horizontal vs
// vertical, aspect ratio, resize), optional circular cone, inclusion tests, the FOV boundary on the external sphere and
// the synchronized sphere inset. Renderer (Chromium) run — not an Electron/Windows run.

const SCREENSHOT_DIR = process.env['SAL_SCREENSHOT_DIR'];
type V3 = readonly [number, number, number];

async function open(page: Page, language: 'en' | 'fa' = 'en'): Promise<void> {
  await page.addInitScript((lang) => {
    if (!window.localStorage.getItem('sal.ui.v1')) window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: lang }, version: 1 }));
  }, language);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

async function openObserver(page: Page): Promise<void> {
  await page.getByTestId('view-observer').click();
  await expect(page.locator('canvas.observer-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.firstPerson()?.frames ?? 0)).toBeGreaterThan(0);
}

async function setUtc(page: Page, text: string): Promise<void> {
  await page.getByTestId('time-utc').fill(text);
  await page.getByTestId('time-utc-apply').click();
}

async function point(page: Page, az: number, alt: number): Promise<void> {
  await page.getByTestId('sky-az').fill(String(az));
  await page.getByTestId('sky-alt').fill(String(alt));
  await page.getByTestId('sky-apply').click();
  await expect.poll(async () => (await sky(page)).pointing.altitudeDeg).toBeCloseTo(alt, 9);
}

/** Waits two animation frames (the scenes render on the next frame after a change). */
const nextFrames = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
const sky = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.skyCamera());
const fp = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.firstPerson()!);
const observer = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.observer());

async function fpCentre(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = (await page.locator('canvas.observer-canvas').boundingBox())!;
  const info = await fp(page);
  return { x: box.x + info.width / 2, y: box.y + info.height / 2, width: info.width, height: info.height };
}

/** translate(x, y) of an overlay element relative to its overlay parent, in client coordinates. */
async function overlayPosition(page: Page, selector: string): Promise<{ x: number; y: number } | null> {
  return page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel);
    if (!el || el.classList.contains('is-hidden')) return null;
    const m = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform);
    if (!m) return null;
    // absolutely positioned children are placed from the parent's padding box (inside its border)
    const parentElement = el.parentElement!;
    const parent = parentElement.getBoundingClientRect();
    return { x: parent.left + parentElement.clientLeft + Number(m[1]), y: parent.top + parentElement.clientTop + Number(m[2]) };
  }, selector);
}

function shot(name: string): string | undefined {
  if (!SCREENSHOT_DIR) return undefined;
  mkdirSync(SCREENSHOT_DIR, { recursive: true });
  return join(SCREENSHOT_DIR, name);
}

test.describe('P07 observer view and field of view', () => {
  test('first-person view is primary with the sphere inset on white; swap and leave dispose cleanly', async ({ page, browser }) => {
    const problems = collectConsoleProblems(page);
    await open(page);
    await openObserver(page);
    const inset = (await page.getByTestId('sphere-viewport').boundingBox())!;
    const main = (await page.getByTestId('fp-viewport').boundingBox())!;
    expect(inset.width).toBeGreaterThan(140);
    expect(inset.height).toBeGreaterThan(140);
    expect(main.width * main.height).toBeGreaterThan(2 * inset.width * inset.height);
    await expect(page.getByTestId('inset-caption')).toBeVisible();
    expect((await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).activeScenes).toBe(1);
    expect((await fp(page)).activeScenes).toBe(1);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.observer-view')!).backgroundColor)).toBe('rgb(247, 247, 245)');
    // white sky: a small FOV away from grid lines, horizon and bodies renders pure white
    await setUtc(page, '2026-10-03 21:00:00'); // night in Tehran: Sun far below
    await page.getByTestId('sky-fov').fill('4');
    await point(page, 15, 45);
    await nextFrames(page);
    await page.evaluate(() => document.querySelectorAll<HTMLElement>('.observer-overlay, .fp-reticle, .observer-view__readout, .observer-view__hint, .stage__toolbar, .stage__viewport, .stage__inset-caption').forEach((e) => (e.style.display = 'none')));
    const pixels = await analyzePng(browser, await page.locator('canvas.observer-canvas').screenshot(), 244, [247, 247, 245]);
    expect(pixels.cornersWhite).toBe(true);
    expect(pixels.nonWhiteCount).toBe(0);
    await page.reload();
    await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);

    // swap: the sphere becomes primary, the first-person view the synchronized inset
    await page.getByTestId('view-observer').click();
    await page.getByTestId('sky-swap').click();
    await expect(page.getByTestId('fp-inset-caption')).toBeVisible();
    await expect(page.getByTestId('inset-caption')).toHaveCount(0);
    const big = (await page.getByTestId('sphere-viewport').boundingBox())!;
    const small = (await page.getByTestId('fp-viewport').boundingBox())!;
    expect(big.width * big.height).toBeGreaterThan(2 * small.width * small.height);
    await page.getByTestId('sky-swap').click();
    // leaving the observer view disposes the first-person scene and hides the FOV on the sphere
    await page.getByTestId('view-sphere').click();
    await expect(page.locator('canvas.observer-canvas')).toHaveCount(0);
    expect(await page.evaluate(() => window.__SAL_DEBUG__!.firstPerson())).toBeNull();
    expect((await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).fov).toEqual({ frustumPoints: 0, conePoints: 0 });
    expect(problems).toEqual([]);
  });

  test('cardinal views and the horizon agree with the P04 frames', async ({ page }) => {
    await open(page);
    await openObserver(page);
    await page.getByTestId('sky-fov').fill('120');
    for (const [cardinal, az] of [
      ['north', 0],
      ['east', 90],
      ['south', 180],
      ['west', 270],
    ] as const) {
      await page.locator(`[data-cardinal="${cardinal}"]`).click();
      await expect.poll(async () => (await sky(page)).pointing.azimuthDeg).toBe(az);
      expect((await sky(page)).pointing.altitudeDeg).toBe(0);
      const c = await fpCentre(page);
      // the P04 reference marker of that cardinal point projects onto the image centre
      const marker = (await page.evaluate((id) => window.__SAL_DEBUG__!.marker(id), cardinal))!;
      const p = (await page.evaluate((eqj) => window.__SAL_DEBUG__!.projectFirstPerson(eqj), marker))!;
      expect(Math.abs(p.x - c.x)).toBeLessThan(0.5);
      expect(Math.abs(p.y - c.y)).toBeLessThan(0.5);
      await expect(page.locator(`.fp-label[data-label="${cardinal}"]`)).toBeVisible();
      const label = (await overlayPosition(page, `.fp-label[data-label="${cardinal}"]`))!;
      expect(Math.abs(label.x - c.x)).toBeLessThan(0.5);
      // horizon = the centre row; 30° clockwise (toward East from North) is to the right, 30° the other way left
      const rad = Math.PI / 180;
      const enu = (a: number): V3 => [Math.sin(a * rad), Math.cos(a * rad), 0];
      const right = (await page.evaluate((v) => window.__SAL_DEBUG__!.projectFirstPersonEnu(v), enu(az + 30)))!;
      const left = (await page.evaluate((v) => window.__SAL_DEBUG__!.projectFirstPersonEnu(v), enu(az - 30)))!;
      expect(Math.abs(right.y - c.y)).toBeLessThan(0.5);
      expect(Math.abs(left.y - c.y)).toBeLessThan(0.5);
      expect(right.x).toBeGreaterThan(c.x + 10);
      expect(left.x).toBeLessThan(c.x - 10);
    }
    // facing the horizon, zenith and nadir are 90° off-axis: never inside the frustum (no image point or outside)
    for (const id of ['zenith', 'nadir'] as const) {
      expect(await page.evaluate((m) => window.__SAL_DEBUG__!.projectFirstPerson(window.__SAL_DEBUG__!.marker(m)!)?.inFrustum ?? false, id)).toBe(false);
    }
    await page.locator('[data-cardinal="zenith"]').click();
    await expect.poll(async () => (await sky(page)).pointing.altitudeDeg).toBe(90);
    expect((await sky(page)).pointing.azimuthDeg).toBe(270); // heading kept (last cardinal = West)
    const c = await fpCentre(page);
    const zenith = (await page.evaluate(() => window.__SAL_DEBUG__!.projectFirstPerson(window.__SAL_DEBUG__!.marker('zenith')!)))!;
    expect(Math.abs(zenith.x - c.x)).toBeLessThan(0.5);
    expect(Math.abs(zenith.y - c.y)).toBeLessThan(0.5);
    // facing West then looking up: the eastern sky (opposite horizon) is at the top of the image, North on the right.
    // (A horizon point is exactly 90° from the zenith and has no image point; use altitude 60°.)
    const towardEast = (await page.evaluate(() => window.__SAL_DEBUG__!.projectFirstPersonEnu([0.5, 0, Math.sqrt(3) / 2])))!;
    expect(towardEast.y).toBeLessThan(c.y - 10);
    expect(Math.abs(towardEast.x - c.x)).toBeLessThan(0.5);
    const towardNorth = (await page.evaluate(() => window.__SAL_DEBUG__!.projectFirstPersonEnu([0, 0.5, Math.sqrt(3) / 2])))!;
    expect(towardNorth.x).toBeGreaterThan(c.x + 10);
    expect(Math.abs(towardNorth.y - c.y)).toBeLessThan(0.5);
    expect(await page.evaluate(() => window.__SAL_DEBUG__!.projectFirstPerson(window.__SAL_DEBUG__!.marker('east')!)?.inFrustum ?? false)).toBe(false);
    await expect(page.getByText(/no azimuth/)).toBeVisible();
  });

  test('horizontal/vertical FOV follow the aspect ratio and update on resize; Three.js camera matches', async ({ page }) => {
    await open(page);
    await openObserver(page);
    const check = async (): Promise<{ h: number; v: number; aspect: number }> => {
      const s = await sky(page);
      const info = await fp(page);
      expect(s.aspect).toBeCloseTo(info.width / info.height, 12);
      expect(info.cameraAspect).toBeCloseTo(s.aspect, 12);
      expect(info.cameraFovDeg).toBeCloseTo(s.verticalDeg, 12);
      const lhs = Math.tan((s.horizontalDeg * Math.PI) / 360);
      const rhs = s.aspect * Math.tan((s.verticalDeg * Math.PI) / 360);
      expect(Math.abs(lhs - rhs) / rhs).toBeLessThan(1e-12);
      await expect(page.getByTestId('sky-fov-readout')).toContainText(`Horizontal ${s.horizontalDeg.toFixed(2)}°`);
      await expect(page.getByTestId('sky-fov-readout')).toContainText(`vertical ${s.verticalDeg.toFixed(2)}°`);
      return { h: s.horizontalDeg, v: s.verticalDeg, aspect: s.aspect };
    };
    await page.getByTestId('sky-fov').fill('90');
    const a = await check();
    expect(a.h).toBe(90);
    await page.setViewportSize({ width: 1800, height: 860 });
    await expect.poll(async () => (await sky(page)).aspect).toBeGreaterThan(a.aspect + 0.2);
    const b = await check();
    expect(b.h).toBe(90); // governing axis fixed
    expect(b.v).toBeLessThan(a.v); // wider window → smaller vertical FOV
    // the vertical axis can govern instead (the visible region is kept when switching)
    await pickOption(page, 'sky-fov-axis', 'vertical');
    const c = await check();
    expect(c.v).toBeCloseTo(b.v, 9);
    expect(c.h).toBeCloseTo(90, 9);
    await page.setViewportSize({ width: 1200, height: 900 });
    await expect.poll(async () => (await sky(page)).aspect).toBeLessThan(c.aspect - 0.2);
    const d = await check();
    expect(d.v).toBeCloseTo(c.v, 12);
    expect(d.h).toBeLessThan(c.h);
    // bounds: the slider cannot leave [1°, 120°]
    expect(await page.getByTestId('sky-fov').getAttribute('min')).toBe('1');
    expect(await page.getByTestId('sky-fov').getAttribute('max')).toBe('120');
  });

  test('Sun/Moon: the same evaluated directions in both views; camera moves never change observer or time', async ({ page }) => {
    const problems = collectConsoleProblems(page);
    await open(page);
    await setUtc(page, '2026-10-03 09:00:00'); // midday in Tehran, Sun up
    await openObserver(page);
    await page.getByTestId('sky-frustum-on-sphere').check();
    await page.getByTestId('sky-look-sun').click();
    const before = await observer(page);
    const c = await fpCentre(page);
    const sun = await page.evaluate(() => window.__SAL_DEBUG__!.bodyDirection('sun'));
    const centred = (await page.evaluate((eqj) => window.__SAL_DEBUG__!.projectFirstPerson(eqj), sun))!;
    expect(Math.abs(centred.x - c.x)).toBeLessThan(0.5);
    expect(Math.abs(centred.y - c.y)).toBeLessThan(0.5);
    await expect.poll(async () => (await fp(page)).visibleBodies).toContain('sun');
    await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-in-view', 'true');
    await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-above', 'true');

    const markersAgree = async (): Promise<void> => {
      const eqj = await page.evaluate(() => window.__SAL_DEBUG__!.bodyDirection('sun'));
      const expectedFp = await page.evaluate((v) => window.__SAL_DEBUG__!.projectFirstPerson(v), eqj);
      const expectedSphere = await page.evaluate((v) => window.__SAL_DEBUG__!.projectEqj(v), eqj);
      await expect
        .poll(async () => {
          const fpMarker = await overlayPosition(page, '.observer-overlay .body-marker[data-body="sun"]');
          const sphereMarker = await overlayPosition(page, '.stage__viewport .body-marker[data-body="sun"]');
          if (!fpMarker || !sphereMarker || !expectedFp || !expectedSphere) return Number.POSITIVE_INFINITY;
          return Math.max(Math.abs(fpMarker.x - expectedFp.x), Math.abs(fpMarker.y - expectedFp.y), Math.abs(sphereMarker.x - expectedSphere.x), Math.abs(sphereMarker.y - expectedSphere.y));
        })
        .toBeLessThan(0.11);
    };
    await markersAgree();
    // time moves on: both views follow the same new direction; the camera stays where it was pointed
    const pointing = (await sky(page)).pointing;
    await page.getByTestId('playback-step-forward').click();
    await expect.poll(async () => (await observer(page)).utcMs).toBe(before.utcMs + 3_600_000);
    expect((await sky(page)).pointing).toEqual(pointing);
    const moved = (await page.evaluate(() => window.__SAL_DEBUG__!.projectFirstPerson(window.__SAL_DEBUG__!.bodyDirection('sun'))))!;
    expect(Math.hypot(moved.x - c.x, moved.y - c.y)).toBeGreaterThan(5); // the Sun moved away from the centre
    // (where it moved is checked against computed values in the fixed scenarios test below, not assumed here)
    await markersAgree();

    // camera interaction (drag, wheel, keys, cardinal, cone) never changes the observer or the instant
    const now = await observer(page);
    const canvas = page.locator('canvas.observer-canvas');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 5 });
    await page.mouse.up();
    const dragged = (await sky(page)).pointing;
    expect(dragged.azimuthDeg).not.toBe(pointing.azimuthDeg);
    expect(dragged.altitudeDeg).toBeGreaterThan(pointing.altitudeDeg); // drag down → look higher (grab the sky)
    await page.mouse.wheel(0, 200);
    await canvas.focus();
    await page.keyboard.press('ArrowLeft');
    await page.locator('[data-cardinal="north"]').click();
    await page.getByTestId('sky-cone').check();
    expect(await observer(page)).toEqual(now);
    expect(problems).toEqual([]);
  });

  for (const scenario of scenarios.scenarios) {
    test(`fixed scenario ${scenario.id}: the Sun lands where the computed direction projects through the camera model`, async ({ page }) => {
      await open(page);
      await pickOption(page, 'observer-preset', scenario.preset);
      await openObserver(page);
      await pickOption(page, 'sky-fov-axis', scenarios.fovAxis);
      await page.getByTestId('sky-fov').fill(String(scenarios.fovDeg));
      await point(page, scenario.pointing.azimuthDeg, scenario.pointing.altitudeDeg);
      for (const sample of scenario.samples) {
        await setUtc(page, sample.utc);
        const c = await fpCentre(page);
        // horizontal FOV 90° → tan(hFOV/2) = 1: offset = (x/z, y/z) · W/2 (right, up)
        const expected = { x: c.x + sample.sun.planeX * (c.width / 2), y: c.y - sample.sun.planeY * (c.width / 2) };
        await expect
          .poll(async () => {
            const m = await overlayPosition(page, '.observer-overlay .body-marker[data-body="sun"]');
            return m ? Math.max(Math.abs(m.x - expected.x), Math.abs(m.y - expected.y)) : Number.POSITIVE_INFINITY;
          })
          .toBeLessThan(1);
        await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-in-view', 'true');
        await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-above', 'true');
      }
    });
  }

  test('FOV edge cases: rectangle and cone inclusion, boundary drawn on the sphere from the same camera', async ({ page }) => {
    await open(page);
    await setUtc(page, '2026-10-03 09:00:00');
    await openObserver(page);
    await page.getByTestId('sky-frustum-on-sphere').check();
    await page.getByTestId('sky-look-sun').click();
    let info = (await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).fov;
    expect(info.frustumPoints).toBeGreaterThan(100);
    expect(info.conePoints).toBe(0);
    await expect(page.getByTestId('fov-center')).not.toHaveClass(/is-hidden/); // zero-size anchor: the dot is its ::before
    // the sphere's FOV centre marker sits on the sphere projection of the view centre (= the Sun after look-at)
    const sunEqj = await page.evaluate(() => window.__SAL_DEBUG__!.bodyDirection('sun'));
    const onSphere = await page.evaluate((v) => window.__SAL_DEBUG__!.projectEqj(v), sunEqj);
    await expect.poll(async () => {
      const p = await overlayPosition(page, '[data-testid="fov-center"]');
      return p ? Math.hypot(p.x - onSphere!.x, p.y - onSphere!.y) : Number.POSITIVE_INFINITY;
    }).toBeLessThan(0.11);

    // cone on: drawn on the sphere and evaluated as angle ≤ θ/2
    await page.getByTestId('sky-cone').check();
    await page.getByTestId('sky-cone-angle').fill('10');
    info = (await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).fov;
    expect(info.conePoints).toBeGreaterThan(100);
    const moon = await page.evaluate(() => window.__SAL_DEBUG__!.bodyDirection('moon'));
    const moonClass = await page.evaluate((v) => window.__SAL_DEBUG__!.classify(v), moon);
    await expect(page.locator('[data-inclusion="moon"]')).toHaveAttribute('data-in-cone', String(moonClass.inCone));
    await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-in-cone', 'true');
    // nudge the view so the Sun is 6° off-axis: outside a 10° cone (5° half-angle), still inside the rectangle
    const s = (await sky(page)).pointing;
    await point(page, s.azimuthDeg, s.altitudeDeg + 6);
    await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-in-cone', 'false');
    await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-in-view', 'true');
    const cls = await page.evaluate((v) => window.__SAL_DEBUG__!.classify(v), sunEqj);
    expect(cls.offAxisDeg).toBeGreaterThan(5);
    expect(cls.inCone).toBe(false);
    // cone 180° = the whole front hemisphere
    await page.getByTestId('sky-cone-angle').fill('180');
    await expect(page.locator('[data-inclusion="sun"]')).toHaveAttribute('data-in-cone', 'true');
    // the rectangle can be hidden on the sphere while the cone stays
    await page.getByTestId('sky-frustum-on-sphere').uncheck();
    info = (await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!)).fov;
    expect(info.frustumPoints).toBe(0);
    expect(info.conePoints).toBeGreaterThan(100);

    // looking at the ground: inside the frustum but below the horizon are separate answers
    await point(page, 0, -60);
    await page.getByTestId('sky-fov').fill('120');
    const nadir = (await page.evaluate(() => window.__SAL_DEBUG__!.marker('nadir')))!;
    const nadirClass = await page.evaluate((v) => window.__SAL_DEBUG__!.classify(v), nadir);
    expect(nadirClass.inView).toBe(true);
    expect(nadirClass.enu[2]).toBeLessThan(0);
    // exact nadir: deterministic orientation, finite numbers, rendering continues
    await point(page, 0, -90);
    const atNadir = await page.evaluate(() => window.__SAL_DEBUG__!.classify(window.__SAL_DEBUG__!.marker('nadir')!));
    expect(atNadir.offAxisDeg).toBeLessThan(1e-9);
    expect((await sky(page)).pointing.azimuthDeg).toBe(0);
    // still rendering at the exact nadir (a camera change produces a new frame)
    const frames = (await fp(page)).frames;
    await page.getByTestId('sky-fov').fill('100');
    await expect.poll(async () => (await fp(page)).frames).toBeGreaterThan(frames);
  });

  test('constructions: the same evaluated points and arcs appear in the first-person view and the inclusion table', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    await openObserver(page);
    await expect.poll(async () => (await fp(page)).constructionLines).toBeGreaterThan(0);
    await expect(page.locator('.observer-overlay .cpoint')).toHaveCount(3);
    const ids = (await page.evaluate(() => window.__SAL_DEBUG__!.construction().order)).filter((id) => id.startsWith('p'));
    expect(ids.length).toBe(3);
    for (const id of ids) {
      const eqj = (await page.evaluate((pid) => window.__SAL_DEBUG__!.point(pid)!.eqj, id))!;
      const enu = (await page.evaluate((v) => window.__SAL_DEBUG__!.classify(v).enu, eqj))!;
      const az = (((Math.atan2(enu[0], enu[1]) * 180) / Math.PI) + 360) % 360;
      const alt = (Math.atan2(enu[2], Math.hypot(enu[0], enu[1])) * 180) / Math.PI;
      await point(page, az, alt);
      const c = await fpCentre(page);
      await expect
        .poll(async () => {
          const m = await overlayPosition(page, `.observer-overlay .cpoint[data-id="${id}"]`);
          return m ? Math.hypot(m.x - c.x, m.y - c.y) : Number.POSITIVE_INFINITY;
        })
        .toBeLessThan(0.11);
      await expect(page.locator(`[data-inclusion="${id}"]`)).toHaveAttribute('data-in-view', 'true');
      await expect(page.locator(`[data-inclusion="${id}"]`)).toHaveAttribute('data-above', String(enu[2] >= 0));
    }
  });

  test('narrow windows (1280×860, 1000×640): view, panel and sphere inset fit without horizontal overflow', async ({ page }) => {
    for (const size of [
      { width: 1280, height: 860 },
      { width: 1000, height: 640 },
    ]) {
      await page.setViewportSize(size);
      await open(page, 'fa');
      await openObserver(page);
      await page.getByTestId('sky-cone').check();
      const layout = await page.evaluate(() => {
        const panel = document.querySelector('.observer-panel')!;
        const box = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
        return { panelOverflow: panel.scrollWidth - panel.clientWidth, fp: box('.observer-view').toJSON(), inset: box('.stage__viewport').toJSON(), stage: box('.stage').toJSON() };
      });
      expect(layout.panelOverflow).toBeLessThanOrEqual(0);
      expect(layout.inset.width).toBeGreaterThan(120);
      expect(layout.inset.height).toBeGreaterThan(120);
      expect(layout.fp.width).toBeGreaterThan(200);
      expect(layout.inset.right).toBeLessThanOrEqual(layout.stage.right + 0.5);
      expect(layout.inset.bottom).toBeLessThanOrEqual(layout.stage.bottom + 0.5);
      const info = await fp(page);
      expect((await sky(page)).aspect).toBeCloseTo(info.width / info.height, 12);
    }
  });

  test('screenshots: Persian observer view with cone, English with the sphere primary', async ({ page }) => {
    await open(page, 'fa');
    await setUtc(page, '2026-10-03 13:30:00');
    await openObserver(page);
    await page.locator('[data-cardinal="west"]').click();
    await page.getByTestId('sky-cone').check();
    await page.getByTestId('sky-cone-angle').fill('40');
    await expect(page.locator('.fp-label[data-label="west"]')).toHaveText('غرب');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.waitForTimeout(300);
    const fa = shot('p07-observer-fa.png');
    if (fa) await page.screenshot({ path: fa });
    await page.getByRole('button', { name: 'English' }).click();
    await page.getByTestId('sky-swap').click();
    await page.getByTestId('sky-centre-sphere').click();
    await page.waitForTimeout(300);
    const en = shot('p07-observer-sphere-primary-en.png');
    if (en) await page.screenshot({ path: en });
    await expect(page.getByTestId('fp-inset-caption')).toBeVisible();
  });
});
