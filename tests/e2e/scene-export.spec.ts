import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { collectConsoleProblems, pickOption } from './helpers';

export async function pngInfo(page: Page, data: string) {
  return page.evaluate(async src => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d')!; ctx.drawImage(img,0,0); const pixels = ctx.getImageData(0,0,c.width,c.height).data;
    let transparent=0,partial=0,opaque=0;
    for(let i=3;i<pixels.length;i+=4) { if(pixels[i]===0) transparent++; else if(pixels[i]===255) opaque++; else partial++; }
    const pixel=(x:number,y:number)=>[...pixels.slice((y*c.width+x)*4,(y*c.width+x)*4+4)];
    return {width:c.width,height:c.height,transparent,partial,opaque,corner:pixel(0,0),center:pixel(Math.floor(c.width/2),Math.floor(c.height/2))};
  },data);
}
async function save(page:Page,name:string) {
  const download = page.waitForEvent('download'); await page.getByTestId('export-save').click();
  const file=await download; const folder=process.env['SAL_SCREENSHOT_DIR'] ?? '.tmp/scene-export'; mkdirSync(folder,{recursive:true});
  const path=join(folder,name); await file.saveAs(path);
  return 'data:image/png;base64,'+readFileSync(path).toString('base64');
}
test('Three.js PNG has real alpha, independent dimensions, labels and themes without mutating the live scene', async ({page}) => {
  const errors=collectConsoleProblems(page);
  await page.setViewportSize({width:1000,height:640});
  await page.goto('/index.html?debug=1&skipLaunch=1'); await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__?.getInfo()?.frames??0)).toBeGreaterThan(0);
  await page.getByTestId('numeric-add-point').click();
  const id=await page.evaluate(()=>window.__SAL_DEBUG__!.construction().order[0]!);
  const before=await page.evaluate(id=>({point:window.__SAL_DEBUG__!.point(id),observer:window.__SAL_DEBUG__!.observer(),info:window.__SAL_DEBUG__!.getInfo()}),id);
  const camera=await page.getByTestId('camera-readout').innerText();
  // Removing HTML overlays must not remove exported points or labels: they come from model data.
  await page.evaluate(()=>document.querySelectorAll('.sphere-labels,.construction-overlay,.body-overlay').forEach(el=>el.remove()));
  await page.getByTestId('control-center-open').click();
  await page.getByTestId('cc-tab-export').click();
  await pickOption(page, 'export-theme', 'transparent');
  await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
  if (process.env['SAL_SCREENSHOT_DIR']) await page.screenshot({path:join(process.env['SAL_SCREENSHOT_DIR'],'export-panel-fa-1000.png')});
  const transparent=await save(page,'sphere-transparent-1920.png'); const a=await pngInfo(page,transparent);
  expect(a.width).toBe(1920); expect(a.height).toBe(1080); expect(a.corner).toEqual([0,0,0,0]); expect(a.center[3]).toBe(255);
  expect(a.transparent).toBeGreaterThan(500000); expect(a.opaque).toBeGreaterThan(100000); expect(a.partial).toBeGreaterThan(100);
  await pickOption(page, 'export-theme', 'dark'); await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
  const dark=await pngInfo(page,await save(page,'sphere-dark-1920.png'));
  expect(dark.transparent).toBe(0); expect(dark.partial).toBe(0); expect(dark.corner).toEqual([13,13,15,255]);
  await pickOption(page, 'export-theme', 'color'); await page.getByTestId('export-color').fill('#ff8800');
  await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
  expect((await pngInfo(page,await save(page,'sphere-color-1920.png'))).corner).toEqual([255,136,0,255]);
  await page.getByTestId('control-center-close').click();
  expect(await page.getByTestId('camera-readout').innerText()).toBe(camera);
  const after=await page.evaluate(id=>({point:window.__SAL_DEBUG__!.point(id),observer:window.__SAL_DEBUG__!.observer(),info:window.__SAL_DEBUG__!.getInfo()}),id);
  expect(after.point).toEqual(before.point); expect(after.observer).toEqual(before.observer);
  expect(after.info?.geometries).toBe(before.info?.geometries); expect(after.info?.activeScenes).toBe(1);
  expect(await page.locator('.app').evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe('rgb(13, 13, 15)');
  expect(errors).toEqual([]);
});

test('custom size errors recover, ratios and reset work, labels are rendered independently of DOM', async ({page})=>{
  await page.goto('/index.html?debug=1&skipLaunch=1'); await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  await page.getByTestId('control-center-open').click();
  await page.getByTestId('cc-tab-export').click();
  await pickOption(page, 'export-ratio', 'custom'); await page.getByTestId('export-width').fill('99999');
  await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-status')).toHaveAttribute('role','alert');
  await expect(page.getByTestId('export-save')).toBeDisabled();
  await page.getByTestId('export-width').fill('1024'); await page.getByTestId('export-height').fill('1024');
  await pickOption(page, 'export-theme', 'light'); await page.getByTestId('export-scale').fill('2'); await page.getByTestId('export-reset').click();
  await expect(page.getByTestId('export-scale')).toHaveValue('1');
  await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
  const withLabels=await page.getByTestId('export-preview').getAttribute('src');
  await page.getByTestId('control-center-close').click();
  await page.locator('[data-display="showLabels"]').uncheck(); await page.getByTestId('control-center-open').click(); await page.getByTestId('cc-tab-export').click();
  await pickOption(page, 'export-ratio', 'custom');
  await page.getByTestId('export-width').fill('1024'); await page.getByTestId('export-height').fill('1024');
  await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
  expect(await page.getByTestId('export-preview').getAttribute('src')).not.toBe(withLabels);
  for (const [ratio,w,h] of [['4:3','1024','768'],['1:1','1024','1024'],['4:5','819','1024'],['9:16','576','1024']]) {
    await pickOption(page, 'export-ratio', ratio!); await expect(page.getByTestId('export-width')).toHaveValue(w!); await expect(page.getByTestId('export-height')).toHaveValue(h!);
  }
});

test('4K resolution and portrait alpha work on a HiDPI browser without stretching or DPR multiplication', async ({browser})=>{
  const context=await browser.newContext({viewport:{width:1000,height:640},deviceScaleFactor:2});
  const page=await context.newPage();
  try {
    await page.goto('/index.html?debug=1&skipLaunch=1'); await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    await page.getByRole('button',{name:'English',exact:true}).click();
    await page.getByTestId('control-center-open').click();
    await page.getByTestId('cc-tab-export').click();
    await pickOption(page, 'export-theme', 'transparent');
    await pickOption(page, 'export-resolution', '3840');
    await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
    if (process.env['SAL_SCREENSHOT_DIR']) await page.screenshot({path:join(process.env['SAL_SCREENSHOT_DIR'],'export-panel-en-hidpi.png')});
    const landscape=await pngInfo(page,await save(page,'sphere-transparent-4k.png'));
    expect([landscape.width,landscape.height]).toEqual([3840,2160]); expect(landscape.corner[3]).toBe(0);
    await pickOption(page, 'export-ratio', '9:16'); await pickOption(page, 'export-resolution', '1280');
    await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
    const portrait=await pngInfo(page,await save(page,'sphere-portrait.png'));
    expect([portrait.width,portrait.height]).toEqual([720,1280]); expect(portrait.corner[3]).toBe(0); expect(portrait.center[3]).toBe(255);
  } finally { await context.close(); }
});
