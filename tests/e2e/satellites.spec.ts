import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import refs from '../fixtures/satellite-references.json';
import { collectConsoleProblems, pickOption } from './helpers';
import { addClassicalSatellite, openSatellitePanel } from './satelliteHelpers';

async function snapshot(page: Page, name: string) {
  const dir=process.env['SAL_SCREENSHOT_DIR']; if (!dir) return;
  mkdirSync(dir,{recursive:true}); await page.screenshot({path:join(dir,`${name}.png`)});
}
async function contained(page: Page) {
  const errors = await page.getByTestId('satellite-panel').evaluate(panel => {
    const bounds=panel.getBoundingClientRect();
    return [...panel.querySelectorAll('input,select,textarea,button,dd')].flatMap(el=> { const r=el.getBoundingClientRect(); return r.width && (r.left < bounds.left-1 || r.right > bounds.right+1) ? [el.outerHTML.slice(0,150)] : []; });
  }); expect(errors).toEqual([]);
}
for (const language of ['fa','en']) for (const width of [1000,1360]) test(`satellites classical/TLE/OMM offline, RTL and controls ${language} ${width}px`, async ({page}) => {
  const errors=collectConsoleProblems(page);
  await page.setViewportSize({width,height:860});
  await page.addInitScript(lang=>localStorage.setItem('sal.ui.v1',JSON.stringify({state:{language:lang},version:1})),language);
  await page.goto('/index.html?debug=1&skipLaunch=1'); await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__?.getInfo()?.frames??0)).toBeGreaterThan(0);
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined)); await page.context().setOffline(true);
  expect(await page.locator('.satellite-overlay .cpoint').count()).toBe(0);
  await openSatellitePanel(page); await page.getByTestId('sat-add').click(); await page.getByTestId('sat-name').fill(language==='fa'?'ماهوارهٔ آموزشی':'Educational satellite');
  await expect(page.getByTestId('sat-aKm')).toHaveCSS('direction','ltr');
  await page.getByTestId('sat-e').fill('0'); await page.getByTestId('sat-save').click(); await expect(page.getByTestId('sat-error')).toContainText(language==='fa'?'ناپایدار':'unstable');
  await page.getByTestId('sat-e').fill('.05'); await page.getByTestId('sat-epoch').fill(''); await page.getByTestId('sat-save').click(); await expect(page.getByTestId('sat-error')).toBeVisible();
  await page.getByTestId('sat-epoch').fill('2026-10-09T12:00:00Z');
  await pickOption(page, 'sat-anomaly-kind', 'true');
  await contained(page); await page.getByTestId('sat-aKm').scrollIntoViewIfNeeded(); await snapshot(page,`satellite-form-${language}-${width}`);
  await page.getByTestId('sat-save').click(); await expect(page.locator('.satellite-overlay .cpoint')).toHaveCount(1);
  const original=await page.evaluate(()=>({observer:window.__SAL_DEBUG__!.observer(),construction:window.__SAL_DEBUG__!.construction()}));
  await page.getByTestId('sat-center').click(); await page.getByTestId('sat-track').check();
  await page.getByTestId('sat-orbit-toggle').check(); await expect(page.getByTestId('sat-orbit').locator('path').first()).toHaveAttribute('d',/^M/);
  await contained(page); await snapshot(page,`satellite-orbit-${language}-${width}`);
  await page.getByTestId('sat-enabled').uncheck(); await expect(page.locator('.satellite-overlay .cpoint')).toHaveCount(0);
  expect(await page.evaluate(()=>({observer:window.__SAL_DEBUG__!.observer(),construction:window.__SAL_DEBUG__!.construction()}))).toEqual(original);
  await page.getByTestId('sat-enabled').check(); await expect(page.locator('.satellite-overlay .cpoint')).toHaveCount(1);
  await page.getByTestId('sat-edit').click(); await pickOption(page, 'sat-shape', 'altitudes');
  await page.getByTestId('sat-hp').fill('500'); await page.getByTestId('sat-ha').fill('1200'); await page.getByTestId('sat-save').click();
  await expect(page.getByTestId('satellite-item')).toHaveCount(1);
  await page.getByTestId('view-observer').click(); await expect(page.locator('.fp-point[data-id^="satellite:"]')).toHaveCount(1);
  await page.getByTestId('view-sphere').click(); await page.getByTestId('sat-remove').click(); await expect(page.locator('.satellite-overlay .cpoint')).toHaveCount(0);
  // Historical fixture is explicitly stale at modern selected UTC; parsed fields cannot be independently edited.
  await page.getByTestId('sat-add').click(); await page.getByTestId('sat-name').fill('Vanguard verification'); await pickOption(page, 'sat-mode', 'tle');
  await page.getByTestId('sat-source').fill(refs.published[0]!.lines.join('\n').slice(0,-1)+'0'); await page.getByTestId('sat-save').click(); await expect(page.getByTestId('sat-error')).toBeVisible();
  await page.getByTestId('sat-import').setInputFiles({name:'vanguard.tle',mimeType:'text/plain',buffer:Buffer.from(refs.published[0]!.lines.join('\n'))});
  await expect(page.getByTestId('sat-source')).toHaveCSS('direction','ltr'); await page.getByTestId('sat-save').click();
  await expect(page.getByTestId('sat-stale')).toBeVisible(); await expect(page.getByTestId('sat-passes')).toBeDisabled();
  await expect(page.getByTestId('sat-readout').locator('input[type=number]')).toHaveCount(0); await contained(page);
  // Change selected app UTC; current observer/time drives result, not today's system time.
  await page.getByTestId('time-utc').fill('2000-06-27 18:50:20'); await page.getByTestId('time-utc-apply').click();
  await expect(page.getByTestId('sat-stale')).toHaveCount(0); await expect(page.getByTestId('sat-passes')).toBeEnabled();
  await page.getByTestId('sat-center').click(); await page.getByTestId('sat-observation').scrollIntoViewIfNeeded(); await snapshot(page,`satellite-tle-${language}-${width}`);
  const before=await page.getByTestId('sat-observation').textContent();
  await page.getByTestId('time-utc').fill('2000-06-27 19:50:20'); await page.getByTestId('time-utc-apply').click(); await expect(page.getByTestId('sat-observation')).not.toHaveText(before!);
  await page.getByTestId('sat-edit').click(); await pickOption(page, 'sat-mode', 'omm');
  await page.getByTestId('sat-source').fill(JSON.stringify({ NORAD_CAT_ID:5,EPOCH:'2000-06-27T18:50:19.733568',INCLINATION:34.2682,RA_OF_ASC_NODE:348.7242,ECCENTRICITY:.1859667,ARG_OF_PERICENTER:331.7664,MEAN_ANOMALY:19.3264,MEAN_MOTION:10.82419157,BSTAR:.000028098,MEAN_MOTION_DOT:.00000023,MEAN_MOTION_DDOT:0 }));
  await page.getByTestId('sat-save').click(); await expect(page.getByTestId('sat-readout')).toContainText('OMM'); await expect(page.getByTestId('satellite-item')).toHaveCount(1);
  await page.getByTestId('sat-passes').click(); await expect(page.getByTestId('sat-pass-results')).toBeVisible(); await contained(page);
  expect(errors).toEqual([]);
});

