/* global document */
// NSIS portable wrappers do not forward the inspector stderr pipe expected by _electron.launch.
// Launch the actual wrapper, then connect to its actual child through loopback-only debug ports.
// Each run owns a Unicode profile. No existing installation or owner profile is read/modified.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const executable = resolve(process.env.SAL_PORTABLE_EXECUTABLE ?? '');
if (!process.env.SAL_PORTABLE_EXECUTABLE || !executable.endsWith('-portable.exe')) throw new Error('Set SAL_PORTABLE_EXECUTABLE to the actual candidate wrapper');
const reportRoot = resolve(process.env.SAL_PORTABLE_REPORT_DIR ?? '.tmp/p12-portable'); mkdirSync(reportRoot, { recursive: true });
const output = mkdtempSync(join(reportRoot, 'run-'));
const profile = mkdtempSync(join(output, 'پروفایل-'));
const project = join(output, 'آزمایش فارسی.sal.json');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const server = createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}
async function waitJson(port) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try { const response = await fetch(`http://127.0.0.1:${port}/json/list`); if (response.ok) return await response.json(); } catch { /* extraction/startup */ }
    await pause(100);
  }
  throw new Error(`Portable child debug endpoint did not start on ${port}`);
}
async function launch() {
  const inspectorPort = await freePort(), browserPort = await freePort();
  const childEnv = { ...process.env, ELECTRON_RENDERER_URL: '' }; delete childEnv.ELECTRON_RUN_AS_NODE;
  const child = spawn(executable, [`--inspect=127.0.0.1:${inspectorPort}`, `--remote-debugging-port=${browserPort}`, `--user-data-dir=${profile}`],
    { cwd: resolve(executable, '..'), windowsHide: true, stdio: 'ignore', env: childEnv });
  child.on('error', error => console.error(error));
  let socket, browser;
  try {
    const targets = await waitJson(inspectorPort);
    socket = new WebSocket(targets[0].webSocketDebuggerUrl); await once(socket, 'open');
    let sequence = 0; const pending = new Map();
    socket.addEventListener('message', event => { const value = JSON.parse(event.data); if (value.id) { const done = pending.get(value.id); pending.delete(value.id); done?.(value); } });
    async function main(expression) {
      const id = ++sequence;
      const result = await new Promise(resolve => { pending.set(id, resolve); socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } })); });
      if (result.error || result.result.exceptionDetails) throw new Error(JSON.stringify(result));
      return result.result.result.value;
    }
    const identity = await main('({packaged:process.mainModule.require("electron").app.isPackaged,userData:process.mainModule.require("electron").app.getPath("userData"),version:process.mainModule.require("electron").app.getVersion()})');
    assert.equal(identity.packaged, true); assert.equal(resolve(identity.userData), profile);
    await waitJson(browserPort); browser = await chromium.connectOverCDP(`http://127.0.0.1:${browserPort}`);
    const context = browser.contexts()[0], page = context.pages()[0];
    await page.waitForLoadState('domcontentloaded'); assert.match(page.url(), /^file:.*app\.asar/);
    return { child, socket, browser, context, page, main, identity };
  } catch (error) { socket?.close(); await browser?.close(); child.kill(); throw error; }
}
async function close(run) {
  await run.main('process.mainModule.require("electron").BrowserWindow.getAllWindows().forEach(w=>w.destroy())');
  run.socket.close(); await run.browser.close();
  if (run.child.exitCode === null) await Promise.race([once(run.child, 'exit'), pause(10000)]);
  if (run.child.exitCode === null) { run.child.kill(); throw new Error('Portable wrapper did not exit after child close'); }
  assert.equal(run.child.exitCode, 0);
}
async function action(page, name) {
  await page.getByTestId('project-menu').click(); await page.getByTestId(`project-${name}`).click();
  await page.waitForFunction(() => !document.querySelector('.app').inert);
}
async function status(page, text) { await page.getByTestId('project-status').filter({ hasText: text }).waitFor(); }
async function openAnswer(run, path) { await run.main(`process.mainModule.require("electron").dialog.showOpenDialog=async()=>({canceled:false,filePaths:[${JSON.stringify(path)}]})`); }
let run;
const receipt = { executable, profile, checks: [], signed: false };
try {
  run = await launch(); receipt.identity = run.identity;
  const { page, context } = run;
  const network = [], errors = []; page.on('request', request => { if (/^https?:/.test(request.url())) network.push(request.url()); }); page.on('pageerror', error => errors.push(error.message));
  await context.setOffline(true); await page.reload();
  await page.getByRole('button', { name: 'English', exact: true }).click(); await page.locator('canvas.sphere-canvas').waitFor();
  await page.evaluate(() => document.fonts.ready); assert.ok(await page.evaluate(() => [...document.fonts].some(font => font.status === 'loaded')));
  await page.locator('[data-example="octant"]').click(); assert.match(await page.getByTestId('angle-sum').innerText(), /270/);
  await run.main(`process.mainModule.require("electron").dialog.showSaveDialog=async()=>({canceled:false,filePath:${JSON.stringify(project)}})`);
  await action(page, 'save'); await status(page, 'Saved'); assert.equal(JSON.parse(readFileSync(project, 'utf8')).softwareVersion, run.identity.version);
  await action(page, 'recovery-save'); await status(page, 'Saved');
  await run.main('process.mainModule.require("electron").dialog.showMessageBox=async()=>({response:1,checkboxChecked:false})');
  await action(page, 'new'); await action(page, 'recovery-open'); await status(page, 'Opened'); assert.match(await page.getByTestId('angle-sum').innerText(), /270/);
  await openAnswer(run, output); await action(page, 'export'); await status(page, 'Saved');
  const bundle = join(output, readdirSync(output).find(name => name.startsWith('SAL-'))); assert.deepEqual(readdirSync(bundle).sort(), ['experiment.sal.json', 'measurements.csv', 'report.md', 'view.png']);
  assert.match(readFileSync(join(bundle, 'report.md'), 'utf8'), /1.5707963267948966/);
  const broken = join(output, 'خراب.sal.json'); writeFileSync(broken, '{'); await openAnswer(run, broken); await action(page, 'open'); await status(page, /Malformed|Invalid/); assert.match(await page.getByTestId('angle-sum').innerText(), /270/);
  await page.getByTestId('view-map').click(); await page.getByTestId('earth-map-svg').waitFor();
  await page.getByTestId('view-gnomon').click(); await page.getByTestId('gnomon-date').fill('2026-03-20'); await page.getByTestId('gnomon-sample-count').waitFor();
  await page.getByTestId('view-experiments').click(); await page.getByTestId('event-start').fill('2026-03-19 00:00:00'); await page.getByTestId('event-end').fill('2026-03-22 00:00:00'); await page.getByTestId('event-search').click(); await page.getByTestId('event-result').filter({ hasText: '2026-03-20 14:' }).waitFor();
  await page.screenshot({ path: join(output, 'portable.png') }); assert.deepEqual(network, []); assert.deepEqual(errors, []);
  receipt.checks.push('actual portable bootstrap and child; isolated Unicode profile', 'offline bundled fonts/map/worker; no HTTP requests', 'octant; save; explicit recovery; report/CSV/PNG; malformed input retained scene');
  await close(run); run = undefined;
  run = await launch(); await run.context.setOffline(true); await run.page.getByRole('button', { name: 'English', exact: true }).click();
  await run.main('process.mainModule.require("electron").dialog.showMessageBox=async()=>({response:1,checkboxChecked:false})');
  await openAnswer(run, project); await action(run.page, 'open'); await status(run.page, 'Opened'); assert.match(await run.page.getByTestId('angle-sum').innerText(), /270/);
  receipt.checks.push('wrapper exited successfully; relaunched same profile; reopened saved Unicode project');
  await close(run); run = undefined;
  writeFileSync(join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n'); console.info(JSON.stringify(receipt, null, 2));
} finally { if (run) await close(run); }
