import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

// Interaction tests of the P03 construction tools against the built renderer (Chromium, software WebGL).
// Clicks are aimed with the read-only debug projection of EQJ directions (?debug=1); measurements are read from the UI.

type V = readonly [number, number, number];
const RAD = Math.PI / 180;
const radec = (raHours: number, decDeg: number): V => [
  Math.cos(decDeg * RAD) * Math.cos(raHours * 15 * RAD),
  Math.cos(decDeg * RAD) * Math.sin(raHours * 15 * RAD),
  Math.sin(decDeg * RAD),
];

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (!window.localStorage.getItem('sal.ui.v1')) window.localStorage.setItem('sal.ui.v1', JSON.stringify({ state: { language: 'en' }, version: 1 }));
  });
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__?.getInfo()?.frames ?? 0)).toBeGreaterThan(0);
}

async function project(page: Page, v: V): Promise<{ x: number; y: number; front: boolean }> {
  const p = await page.evaluate((eqj) => window.__SAL_DEBUG__?.projectEqj(eqj), v);
  if (!p) throw new Error('no projection');
  return p;
}

async function clickEqj(page: Page, v: V): Promise<void> {
  const p = await project(page, v);
  await page.mouse.click(p.x, p.y);
}

const objects = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__?.construction().order.length ?? -1);
const state = (page: Page) => page.evaluate(() => window.__SAL_DEBUG__!.construction());

async function addPointNumeric(page: Page, ra: string, dec: string, unit: 'hours' | 'degrees' = 'hours'): Promise<void> {
  await pickOption(page, 'numeric-frame', 'equatorial');
  await page.getByTestId('numeric-lon').fill(ra);
  await pickOption(page, 'numeric-lon-unit', unit);
  await page.getByTestId('numeric-lat').fill(dec);
  await page.getByTestId('numeric-add-point').click();
}

async function tool(page: Page, id: string): Promise<void> {
  await page.locator(`button[data-tool="${id}"]`).click();
}

const angleSumDeg = async (page: Page): Promise<number> => Number.parseFloat((await page.getByTestId('angle-sum').innerText()).replace('°', ''));

