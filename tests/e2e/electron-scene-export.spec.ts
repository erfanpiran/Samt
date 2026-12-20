import { mkdirSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp, closeApp, probePng, stubSaveDialog } from './electronApp';
import { pickOption } from './helpers';

test('native scene PNG preserves alpha, cancel/write errors recover, full-window screenshot stays available', async () => {
  const {app,page}=await launchApp();
  const folder=resolve('.tmp/scene-export-electron'); mkdirSync(folder,{recursive:true});
  const target=resolve(folder,'scene.png');
  try {
    await page.getByTestId('scene-export-open').click();
    await pickOption(page, 'export-theme', 'transparent');
    await page.getByTestId('export-preview-button').click(); await expect(page.getByTestId('export-preview')).toBeVisible();
    await stubSaveDialog(app,{canceled:false,filePath:target}); await page.getByTestId('export-save').click();
    await expect(page.getByTestId('export-status')).toContainText('scene.png');
    const probe=await probePng(page,readFileSync(target),[[0,0],[960,540]],{x:0,y:0,width:1920,height:1080});
    expect(probe.width).toBe(1920); expect(probe.height).toBe(1080);
    expect(probe.pixels[0]).toEqual([0,0,0,0]); expect(probe.pixels[1]?.[3]).toBe(255);
    await stubSaveDialog(app,{canceled:true}); await page.getByTestId('export-save').click();
    await expect(page.getByTestId('export-status')).toContainText('لغو');
    await stubSaveDialog(app,{canceled:false,filePath:resolve(folder,'missing-folder','bad.png')}); await page.getByTestId('export-save').click();
    await expect(page.getByTestId('export-status')).toHaveAttribute('role','alert');
    await expect(page.getByTestId('export-status')).toContainText('پوشه');
    await page.getByTestId('scene-export-close').click();
    await stubSaveDialog(app,{canceled:false,filePath:resolve(folder,'full-app.png')}); await page.getByTestId('save-image').click();
    await expect(page.getByTestId('save-status')).toContainText('full-app.png'); expect(existsSync(resolve(folder,'full-app.png'))).toBe(true);
    expect(readdirSync(folder).filter(n=>n.endsWith('.tmp'))).toEqual([]);
    const rejected=await page.evaluate(async()=>{
      const bridge=(window as unknown as {labBridge:{saveSceneImage(language:string,png:string):Promise<unknown>}}).labBridge;
      return bridge.saveSceneImage('en','data:image/png;base64,AAAA');
    });
    expect(rejected).toEqual({status:'error',code:'empty-image'});
  } finally { await closeApp(app); }
});
