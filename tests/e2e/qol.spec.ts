import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { pickOption } from './helpers';
const shots='.tmp-screenshots/qol-2026-11-02';
async function open(page:Page,mode='light',language='en') {
  await page.addInitScript(({mode,language})=>{if(!localStorage.getItem('sal.ui.v1'))localStorage.setItem('sal.ui.v1',JSON.stringify({version:1,state:{language,appTheme:mode}}));},{mode,language});
  await page.goto('/index.html?debug=1&skipLaunch=1');await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__?.getInfo()?.frames??0)).toBeGreaterThan(0);
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
}
async function pixels(page:Page,png:Buffer) {
  return page.evaluate(async base64=>{const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);const p=ctx.getImageData(0,0,c.width,c.height).data;let bright=0,blue=0,colored=0;for(let i=0;i<p.length;i+=4){/* >245 flags leaked pure-white surfaces while allowing intentional monochrome dark-mode active pills (#F2F2F0). */if(p[i]!>245&&p[i+1]!>245&&p[i+2]!>245)bright++;if(p[i+2]!>p[i]!+15||p[i+1]!>p[i]!+15)blue++;if(p[i]!>30)colored++;}return{bright:bright/(p.length/4),blue:blue/(p.length/4),colored,corner:Array.from(p.slice(0,4))};},png.toString('base64'));
}
for(const language of ['fa','en'])for(const mode of ['light','dark','red'])test(`QoL actual pixels all views ${language} ${mode}`,async({page})=>{
  await open(page,mode,language);mkdirSync(shots,{recursive:true});
  for(const width of [1360,1000,800]){
    await page.setViewportSize({width,height:width===1000?640:860});
    for(const view of ['sphere','observer','map','gnomon','experiments','satellites']) {
      await page.getByTestId('view-'+view).click();
      await page.screenshot({path:`${shots}/${language}-${mode}-${width}-${view}.png`});
      const p=await pixels(page,await page.screenshot());
      if(mode!=='light')expect(p.bright,view+' bright area').toBeLessThan(.015);
      if(mode==='red')expect(p.blue,view+' nonred area').toBeLessThan(.001);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  }
  await page.getByTestId('view-sphere').click();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  const canvas=await pixels(page,await page.locator('canvas.sphere-canvas').screenshot());
  expect(canvas.colored).toBeGreaterThan(200);
  if(mode==='light')expect(canvas.corner.slice(0,3)).toEqual([247,247,245]);else expect(Math.max(...canvas.corner.slice(0,3))).toBeLessThan(30);
  await page.reload();await expect(page.locator('html')).toHaveAttribute('data-theme',mode);
});

test('commands, RTL search, modal isolation, panel sizing and persistence',async({page})=>{
  await open(page,'dark','fa');await page.getByTestId('numeric-add-point').click();
  const before=await page.evaluate(()=>window.__SAL_DEBUG__!.construction());
  await page.locator('canvas.sphere-canvas').focus();await page.keyboard.press('Control+k');
  await page.locator('[cmdk-input]').fill('مثلث كروي');await expect(page.locator('[cmdk-item]:visible')).toHaveCount(2);
  await page.keyboard.press('Escape');expect(await page.evaluate(()=>window.__SAL_DEBUG__!.construction())).toEqual(before);
  await page.getByTestId('numeric-lon').focus();await page.keyboard.press('Control+k');await expect(page.locator('.command-dialog')).toHaveCount(0);
  await page.getByTestId('resize-tools').focus();await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('resize-tools')).toHaveAttribute('aria-valuenow','252');
  await page.reload();await expect(page.getByTestId('resize-tools')).toHaveAttribute('aria-valuenow','252');
  await page.getByTestId('control-center-open').click();await page.getByTestId('reset-layout').click();await pickOption(page, 'density', 'compact');await pickOption(page, 'ui-scale', '1.25');await page.getByTestId('control-center-close').click();
  await expect(page.getByTestId('resize-tools')).toHaveAttribute('aria-valuenow','236');
  await page.getByTestId('quick-theme-red').click();await expect(page.locator('html')).toHaveAttribute('data-theme','red');await page.getByTestId('quick-theme-dark').click();await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
});

test('theme changes reuse scientific scenes; draft numerals, stepping and escape',async({page})=>{
  await open(page);
  await expect.poll(()=>page.evaluate(()=>Object.keys(window.__SAL_DEBUG__?.getInfo()?.bodies.traces??{}).length)).toBe(2);
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const before=await page.evaluate(()=>({info:window.__SAL_DEBUG__!.getInfo(),observer:window.__SAL_DEBUG__!.observer(),construction:window.__SAL_DEBUG__!.construction()}));
  for(let i=0;i<12;i++)await page.getByTestId(`quick-theme-${['dark','red','light'][i%3]!}`).click();
  const after=await page.evaluate(()=>({info:window.__SAL_DEBUG__!.getInfo(),observer:window.__SAL_DEBUG__!.observer(),construction:window.__SAL_DEBUG__!.construction()}));
  expect(after.observer).toEqual(before.observer);expect(after.construction).toEqual(before.construction);expect(after.info?.activeScenes).toBe(1);expect(after.info?.geometries).toBe(before.info?.geometries);expect(after.info?.programs).toBe(before.info?.programs);
  await page.getByTestId('view-gnomon').click();await page.locator('[data-testid="gnomon-advanced-details"] > summary').click();const field=page.getByTestId('gnomon-height');const initial=await field.inputValue();
  await field.fill('-');await field.press('Enter');await expect(field).toHaveValue('-');await expect(field).toHaveAttribute('aria-invalid','true');
  await field.press('Escape');await expect(field).toHaveValue(initial);await field.fill('۱۲٫۵');await field.press('Enter');await expect(field).toHaveValue('12.5');
  await field.press('ArrowUp');await expect(field).toHaveValue('13.5');const box=(await field.boundingBox())!;await page.mouse.move(box.x+5,box.y+5);await page.mouse.wheel(0,300);await expect(field).toHaveValue('13.5');
});

test('red view PNG themes stay independent, with real alpha and accurate current preview',async({page})=>{
  await open(page,'red');await page.getByTestId('control-center-open').click();await page.getByTestId('cc-tab-export').click();await expect(page.getByTestId('export-preview')).toHaveCount(0);
  for(const mode of ['current','light','dark','transparent']) {
    await pickOption(page, 'export-theme', mode);await page.getByTestId('export-preview-button').click();await expect(page.getByTestId('export-preview')).toBeVisible();
    const corner=await page.getByTestId('export-preview').evaluate(async el=>{const img=el as HTMLImageElement;await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const x=c.getContext('2d')!;x.drawImage(img,0,0);return Array.from(x.getImageData(0,0,1,1).data);});
    if(mode==='transparent')expect(corner[3]).toBe(0);else if(mode==='light')expect(corner).toEqual([255,255,255,255]);else expect(Math.max(...corner.slice(0,3))).toBeLessThan(30);
    await expect(page.locator('html')).toHaveAttribute('data-theme','red');
  }
});