test('satellite PNG contains model annotations after HTML overlay removal, with real alpha', async ({page}) => {
  await page.goto('/index.html?debug=1&skipLaunch=1'); await addClassicalSatellite(page); await page.getByTestId('sat-center').click();
  await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
  await page.evaluate(()=>document.querySelector('.satellite-overlay')?.remove());
  await page.getByTestId('control-center-open').click(); await page.getByTestId('cc-tab-export').click(); await pickOption(page, 'export-theme', 'transparent');
  await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
  const info=await page.getByTestId('export-preview').evaluate(async element=> {
    const image=element as HTMLImageElement; await image.decode();
    const canvas=document.createElement('canvas'); canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
    const ctx=canvas.getContext('2d')!; ctx.drawImage(image,0,0);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let magenta=0; for(let i=0;i<pixels.length;i+=4) if(pixels[i]!>90 && pixels[i]!>pixels[i+1]!*1.8 && pixels[i+2]!>pixels[i+1]!*1.5 && pixels[i+3]!>150) magenta++;
    return {magenta,cornerAlpha:pixels[3]};
  });
  expect(info.cornerAlpha).toBe(0); expect(info.magenta).toBeGreaterThan(100);
});

test('an always-above-horizon ideal geosynchronous orbit reports clipped contacts and a window maximum', async ({page}) => {
  await page.addInitScript(()=>localStorage.setItem('sal.ui.v1',JSON.stringify({state:{language:'en'},version:1})));
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await page.getByTestId('time-utc').fill('2000-01-01 12:00:00'); await page.getByTestId('time-utc-apply').click();
  await openSatellitePanel(page); await page.getByTestId('sat-add').click(); await page.getByTestId('sat-name').fill('Ideal near-geosynchronous');
  for(const [key,value] of [['aKm','42164'],['e','0.001'],['iDeg','1'],['raanDeg','0'],['omegaDeg','0']]) await page.getByTestId(`sat-${key}`).fill(value!);
  await page.getByTestId('sat-save').click(); await page.getByTestId('sat-passes').click();
  await expect(page.getByTestId('sat-pass-results').locator('.satellite-pass')).toHaveCount(1);
  await expect(page.getByTestId('sat-pass-results')).toContainText('Maximum within search window');
  expect((await page.getByTestId('sat-pass-results').innerText()).match(/Outside search window/g)).toHaveLength(2);
});
