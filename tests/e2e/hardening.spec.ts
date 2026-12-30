import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers';

async function open(page: Page) {
  await page.addInitScript(() => localStorage.setItem('sal.ui.v1', JSON.stringify({state:{language:'en'},version:1})));
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
}
async function panel(page: Page, name: string) {
  await page.getByTestId('control-center-open').click();
  await page.getByTestId('control-center-drawer').getByRole('button',{name,exact:true}).click();
  await page.getByTestId('control-center-close').click();
}

test('panel visibility preserves unfinished triangle, coordinate, satellite and time drafts',async({page})=>{
  await open(page);
  await page.getByTestId('triangle-solver').locator('summary').first().click();
  await page.getByTestId('triangle-a').fill('60.123456789');
  await pickOption(page, 'numeric-frame', 'galactic');
  await page.getByTestId('numeric-lon').fill('-12.3456789');
  await panel(page,'Tools');await expect(page.locator('.panel--tools')).toBeHidden();await panel(page,'Tools');
  await expect(page.getByTestId('triangle-a')).toHaveValue('60.123456789');
  await expect(page.getByTestId('numeric-frame')).toHaveAttribute('data-value', 'galactic');
  await expect(page.getByTestId('numeric-lon')).toHaveValue('-12.3456789');
  await page.getByTestId('satellite-panel').locator(':scope > summary').click();await page.getByTestId('sat-add').click();
  await page.getByTestId('sat-name').fill('Unfinished orbit');await page.getByTestId('sat-e').fill('-');
  await panel(page,'Inspector');await panel(page,'Inspector');
  await expect(page.getByTestId('sat-name')).toHaveValue('Unfinished orbit');await expect(page.getByTestId('sat-e')).toHaveValue('-');
  await page.getByTestId('time-utc').fill('2026-12-31 23:59:');
  await panel(page,'Time and observer');await panel(page,'Time and observer');
  await expect(page.getByTestId('time-utc')).toHaveValue('2026-12-31 23:59:');
});

test('modal keyboard actions do not delete or undo the scene behind the dialog',async({page})=>{
  await open(page);await page.getByTestId('numeric-add-point').click();
  const before=await page.evaluate(()=>window.__SAL_DEBUG__!.construction());
  await page.getByTestId('control-center-open').click();
  await page.getByTestId('control-center-close').focus();
  await page.keyboard.press('Delete');await page.keyboard.press('Control+z');
  expect(await page.evaluate(()=>window.__SAL_DEBUG__!.construction())).toEqual(before);
  await page.keyboard.press('Escape');await expect(page.getByTestId('control-center-drawer')).toHaveCount(0);
  await expect(page.getByTestId('control-center-open')).toBeFocused();
  await page.locator('canvas.sphere-canvas').focus();await page.keyboard.press('Control+z');
  expect((await page.evaluate(()=>window.__SAL_DEBUG__!.construction())).order).toHaveLength(0);
});

test('an existing satellite draft cannot be discarded by starting a different editor',async({page})=>{
  await open(page);await page.getByTestId('satellite-panel').locator(':scope > summary').click();
  await page.getByTestId('sat-add').click();await page.getByTestId('sat-name').fill('Original');await page.getByTestId('sat-save').click();
  await page.getByTestId('sat-edit').click();await page.getByTestId('sat-name').fill('Unsaved edit');
  await expect(page.getByTestId('sat-add')).toBeDisabled();await expect(page.getByTestId('sat-remove')).toBeDisabled();
  await page.getByTestId('satellite-form').getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(page.getByTestId('sat-add')).toBeEnabled();await expect(page.getByTestId('satellite-item')).toContainText('Original');
});

test('persisted workspace preferences round-trip and reset without altering scientific state',async({page})=>{
  await open(page);await page.getByTestId('numeric-add-point').click();
  const before=await page.evaluate(()=>({objects:window.__SAL_DEBUG__!.construction(),observer:window.__SAL_DEBUG__!.observer(),camera:window.__SAL_DEBUG__!.skyCamera()}));
  await page.getByTestId('quick-theme-dark').click();
  await page.getByTestId('header-focus-toggle').click();
  await page.getByTestId('focus-control-center-open').click();
  await page.getByTestId('cc-tab-display').click();await pickOption(page, 'cc-coordinate-precision', '0');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('sal.ui.v1')!).state);
  expect(saved).toMatchObject({appTheme:'dark',workspaceLayout:'focus',workspaceRatio:'auto',coordinatePrecision:0});
  await page.getByTestId('cc-tab-workspace').click();await page.getByTestId('workspace-reset').click();await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');await expect(page.locator('.panel--tools')).toBeVisible();
  expect(await page.evaluate(()=>({objects:window.__SAL_DEBUG__!.construction(),observer:window.__SAL_DEBUG__!.observer(),camera:window.__SAL_DEBUG__!.skyCamera()}))).toEqual(before);
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('sal.ui.v1')!).state)).toMatchObject({language:'en',workspaceLayout:'standard',workspaceRatio:'auto',coordinatePrecision:2});
});

test('malformed and older preference payloads recover; valid settings survive reload',async({page})=>{
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await page.evaluate(()=>localStorage.setItem('sal.ui.v1','{broken-json'));await page.reload();
  await expect(page.locator('canvas.sphere-canvas')).toBeVisible();await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.evaluate(()=>localStorage.setItem('sal.ui.v1',JSON.stringify({version:1,state:{language:'en',panels:{tools:'wrong'},display:{showAxes:false}}})));
  await page.reload();await expect(page.locator('.panel--tools')).toBeVisible();await expect(page.locator('[data-display="showAxes"]')).not.toBeChecked();
  await page.getByTestId('quick-theme-dark').click();
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');await expect(page.locator('[data-display="showAxes"]')).not.toBeChecked();
});

test('satellite motion crosses UTC midnight; display rounding does not replace orbital input',async({page})=>{
  await open(page);await page.getByTestId('satellite-panel').locator(':scope > summary').click();await page.getByTestId('sat-add').click();
  await page.getByTestId('sat-name').fill('Midnight orbit');await page.getByTestId('sat-aKm').fill('7300.123456789');
  await page.getByTestId('sat-epoch').fill('2026-12-31T23:59:50Z');await page.getByTestId('sat-save').click();
  for(const time of ['2026-12-31 23:59:59','2027-01-01 00:00:01']) {
    await page.getByTestId('time-utc').fill(time);await page.getByTestId('time-utc-apply').click();
    await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__!.observer().utcMs)).toBe(Date.parse(time.replace(' ','T')+'Z'));
    const values=await page.getByTestId('sat-frame-readout').textContent();
    if(time.startsWith('2026'))await page.getByTestId('sat-frame-readout').evaluate((el,value)=>{el.dataset.previous=value!;},values);
    else expect(values).not.toBe(await page.getByTestId('sat-frame-readout').getAttribute('data-previous'));
  }
  await page.getByTestId('control-center-open').click();await page.getByTestId('cc-tab-display').click();await pickOption(page, 'cc-coordinate-precision', '0');await page.keyboard.press('Escape');
  await page.getByTestId('sat-edit').click();await expect(page.getByTestId('sat-aKm')).toHaveValue('7300.123456789');
  await expect(page.getByTestId('sat-epoch')).toHaveValue('2026-12-31T23:59:50.000Z');
});
