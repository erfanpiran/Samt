import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { collectConsoleProblems, pickOption } from './helpers';

async function open(page: Page, language: 'en'|'fa'='en') {
  await page.addInitScript(lang=>window.localStorage.setItem('sal.ui.v1',JSON.stringify({state:{language:lang},version:1})),language);
  await page.goto('/index.html?debug=1&skipLaunch=1'); await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
}
async function openEclipseLab(page: Page) {
  await page.getByTestId('view-experiments').click();
  const card = page.getByTestId('exp-card-eclipses');
  if ((await card.count()) > 0 && (await card.isVisible())) {
    await card.click();
  }
  await expect(page.getByTestId('eclipse-workspace')).toBeVisible();
}
async function load(page:Page,id:string) {
  await page.getByTestId('view-experiments').click();
  const back = page.getByTestId('exp-back-hub');
  if ((await back.count()) > 0 && (await back.isVisible())) await back.click();
  await pickOption(page, 'preset-select', id);
  await page.getByTestId('preset-load').click();
  await expect(page.getByTestId('eclipse-workspace')).toBeVisible();
  await expect(page.getByTestId('eclipse-local-classification')).toBeVisible();
}
async function search(page:Page,type:'solar'|'lunar',lo:string,hi:string) {
  await pickOption(page, 'eclipse-type', type); await page.getByTestId('eclipse-start').fill(lo); await page.getByTestId('eclipse-end').fill(hi); await page.getByTestId('eclipse-search').click();
}

test('global total vs local total/partial/unavailable: real workers, optional contacts and coherent UTC steps',async({page})=>{
  const errors=collectConsoleProblems(page); await open(page); await load(page,'solar-2024-nasa-peak');
  await expect(page.getByTestId('eclipse-global')).toContainText('Total'); await expect(page.getByTestId('eclipse-local-classification')).toContainText('Total');
  await expect(page.locator('[data-contact]')).toHaveCount(5); await page.getByTestId('eclipse-go-C2').click();
  await expect(page.getByTestId('time-utc')).toHaveValue('2024-04-08 18:15:03');
  await expect(page.getByTestId('eclipse-snapshot')).toContainText('2024-04-08 18:15:03 UTC');
  await expect(page.getByTestId('eclipse-disks')).toHaveAttribute('data-origin','topocentric');
  await expect(page.getByTestId('sphere-viewport')).toBeVisible();
  await load(page,'solar-2024-new-york'); await expect(page.getByTestId('eclipse-global')).toContainText('Total'); await expect(page.getByTestId('eclipse-local-classification')).toContainText('Partial');
  await expect(page.locator('[data-contact]')).toHaveCount(3); await expect(page.getByTestId('eclipse-go-C2')).toHaveCount(0);
  await page.getByTestId('eclipse-go-maximum').click(); await expect(page.getByTestId('time-utc')).toHaveValue('2024-04-08 19:25:33');
  await load(page,'solar-2024-tehran'); await expect(page.getByTestId('eclipse-local-classification')).toContainText('No visible local event'); await expect(page.locator('[data-contact]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('lunar Earth-shadow event with visible and entirely below-horizon local contacts',async({page})=>{
  const errors=collectConsoleProblems(page); await open(page); await load(page,'lunar-2025-new-york');
  await expect(page.getByTestId('eclipse-local-classification')).toContainText('All available contacts above'); await expect(page.locator('[data-contact]')).toHaveCount(7);
  await page.getByTestId('eclipse-go-maximum').click(); await expect(page.getByTestId('time-utc')).toHaveValue('2025-03-14 06:58:42');
  await expect(page.getByTestId('eclipse-umbra-disk')).toHaveCount(1); await expect(page.getByTestId('eclipse-occluder-disk')).toHaveCount(0);
  await load(page,'lunar-2025-tehran'); await expect(page.getByTestId('eclipse-local-classification')).toContainText('All available contacts below');
  await expect(page.locator('[data-contact]')).toHaveCount(7); await expect(page.getByTestId('eclipse-global')).toContainText('Total'); expect(errors).toEqual([]);
});

test('local annotations update after an existing map/numeric site edit and FOV/timeline stay connected',async({page})=>{
  const errors=collectConsoleProblems(page); await open(page); await load(page,'solar-2024-nasa-peak');
  await page.getByTestId('eclipse-open-map').click(); await expect(page.getByTestId('earth-map-svg')).toBeVisible();
  await page.getByTestId('observer-lat').fill('40.7166666667'); await page.getByTestId('observer-lon').fill('-74.0166666667'); await page.getByTestId('observer-height').fill('0'); await page.getByTestId('observer-apply').click();
  await openEclipseLab(page); await expect(page.getByTestId('eclipse-local-classification')).toContainText('Partial');
  await expect(page.getByTestId('eclipse-snapshot')).toContainText('40.716');
  await page.getByTestId('eclipse-go-maximum').click();
  await expect(page.getByTestId('time-utc')).toHaveValue('2024-04-08 19:25:33');
  const peakUtcMs=await page.evaluate(()=>window.__SAL_DEBUG__!.observer().utcMs);
  await pickOption(page, 'playback-step', 'minute'); await page.getByTestId('playback-step-forward').click();
  await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__!.observer().utcMs)).toBe(peakUtcMs+60000);
  await expect(page.getByTestId('time-utc')).toHaveValue('2024-04-08 19:26:33');
  await page.getByTestId('eclipse-open-sky').click(); await expect(page.locator('canvas.observer-canvas')).toBeVisible(); await expect(page.getByTestId('sky-fov-readout')).toBeVisible();
  await openEclipseLab(page); await expect(page.getByTestId('eclipse-local-classification')).toContainText('Partial'); expect(errors).toEqual([]);
});

