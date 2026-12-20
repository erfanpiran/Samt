import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { pickOption } from './helpers';

async function open(page:Page,language='en') {
  await page.addInitScript(lang=>localStorage.setItem('sal.ui.v1',JSON.stringify({state:{language:lang},version:1})),language);
  await page.goto('/index.html?debug=1&skipLaunch=1'); await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__?.getInfo()?.frames??0)).toBeGreaterThan(0);
}
async function shot(page:Page,name:string) {
  if(process.env['SAL_SCREENSHOT_DIR']) {mkdirSync(process.env['SAL_SCREENSHOT_DIR'],{recursive:true});await page.screenshot({path:join(process.env['SAL_SCREENSHOT_DIR'],name+'.png')});}
}
async function workspace(page:Page) {await page.getByTestId('workspace-open').click();}
for(const language of ['fa','en']) test(`workspace themes, aspect, locale switching and numeric bounds ${language}`,async({page})=>{
  await open(page,language);
  const before=await page.evaluate(()=>({site:window.__SAL_DEBUG__!.observer(),objects:window.__SAL_DEBUG__!.construction()}));
  for(const width of [1360,1000,800]) {
    await page.setViewportSize({width,height:860});
    for(const theme of ['light','dark']) {
      await workspace(page);await pickOption(page, 'app-theme', theme);await page.getByTestId('workspace-close').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
      const errors=await page.evaluate(()=>[...document.querySelectorAll<HTMLElement>('input,select,button')].flatMap(el=>{
        if(!el.checkVisibility())return[];const r=el.getBoundingClientRect();
        const parent=el.closest('.panel,.timebar,.header,.stage__toolbar');if(!parent)return[];const p=parent.getBoundingClientRect();
        return r.left<p.left-1||r.right>p.right+1||r.left< -1||r.right>innerWidth+1?[el.dataset.testid??el.textContent?.slice(0,30)]:[];
      }));expect(errors).toEqual([]);
      const rects=await page.evaluate(()=>{const a=document.querySelector('.stage__toolbar')!.getBoundingClientRect(),b=document.querySelector('.mode-badge')!.getBoundingClientRect();return {toolbarBottom:a.bottom,badgeTop:b.top};});expect(rects.badgeTop).toBeGreaterThanOrEqual(rects.toolbarBottom-1);
      await shot(page,`workspace-${language}-${width}-${theme}`);
    }
  }
  for(const [ratio,value] of [['16:9',16/9],['4:3',4/3],['1:1',1],['9:16',9/16]] as const) {
    await workspace(page);await pickOption(page, 'workspace-ratio', ratio);await page.getByTestId('workspace-close').click();
    await expect.poll(async()=>{const b=await page.getByTestId('sphere-viewport').boundingBox();return b!.width/b!.height;}).toBeCloseTo(value,2);
  }
  await workspace(page);await pickOption(page, 'workspace-layout', 'focus');await page.getByTestId('workspace-close').click();
  await expect(page.locator('.panel--tools')).toBeHidden();await expect(page.locator('.sphere-canvas')).toBeVisible();
  await workspace(page);await pickOption(page, 'workspace-layout', 'stacked');await page.getByTestId('workspace-close').click();
  await expect(page.locator('.panel--tools')).toBeVisible();
  await page.getByRole('button',{name:language==='fa'?'English':'فارسی',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('dir',language==='fa'?'ltr':'rtl');
  expect(await page.evaluate(()=>({site:window.__SAL_DEBUG__!.observer(),objects:window.__SAL_DEBUG__!.construction()}))).toEqual(before);
});

test('triangle solver shows ambiguity, accepts Persian digits, draws atomically and invalidates stale results',async({page})=>{
  await open(page,'fa');await page.getByTestId('triangle-solver').locator('summary').first().click();
  for(const [key,value] of Object.entries({a:'۶۰',b:'۸۰',A:'۵۰'}))await page.getByTestId(`triangle-${key}`).fill(value);
  await page.getByTestId('triangle-solve').click();await expect(page.getByTestId('triangle-solution').locator('[data-option-value]')).toHaveCount(2);
  await pickOption(page, 'triangle-solution', '1');
  await page.getByTestId('triangle-draw').click();
  expect(await page.evaluate(()=>window.__SAL_DEBUG__!.construction().order.length)).toBe(4);
  await page.getByTestId('undo').click();expect(await page.evaluate(()=>window.__SAL_DEBUG__!.construction().order.length)).toBe(0);
  await page.getByTestId('triangle-a').fill('invalid');await expect(page.getByTestId('triangle-draw')).toHaveCount(0);
  await page.getByTestId('triangle-solve').click();await expect(page.getByTestId('triangle-solver').getByRole('alert')).toBeVisible();
  await page.getByTestId('triangle-example').click();await page.getByTestId('triangle-solve').click();await expect(page.getByTestId('triangle-solutions')).toContainText('90.000000°');
  await workspace(page);await pickOption(page, 'workspace-precision', '2');await page.getByTestId('workspace-close').click();
  await expect(page.getByTestId('triangle-solutions')).toContainText('90.00°');await shot(page,'triangle-solver-fa');
});

test('look direction details are independently hidden without changing camera or site',async({page})=>{
  await open(page);await page.getByTestId('view-observer').click();
  const before=await page.evaluate(()=>({camera:window.__SAL_DEBUG__!.skyCamera(),site:window.__SAL_DEBUG__!.observer()}));
  const viewport=await page.getByTestId('fp-viewport').boundingBox();
  await page.getByTestId('look-details-toggle').click();await expect(page.getByTestId('fp-readout')).toBeHidden();
  await page.getByTestId('observer-info-toggle').click();await expect(page.getByTestId('sky-panel')).toBeHidden();
  expect(await page.getByTestId('fp-viewport').boundingBox()).toEqual(viewport);
  expect(await page.evaluate(()=>({camera:window.__SAL_DEBUG__!.skyCamera(),site:window.__SAL_DEBUG__!.observer()}))).toEqual(before);
});

test('export preserves custom aspect and app theme; PNG preview alpha is real',async({page})=>{
  await open(page);await workspace(page);await pickOption(page, 'app-theme', 'dark');await page.getByTestId('workspace-close').click();
  await page.getByTestId('scene-export-open').click();await pickOption(page, 'export-theme', 'transparent');await pickOption(page, 'export-ratio', 'custom');
  await page.getByTestId('export-width').fill('2000');await page.getByTestId('export-height').fill('1000');await pickOption(page, 'export-resolution', '1280');
  await expect(page.getByTestId('export-ratio')).toHaveAttribute('data-value', 'custom');await expect(page.getByTestId('export-width')).toHaveValue('1280');await expect(page.getByTestId('export-height')).toHaveValue('640');
  await page.getByTestId('export-scale').fill('');await page.getByTestId('export-preview-button').click();await expect(page.getByTestId('export-status')).toHaveAttribute('role','alert');await expect(page.getByTestId('export-save')).toBeDisabled();await page.getByTestId('export-scale').fill('1');
  await page.getByTestId('export-preview-button').click();await expect(page.getByTestId('export-preview')).toBeVisible();
  const alpha=await page.getByTestId('export-preview').evaluate(async el=>{const img=el as HTMLImageElement;await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d')!;ctx.drawImage(img,0,0);return ctx.getImageData(0,0,1,1).data[3];});expect(alpha).toBe(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');await shot(page,'export-dark-app-transparent-file');
});

test('satellite centre distances, eccentric anomaly and malformed input retain the scene',async({page})=>{
  await open(page,'fa');await page.getByTestId('satellite-panel').locator('summary').first().click();await page.getByTestId('sat-add').click();
  await page.getByTestId('sat-name').fill('مدار آموزشی');await pickOption(page, 'sat-shape', 'distances');
  await page.getByTestId('sat-hp').fill('6000');await page.getByTestId('sat-save').click();
  await expect(page.getByTestId('sat-hp')).toHaveAttribute('aria-invalid','true');await expect(page.getByTestId('sat-error')).toBeVisible();
  await page.getByTestId('sat-hp').fill('۷۰۰۰');await page.getByTestId('sat-ha').fill('۹۰۰۰');await pickOption(page, 'sat-anomaly-kind', 'eccentric');
  await page.getByTestId('sat-anomalyDeg').fill('۹۰');await page.getByTestId('sat-save').click();await expect(page.getByTestId('sat-readout')).toBeVisible();
  await expect(page.getByTestId('sat-readout')).toContainText('8000.000');
  const before=await page.getByTestId('sat-observation').textContent();await page.getByTestId('sat-edit').click();await page.getByTestId('sat-e').fill('-');
  await page.getByTestId('sat-save').click();await expect(page.getByTestId('sat-error')).toBeVisible();expect(await page.getByTestId('sat-observation').textContent()).toBe(before);
  await expect(page.getByTestId('sat-e')).toHaveAttribute('aria-invalid','true');
});
