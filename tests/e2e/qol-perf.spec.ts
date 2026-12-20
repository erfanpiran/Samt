import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
test('populated scene rendering sample',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('sal.ui.v1',JSON.stringify({version:1,state:{language:'en'}})));
  await page.goto('/index.html?debug=1&skipLaunch=1');
  await expect.poll(()=>page.evaluate(()=>window.__SAL_DEBUG__?.getInfo()?.frames??0)).toBeGreaterThan(0);
  for(let i=0;i<32;i++){await page.getByTestId('numeric-lon').fill(String(i*0.73));await page.getByTestId('numeric-lat').fill(String(i%9*7-28));await page.getByTestId('numeric-add-point').click();}
  const before=await page.evaluate(()=>window.__SAL_DEBUG__!.getInfo());
  const canvas=page.locator('canvas.sphere-canvas');const box=(await canvas.boundingBox())!;
  const start=Date.now();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
  for(let i=0;i<90;i++)await page.mouse.move(box.x+box.width/2+Math.sin(i/12)*100,box.y+box.height/2+Math.cos(i/12)*50);
  await page.mouse.up();const elapsed=Date.now()-start;
  const after=await page.evaluate(()=>window.__SAL_DEBUG__!.getInfo());
  mkdirSync('.tmp/qol-2026-11-02',{recursive:true});writeFileSync(`.tmp/qol-2026-11-02/perf-${process.env['SAL_QOL_PHASE']??'after'}.json`,JSON.stringify({before,after,elapsedMs:elapsed,renderedFps:(after!.frames-before!.frames)/(elapsed/1000),softwareGL:process.env['SAL_E2E_SOFTWARE_GL']},null,2));
  expect(after?.activeScenes).toBe(1);expect(after?.geometries).toBe(before?.geometries);
});