test('bounded finder lists actual eclipses, empty range and invalid range; selection changes single UTC',async({page})=>{
  await open(page); await openEclipseLab(page);
  await search(page,'solar','2024-01-01 00:00:00','2025-01-01 00:00:00'); await expect(page.getByTestId('eclipse-select')).toHaveCount(2);
  await page.getByTestId('eclipse-select').first().click(); await expect(page.getByTestId('time-utc')).toHaveValue('2024-04-08 18:17:19');
  await search(page,'lunar','2024-03-01 00:00:00','2024-04-01 00:00:00'); await expect(page.getByTestId('eclipse-select')).toHaveCount(1); await expect(page.getByTestId('eclipse-results')).toContainText('Penumbral');
  await page.getByTestId('eclipse-select').click(); await expect(page.locator('[data-contact]')).toHaveCount(3);
  await search(page,'solar','2024-01-01 00:00:00','2024-01-02 00:00:00'); await expect(page.getByTestId('eclipse-results')).toContainText('No event');
  await search(page,'solar','1800-01-01 00:00:00','2024-01-02 00:00:00'); await expect(page.getByTestId('eclipse-results')).toContainText('1900');
});

test('cancel terminates a real worker during startup, then new work can finish without stale results',async({page})=>{
  await page.addInitScript(()=>{
    const NativeWorker=window.Worker, record=window as unknown as {p10Terminations:number}; record.p10Terminations=0;
    // Delay only posting the job to a real module Worker; never substitute calculated results.
    // Cancelling its queued startup is deterministic even on a very fast machine.
    window.Worker=class extends NativeWorker {
      private pending: ReturnType<typeof setTimeout> | undefined;
      override postMessage(message:unknown) { this.pending=setTimeout(()=>super.postMessage(message),1000); }
      override terminate() { clearTimeout(this.pending); record.p10Terminations++; super.terminate(); }
    };
  });
  await open(page); await openEclipseLab(page);
  await search(page,'solar','2024-01-01 00:00:00','2025-01-01 00:00:00'); await expect(page.getByTestId('eclipse-cancel')).toBeEnabled(); await page.getByTestId('eclipse-cancel').click();
  await expect(page.getByTestId('eclipse-job-status')).toContainText('cancel'); expect(await page.evaluate(()=>(window as unknown as {p10Terminations:number}).p10Terminations)).toBe(1);
  await search(page,'solar','2024-04-01 00:00:00','2024-04-10 00:00:00'); await expect(page.getByTestId('eclipse-select')).toHaveCount(1);
});

