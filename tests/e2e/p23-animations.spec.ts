import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems } from './helpers';

async function open(page: Page, reduceMotion = false) {
  await page.addInitScript((rm) => {
    if (!localStorage.getItem('sal.ui.v1')) {
      localStorage.setItem('sal.ui.v1', JSON.stringify({ version: 1, state: { language: 'en', appTheme: 'light', reduceMotion: rm } }));
    }
    localStorage.removeItem('sal.learning.v1');
  }, reduceMotion);
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

async function dragCanvas(page: Page, dx: number, dy: number): Promise<void> {
  const box = (await page.locator('canvas.sphere-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + dx, cy + dy, { steps: 6 });
  await page.mouse.up();
}

const yaw = async (page: Page) => Number.parseFloat(await page.getByTestId('readout-yaw').innerText());

test('Stage P23: reduce motion persists across reload and completes transitions synchronously', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, false);

  await page.getByTestId('control-center-open').click();
  await page.getByTestId('cc-tab-display').click();
  const btn = page.getByTestId('cc-reduce-motion');
  await expect(btn).not.toBeChecked();
  await page.locator('label.cc-switch', { has: btn }).click();
  await expect(btn).toBeChecked();
  await page.getByTestId('control-center-close').click();

  await page.reload();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
  await page.getByTestId('control-center-open').click();
  await page.getByTestId('cc-tab-display').click();
  await expect(page.getByTestId('cc-reduce-motion')).toBeChecked();
  await page.getByTestId('control-center-close').click();

  await dragCanvas(page, 120, 0);
  await page.getByTestId('dock-reset-camera').click();
  expect(await page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.activeTransitions ?? -1)).toBe(0);
  await expect.poll(() => yaw(page)).toBeCloseTo(28, 1);

  await page.locator('[data-testid="formula-inspector"] > summary').click();
  await page.getByTestId('toggle-pzx').check();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.olympiad.pzxArcs ?? 0)).toBe(3);
  expect(await page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.activeTransitions ?? -1)).toBe(0);
  expect(errors).toEqual([]);
});

test('Stage P23: toggling P-Z-X reveals all 3 arcs cleanly and settles to 0 idle draws', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, false);

  await page.locator('[data-testid="formula-inspector"] > summary').click();
  await page.getByTestId('toggle-pzx').check();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.olympiad.pzxArcs ?? 0)).toBe(3);
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.activeTransitions ?? -1)).toBe(0);

  const settledFrames = await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.frames);
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.frames)).toBe(settledFrames);
  expect(errors).toEqual([]);
});

test('Stage P23: dock-reset-camera eases back smoothly and stops rendering frames when idle', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, false);

  await dragCanvas(page, 160, 40);
  await expect.poll(() => yaw(page)).not.toBeCloseTo(28, 0);

  await page.getByTestId('dock-reset-camera').click();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.activeTransitions ?? -1)).toBe(0);
  await expect.poll(() => yaw(page)).toBeCloseTo(28, 1);

  const settledFrames = await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.frames);
  await page.waitForTimeout(350);
  expect(await page.evaluate(() => window.__SAL_DEBUG__!.getInfo()!.frames)).toBe(settledFrames);
  expect(errors).toEqual([]);
});

test('Stage P23: dragging canvas mid-camera-tween immediately cancels the tween and honors pointer drag', async ({ page }) => {
  const errors = collectConsoleProblems(page);
  await open(page, false);

  await dragCanvas(page, 180, 0);
  const rotatedYaw = await yaw(page);
  expect(Math.abs(rotatedYaw - 28)).toBeGreaterThan(20);

  await page.getByTestId('dock-reset-camera').click();
  // Immediately interrupt the camera tween with a pointer drag in the opposite direction
  const box = (await page.locator('canvas.sphere-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  expect(await page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.activeTransitions ?? -1)).toBe(0);
  await page.mouse.move(cx + 120, cy, { steps: 4 });
  await page.mouse.up();
  const yawAfterDrag = await yaw(page);

  await page.waitForTimeout(550);
  const afterYaw = await yaw(page);
  expect(Math.abs(afterYaw - yawAfterDrag)).toBeLessThan(0.5); // tween stayed cancelled
  expect(Math.abs(afterYaw - 28)).toBeGreaterThan(5); // did not snap back to default 28°
  expect(errors).toEqual([]);
});
