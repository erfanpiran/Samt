import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchApp, closeApp, stubSaveDialog } from './electronApp';
import { pickOption } from './helpers';

test('optional companion: real main HTTP against labelled mock, explicit sync, secrets, disconnect and failures', async () => {
  const writes: { path: string; body: string }[] = [];
  let slow = false;
  const server = createServer((req, res) => {
    let body = ''; req.on('data', data => { body += String(data); });
    req.on('end', () => {
      if (req.method === 'POST') writes.push({ path: req.url ?? '', body });
      const answer = () => {
        res.setHeader('Server', 'Stellarium RemoteControl 23.4.0');
        if (req.headers.authorization !== `Basic ${Buffer.from(':test-secret').toString('base64')}`) { res.statusCode = 401; res.end('unauthorized'); return; }
        res.end(req.url === '/api/main/plugins' ? JSON.stringify({ RemoteControl: { loaded: true, info: { version: '23.4.0' } } }) : req.url === '/api/main/status' ? JSON.stringify({ time: { jday: 2451545 }, location: { planet: 'Earth' }, view: { fov: 60 } }) : req.url === '/api/main/focus' ? 'true' : 'ok');
      };
      if (slow) setTimeout(answer, 2500); else answer();
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('mock unavailable');
  const { app, page } = await launchApp();
  try {
    await page.getByRole('button', { name: 'English', exact: true }).click();
    const panel = page.getByTestId('stellarium-panel'); await panel.locator(':scope > summary').click();
    await panel.getByLabel('Stellarium port', { exact: true }).fill('0');
    await expect(panel.getByLabel('Stellarium port', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(panel.getByRole('alert')).toContainText('1 to 65535');
    await expect(panel.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
    await panel.getByLabel('Stellarium port', { exact: true }).fill(String(address.port));
    await panel.getByText('I checked Help → About: Stellarium 23.4. Other versions are unverified.').click();
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Password rejected.');
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    await panel.getByLabel('Stellarium password', { exact: true }).fill('test-secret');
    await panel.getByRole('button', { name: 'Test connection', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Test passed (not connected)');
    await expect(panel.getByRole('button', { name: 'Send selected state now', exact: true })).toBeDisabled();
    expect(writes).toHaveLength(0);
    await panel.getByLabel('Stellarium password', { exact: true }).fill('test-secret');
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Connected');
    await expect(panel.getByLabel('Stellarium password', { exact: true })).toHaveValue('');
    await page.getByTestId('workspace-open').click();
    await page.getByRole('dialog').getByRole('button',{name:'Inspector',exact:true}).click();
    await page.getByTestId('workspace-close').click();await expect(panel).toBeHidden();
    await page.getByTestId('workspace-open').click();
    await page.getByRole('dialog').getByRole('button',{name:'Inspector',exact:true}).click();
    await page.getByTestId('workspace-close').click();
    await expect(panel.getByRole('status')).toContainText('Connected');
    expect(writes).toHaveLength(0);
    mkdirSync('.tmp/p13-project', { recursive: true });
    const projectPath = join(resolve(mkdtempSync('.tmp/p13-project/run-')), 'companion-excluded.sal.json');
    await stubSaveDialog(app, { canceled: false, filePath: projectPath });
    await page.getByTestId('project-menu').click(); await page.getByTestId('project-save').click();
    await expect(page.getByTestId('project-status')).toContainText('Saved');
    const projectJson = readFileSync(projectPath, 'utf8');
    expect(projectJson).not.toContain('test-secret'); expect(projectJson).not.toContain('stellarium'); expect(projectJson).not.toContain(String(address.port));
    await panel.getByRole('button', { name: 'Send selected state now', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Acknowledged: location, time');
    expect(writes.map(w => w.path)).toEqual(['/api/location/setlocationfields', '/api/main/time']);
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-secret');
    const count = writes.length;
    await panel.getByLabel('Follow selected Lab changes (overwrites companion state)', { exact: true }).check();
    await expect.poll(() => writes.length).toBeGreaterThan(count);
    // Rapid edits coalesce; the final instant, not a stale earlier snapshot, must arrive.
    for (const day of ['21', '22', '23']) {
      await page.getByTestId('time-utc').fill(`2025-03-${day} 09:00:00`); await page.getByTestId('time-utc-apply').click();
    }
    await expect.poll(() => new URLSearchParams(writes.filter(w => w.path === '/api/main/time').at(-1)?.body).get('time')).toBe(String(Date.UTC(2025, 2, 23, 9) / 86400000 + 2440587.5));
    await panel.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(panel.getByRole('status')).toHaveText('Disconnected');
    const afterDisconnect = writes.length; await page.waitForTimeout(700); expect(writes).toHaveLength(afterDisconnect);
    slow = true;
    await panel.getByLabel('Stellarium password', { exact: true }).fill('test-secret');
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Stellarium did not complete the request in time.', { timeout: 6000 });
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    expect(await page.evaluate(() => document.querySelector('.app')?.hasAttribute('inert'))).toBe(false);
    const screenshots = process.env['SAL_SCREENSHOT_DIR'];
    if (screenshots) { mkdirSync(screenshots, { recursive: true }); await page.screenshot({ path: join(screenshots, 'p13-companion-mock-en.png') }); }
    await page.getByRole('button', { name: 'فارسی', exact: true }).click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1000, 640));
    await expect(panel.getByRole('status')).toContainText('مهلت پاسخ Stellarium تمام شد.');
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    if (screenshots) await page.screenshot({ path: join(screenshots, 'p13-companion-mock-fa-min.png') });
  } finally { await closeApp(app); server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); }
});

test('companion UI sends Observer pointing/FOV or a selected body only, and explains version/closed-server failures (mock)', async () => {
  const writes: { path: string; fields: URLSearchParams }[] = [];
  let version = '23.4.0';
  const server = createServer((req, res) => {
    let body = ''; req.on('data', data => { body += String(data); });
    req.on('end', () => {
      if (req.method === 'POST') writes.push({ path: req.url ?? '', fields: new URLSearchParams(body) });
      res.setHeader('Server', `Stellarium RemoteControl ${version}`);
      res.end(req.url === '/api/main/plugins' ? JSON.stringify({ RemoteControl: { loaded: true, info: { version } } })
        : req.url === '/api/main/status' ? JSON.stringify({ time: { jday: 2451545 }, location: { planet: 'Earth' }, view: { fov: 90 } })
          : req.url === '/api/main/focus' ? 'true' : 'ok');
    });
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const address = server.address(); if (!address || typeof address === 'string') throw new Error('mock unavailable');
  const { app, page } = await launchApp();
  try {
    await page.getByRole('button', { name: 'English', exact: true }).click();
    const panel = page.getByTestId('stellarium-panel'); await panel.locator(':scope > summary').click();
    await panel.getByLabel('Stellarium port', { exact: true }).fill(String(address.port));
    await panel.getByText('I checked Help → About: Stellarium 23.4. Other versions are unverified.').click();
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Connected');
    expect(writes).toHaveLength(0);
    await panel.getByLabel('UTC time (pauses Stellarium)', { exact: true }).uncheck();
    await panel.getByLabel('Earth observer (rounded MSL metres)', { exact: true }).uncheck();
    await expect(panel.getByRole('button', { name: 'Send selected state now', exact: true })).toBeDisabled();
    await expect(panel.getByLabel('Follow selected Lab changes (overwrites companion state)', { exact: true })).toBeDisabled();
    expect(writes).toHaveLength(0);
    await page.getByTestId('view-observer').click();
    await page.getByTestId('sky-az').fill('90'); await page.getByTestId('sky-alt').fill('0'); await page.getByTestId('sky-apply').click();
    await page.getByTestId('sky-fov').fill('60');
    await pickOption(page, panel.getByLabel('Stellarium direction', { exact: true }), 'pointing');
    await panel.getByLabel('Send Lab FOV number as Stellarium aperture', { exact: true }).check();
    await panel.getByRole('button', { name: 'Send selected state now', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Acknowledged: unselect, pointing, fov');
    expect(writes.map(w => w.path)).toEqual(['/api/main/focus', '/api/main/view', '/api/main/fov']);
    expect(writes[0]!.fields.get('target')).toBe('');
    const east = JSON.parse(writes[1]!.fields.get('altAz')!) as number[];
    expect(east[0]).toBeCloseTo(0, 12); expect(east[1]).toBe(1); expect(east[2]).toBe(0);
    expect(writes[2]!.fields.get('fov')).toBe('60');
    await panel.getByLabel('Send Lab FOV number as Stellarium aperture', { exact: true }).uncheck();
    for (const target of ['Moon', 'Sun']) {
      const count = writes.length;
      await pickOption(page, panel.getByLabel('Stellarium direction', { exact: true }), target);
      await panel.getByRole('button', { name: 'Send selected state now', exact: true }).click();
      await expect.poll(() => writes.length).toBe(count + 1);
      await expect(panel.getByRole('status')).toHaveText('Acknowledged: target');
      expect(writes.at(-1)!.path).toBe('/api/main/focus');
      expect([...writes.at(-1)!.fields]).toEqual([['target', target], ['mode', 'center']]);
    }
    await panel.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(panel.getByRole('status')).toHaveText('Disconnected');
    version = '99.0';
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('Requires Stellarium 23.4 with RemoteControl 23.4.0');
    await expect(panel.getByRole('button', { name: 'Send selected state now', exact: true })).toBeDisabled();
    server.closeAllConnections(); await new Promise<void>(r => server.close(() => r()));
    await panel.getByRole('button', { name: 'Connect', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText(`Cannot reach Stellarium at 127.0.0.1:${address.port}`);
    // An edited but untested destination must not rewrite the previous failure's endpoint.
    await panel.getByLabel('Stellarium port', { exact: true }).fill(address.port === 8090 ? '8091' : '8090');
    await expect(panel.getByRole('status')).toContainText(`Cannot reach Stellarium at 127.0.0.1:${address.port}`);
    await page.getByRole('button', { name: 'فارسی', exact: true }).click();
    await expect(panel.getByRole('status')).toContainText('سرور Remote Control را اجرا و درگاه را بررسی کنید');
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
  } finally {
    await closeApp(app);
    if (server.listening) { server.closeAllConnections(); await new Promise<void>(r => server.close(() => r())); }
  }
});