test('disk radius ratios stay physical through common zoom; sphere origin override does not overwrite preferences',async({page})=>{
  await open(page); await load(page,'solar-2024-nasa-peak'); await page.getByTestId('eclipse-go-maximum').click();
  const radius=async()=>({sun:Number(await page.getByTestId('eclipse-target-disk').getAttribute('r')),moon:Number(await page.getByTestId('eclipse-occluder-disk').getAttribute('r'))});
  const a=await radius(); await page.getByTestId('eclipse-zoom').fill('2'); const b=await radius(); expect(b.sun/a.sun).toBeCloseTo(2,12); expect(b.moon/a.moon).toBeCloseTo(2,12); expect(b.moon/b.sun).toBeCloseTo(a.moon/a.sun,12);
  const data=await page.evaluate(()=>window.__SAL_DEBUG__!.observer()); expect(Number(await page.getByTestId('eclipse-disks').getAttribute('data-utc'))).toBe(data.utcMs);
  await page.getByTestId('view-experiments').click();
  const back = page.getByTestId('exp-back-hub');
  if ((await back.count()) > 0 && (await back.isVisible())) await back.click();
  await page.getByTestId('preset-restore').click();
  await expect(page.getByTestId('view-experiments')).toHaveAttribute('aria-pressed','true');
});

test('screenshots for the record: Persian solar, lunar, English minimum window, white sphere inset',async({page})=>{
  const dir=process.env['SAL_SCREENSHOT_DIR']; test.skip(!dir,'set SAL_SCREENSHOT_DIR to capture screenshots'); mkdirSync(dir!,{recursive:true});
  await open(page,'fa'); await load(page,'solar-2024-nasa-peak'); await page.getByTestId('eclipse-go-maximum').click();
  await page.getByTestId('eclipse-local').scrollIntoViewIfNeeded(); await page.screenshot({path:join(dir!,'p10-circumstances-fa.png')});
  await page.getByTestId('eclipse-disks').scrollIntoViewIfNeeded();
  await page.screenshot({path:join(dir!,'p10-solar-fa.png')});
  await load(page,'lunar-2025-new-york'); await page.getByTestId('eclipse-go-maximum').click(); await page.getByTestId('eclipse-disks').scrollIntoViewIfNeeded(); await page.screenshot({path:join(dir!,'p10-lunar-fa.png')});
  await page.getByRole('button',{name:'English',exact:true}).click(); await page.setViewportSize({width:1000,height:640}); await page.getByTestId('eclipse-disks').scrollIntoViewIfNeeded();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true); await expect(page.getByTestId('sphere-viewport')).toBeVisible();
  // Wait for the actual ResizeObserver / GPU render, then verify that the resized sphere canvas fits its inset.
  await expect.poll(()=>page.evaluate(()=>{
    const info=window.__SAL_DEBUG__!.getInfo()!, r=document.querySelector('canvas.sphere-canvas')!.getBoundingClientRect();
    return Math.abs(info.canvasWidth/info.pixelRatio-r.width)<2;
  })).toBe(true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const chart=await page.getByTestId('eclipse-disks').boundingBox(), sheet=await page.getByTestId('eclipse-workspace').boundingBox();
  expect(chart!.y+chart!.height).toBeLessThanOrEqual(sheet!.y+sheet!.height);
  await page.screenshot({path:join(dir!,'p10-lunar-en-1000x640.png')});
});