test.describe('P03 construction tools', () => {
  test('point tool: clicks on the sphere add points; outside the sphere and on panels nothing is created', async ({ page }) => {
    const problems = collectConsoleProblems(page);
    await open(page);
    await tool(page, 'point');
    await expect(page.getByTestId('mode-badge')).toContainText('Create: Point');
    const box = (await page.locator('canvas.sphere-canvas').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.click(cx, cy);
    await page.mouse.click(cx + 60, cy - 40);
    expect(await objects(page)).toBe(2);
    await page.mouse.click(box.x + 6, box.y + box.height - 6); // corner of the viewport: outside the sphere
    await expect(page.getByTestId('tool-message')).toContainText('outside the sphere');
    await page.locator('.panel--tools h2').click(); // a panel
    await page.locator('.panel--inspector h2').click();
    expect(await objects(page)).toBe(2);
    await expect(page.locator('.cpoint')).toHaveCount(2);
    expect(problems).toEqual([]);
  });

  test('dragging beyond the threshold rotates the view instead of placing a point', async ({ page }) => {
    await open(page);
    await tool(page, 'point');
    const yawBefore = await page.getByTestId('readout-yaw').innerText();
    const box = (await page.locator('canvas.sphere-canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    expect(await objects(page)).toBe(0);
    await expect(page.getByTestId('readout-yaw')).not.toHaveText(yawBefore);
  });

  test('numeric equatorial input: RA in hours and in degrees give the same point; RA wraps, Dec does not', async ({ page }) => {
    await open(page);
    await addPointNumeric(page, '6', '0', 'hours');
    await expect(page.getByTestId('point-position')).toContainText('6.00 h (90.00°)');
    await addPointNumeric(page, '90', '0', 'degrees');
    await expect(page.getByTestId('point-position')).toContainText('6.00 h (90.00°)');
    await addPointNumeric(page, '25', '0', 'hours'); // P04: longitudes are wrapped, 25 h → 1 h
    await expect(page.getByTestId('coord-equatorial')).toContainText('1.00 h (15.00°)');
    await addPointNumeric(page, '1', '91', 'hours'); // latitudes are never wrapped: rejected
    await expect(page.locator('.numeric [role="alert"]')).toBeVisible();
    expect(await objects(page)).toBe(3);
  });

  test('arc and triangle by clicking points; the inspector shows angular measurements', async ({ page }) => {
    await open(page);
    const P = [radec(19, 0), radec(21, 0), radec(20, 40)] as const;
    await addPointNumeric(page, '19', '0');
    await addPointNumeric(page, '21', '0');
    await addPointNumeric(page, '20', '40');
    for (const p of P) expect((await project(page, p)).front).toBe(true);

    await tool(page, 'arc');
    await clickEqj(page, P[0]);
    await expect(page.getByTestId('tool-hint')).toContainText('second point');
    await clickEqj(page, P[1]);
    await expect(page.getByTestId('tool-message')).toContainText('Arc AB added');
    await expect(page.getByTestId('arc-length')).toContainText('30.000000°');

    await tool(page, 'triangle');
    for (const p of P) await clickEqj(page, p);
    await expect(page.getByTestId('tool-message')).toContainText('Triangle ABC added');
    await expect(page.getByTestId('selection')).toHaveAttribute('data-kind', 'triangle');
    expect(await angleSumDeg(page)).toBeGreaterThan(180);
    await expect(page.getByTestId('area')).toContainText('sr');
    await expect(page.getByTestId('triangle-sides')).toContainText('a =');
  });

  test('octant example: angle sum 270°; dragging a vertex updates live; one undo restores 270°; redo reapplies', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    await expect(page.getByTestId('angle-sum')).toHaveText('270.000000°');
    await expect(page.getByTestId('excess')).toContainText('90.000000°');
    await expect(page.getByTestId('area')).toContainText('1.570796327 sr');

    // loading the example turns the view toward (1,1,1): yaw 135°, pitch ≈ 35.3°
    await expect(page.getByTestId('readout-yaw')).toHaveText('135.0°');
    const yawBefore = await page.getByTestId('readout-yaw').innerText();
    const c = await project(page, [0, 0, 1]);
    expect(c.front).toBe(true);
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.mouse.move(c.x + 30, c.y + 30, { steps: 6 });
    await expect(page.getByTestId('mode-badge')).toContainText('moving point');
    // live: while the button is still down, the dragged point's coordinates in the inspector already changed
    await expect(page.getByTestId('selection-name')).toHaveText('C');
    const midDrag = await page.getByTestId('point-position').innerText();
    expect(midDrag).not.toContain('+90.00000°');
    await page.mouse.move(c.x + 50, c.y + 60, { steps: 6 });
    await expect(page.getByTestId('point-position')).not.toHaveText(midDrag);
    await page.mouse.up();
    // moving a point never rotates the camera
    await expect(page.getByTestId('readout-yaw')).toHaveText(yawBefore);
    await page.locator('[data-object="t1"]').click();
    const moved = await angleSumDeg(page);
    expect(Math.abs(moved - 270)).toBeGreaterThan(1);

    await page.getByTestId('undo').click();
    await expect(page.getByTestId('angle-sum')).toHaveText('270.000000°'); // ONE history entry for the whole drag
    await page.getByTestId('redo').click();
    expect(await angleSumDeg(page)).toBeCloseTo(moved, 6);
  });

  test('deleting a point removes its dependents (listed beforehand); undo/redo and keyboard shortcuts work', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    expect(await objects(page)).toBe(7);
    await expect(page.getByTestId('readout-yaw')).toHaveText('135.0°');
    await clickEqj(page, [1, 0, 0]); // select tool: click point A
    await expect(page.getByTestId('selection-name')).toHaveText('A');
    await expect(page.getByTestId('delete')).toContainText('3 dependent');
    await page.getByTestId('delete').click();
    expect(await objects(page)).toBe(3); // B, C and arc BC remain
    await expect(page.getByTestId('tool-message')).toContainText('3 dependent object(s)');
    expect(Object.values((await state(page)).statuses).every((s) => s === 'ok')).toBe(true); // no dangling references
    await page.getByTestId('undo').click();
    expect(await objects(page)).toBe(7);
    await page.getByTestId('redo').click();
    expect(await objects(page)).toBe(3);
    // keyboard: select B, Delete, Ctrl+Z
    await clickEqj(page, [0, 1, 0]);
    await page.keyboard.press('Delete');
    expect(await objects(page)).toBe(1);
    await page.keyboard.press('Control+z');
    expect(await objects(page)).toBe(3);
    await page.keyboard.press('Control+y');
    expect(await objects(page)).toBe(1);
  });

  test('undo/Delete shortcuts are ignored while typing in a field', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    await clickEqj(page, [1, 0, 0]);
    await page.getByTestId('numeric-lon').click();
    await page.keyboard.type('12');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Backspace');
    expect(await objects(page)).toBe(7);
    await expect(page.getByTestId('selection-name')).toHaveText('A');
  });

  test('antipodal arc: no random arc — a guide point (on the far side only with explicit far-side picking)', async ({ page }) => {
    await open(page);
    const near = radec(20, 0);
    const far = radec(8, 0); // antipode of `near`
    const guide = radec(20, 50);
    await addPointNumeric(page, '20', '0');
    await addPointNumeric(page, '8', '0');
    await addPointNumeric(page, '20', '50');
    expect((await project(page, far)).front).toBe(false);

    // default: the visible hemisphere only — clicking where the far point projects selects nothing
    await tool(page, 'select');
    await clickEqj(page, far);
    expect((await state(page)).selection).toEqual([]);
    await page.getByTestId('far-side').check();
    await clickEqj(page, far);
    expect((await state(page)).selection).toEqual(['p2']);
    await page.getByTestId('far-side').uncheck();

    await tool(page, 'arc');
    await clickEqj(page, near);
    await page.getByTestId('far-side').check();
    await clickEqj(page, far);
    await expect(page.getByTestId('tool-message')).toContainText('antipodal');
    await expect(page.getByTestId('tool-hint')).toContainText('guide point');
    expect((await state(page)).order).toEqual(['p1', 'p2', 'p3']); // nothing drawn yet
    await page.getByTestId('far-side').uncheck();
    await clickEqj(page, guide);
    await expect(page.getByTestId('tool-message')).toContainText('Arc AB added');
    await expect(page.getByTestId('arc-length')).toContainText('180.000000°');
    await expect(page.getByTestId('selection')).toContainText('guided');
  });

  test('an edit that makes a triangle collinear shows it as invalid with an explanation (no stale numbers); undo fixes it', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    await page.locator('[data-object="p3"]').click(); // C
    await page.getByTestId('edit-lon').fill('3');
    await page.getByTestId('edit-lat').fill('0');
    await page.getByTestId('edit-apply').click();
    await page.locator('[data-object="t1"]').click();
    await expect(page.getByTestId('selection-invalid')).toContainText('one great circle');
    await expect(page.getByTestId('angle-sum')).toHaveCount(0);
    await expect(page.locator('[data-object="t1"] .badge--invalid')).toBeVisible();
    await page.keyboard.press('Control+z');
    await expect(page.getByTestId('angle-sum')).toHaveText('270.000000°');
  });

  test('great vs small circle demo; small circle by pole + click; great circle from a numeric pole', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="great-vs-small"]').click();
    await expect(page.getByTestId('sc-class')).toContainText('not a geodesic');
    await expect(page.getByTestId('sc-rho')).toContainText('45.000000°');
    await page.locator('[data-object="g1"]').click();
    await expect(page.getByTestId('selection')).toContainText('great circle (geodesic)');

    await tool(page, 'small-circle');
    await clickEqj(page, [0, 0, 1]); // pole N
    await expect(page.getByTestId('tool-hint')).toContainText('angular radius');
    await clickEqj(page, radec(3, 60));
    await expect(page.getByTestId('tool-message')).toContainText('Small circle');
    const rhoText = await page.getByTestId('sc-rho').innerText();
    expect(Number.parseFloat(rhoText)).toBeCloseTo(30, 3); // ≈ 30° from the pole (click precision)

    await tool(page, 'great-circle');
    await page.getByTestId('numeric-lon').fill('0');
    await page.getByTestId('numeric-lat').fill('90');
    await page.getByTestId('numeric-add-gc').click();
    await expect(page.getByTestId('gc-pole')).toContainText('+90.00°');
  });

  test('points have front/back styling and stay readable at maximum zoom', async ({ page }) => {
    await open(page);
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    await expect(page.getByTestId('readout-yaw')).toHaveText('135.0°');
    await expect(page.locator('.cpoint.is-back')).toHaveCount(0);
    const canvas = page.locator('canvas.sphere-canvas');
    await canvas.focus();
    for (let i = 0; i < 36; i += 1) await page.keyboard.press('ArrowRight'); // 180° around the vertical axis
    // A and B (on the equator) are now on the far side; C (north pole) stays visible because the camera looks from above
    await expect(page.locator('.cpoint.is-back')).toHaveCount(2);
    await expect(page.locator('.cpoint[data-id="p3"]')).not.toHaveClass(/is-back/);
    expect((await project(page, [1, 0, 0])).front).toBe(false);
    await page.getByTestId('far-side').check(); // labels of far points remain visible but faint
    await page.keyboard.press('0');
    await page.getByTestId('view-experiments').click();
    await page.locator('[data-example="octant"]').click();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < 30; i += 1) await page.mouse.wheel(0, -240);
    const size = await page.locator('.cpoint__label').first().evaluate((el) => getComputedStyle(el).fontSize);
    expect(size).toBe('13px'); // constant on-screen size, independent of zoom
  });
});
