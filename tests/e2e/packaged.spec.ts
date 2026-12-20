import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { closeApp, launchApp } from './electronApp';
import { pickOption } from './helpers';

test('actual packaged executable: offline assets, worker, interactions and measured Windows profile', async () => {
  const { app, page } = await launchApp();
  try {
    expect(await app.evaluate(({ app }) => app.isPackaged)).toBe(true);
    expect(page.url()).toMatch(/^file:.*app\.asar/);
    const externalRequests: string[] = [], errors: string[] = [];
    page.on('request', request => { if (/^https?:/.test(request.url())) externalRequests.push(request.url()); });
    page.on('pageerror', error => errors.push(error.message));
    await page.context().setOffline(true);
    await page.goto(page.url() + '?debug=1&skipLaunch=1');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.locator('canvas.sphere-canvas')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => [...document.fonts].filter(font => font.status === 'loaded').length)).toBeGreaterThan(0);
    await page.locator('[data-example="octant"]').click();
    await expect(page.getByTestId('angle-sum')).toContainText('270');
    const original = await page.evaluate(() => window.__SAL_DEBUG__!.point('p1')!.eqj);
    await pickOption(page, 'numeric-frame', 'galactic');
    expect(await page.evaluate(() => window.__SAL_DEBUG__!.point('p1')!.eqj)).toEqual(original);
    // UI-driven scene: seven octant definitions + 25 points. The hook only reads rendering diagnostics.
    await pickOption(page, 'numeric-frame', 'equatorial');
    for (let i = 0; i < 25; i++) {
      await page.getByTestId('numeric-lon').fill(String(i * 0.9));
      await page.getByTestId('numeric-lat').fill(String(-60 + i * 5));
      await page.getByTestId('numeric-add-point').click();
    }
    const metadata = await app.evaluate(async ({ app, screen }) => ({ version: app.getVersion(), gpu: await app.getGPUInfo('complete'), display: screen.getPrimaryDisplay() }));
    const measurements: Record<string, unknown> = { metadata, scene: await page.evaluate(() => ({ count: window.__SAL_DEBUG__!.construction().order.length, render: window.__SAL_DEBUG__!.getInfo(), viewport: { width: innerWidth, height: innerHeight } })) };
    async function frames(name: string, rotate = false) {
      measurements[name] = await page.evaluate(async rotate => {
        const start = performance.now(), initial = window.__SAL_DEBUG__!.getInfo()!.frames;
        const times: number[] = []; let last = start;
        await new Promise<void>(resolve => {
          function tick(now: number) {
            times.push(now - last); last = now;
            if (rotate) document.querySelector('canvas.sphere-canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
            if (now - start < 3000) requestAnimationFrame(tick); else resolve();
          }
          requestAnimationFrame(tick);
        });
        times.sort((a, b) => a - b);
        return { elapsedMs: last - start, renderedFrames: window.__SAL_DEBUG__!.getInfo()!.frames - initial, fps: (window.__SAL_DEBUG__!.getInfo()!.frames - initial) * 1000 / (last - start), p95RafMs: times[Math.floor(times.length * 0.95)] };
      }, rotate);
    }
    await frames('sphereIdle');
    await frames('cameraRotation', true);
    await page.getByTestId('playback-toggle').click(); await frames('playback'); await page.getByTestId('playback-toggle').click();
    const changeStart = Date.now();
    for (const value of ['horizontal', 'ecliptic', 'galactic', 'equatorial']) await pickOption(page, 'numeric-frame', value);
    await page.getByTestId('observer-lat').fill('-33.9249'); await page.getByTestId('observer-lon').fill('18.4241'); await page.getByTestId('observer-apply').click();
    measurements.frameAndSiteUiMs = Date.now() - changeStart;
    await page.getByTestId('view-map').click(); await expect(page.getByTestId('earth-map-svg')).toBeVisible();
    const traceStart = Date.now(); await page.getByTestId('view-gnomon').click(); await page.getByTestId('gnomon-date').fill('2026-03-20');
    await expect(page.getByTestId('gnomon-sample-count')).toBeVisible(); measurements.gnomonTraceUiMs = Date.now() - traceStart;
    await frames('gnomon');
    await page.getByTestId('playback-toggle').click(); await frames('gnomonPlayback'); await page.getByTestId('playback-toggle').click();
    await page.getByTestId('view-experiments').click();
    await page.getByTestId('event-start').fill('2026-03-19 00:00:00'); await page.getByTestId('event-end').fill('2026-03-22 00:00:00');
    const eventStart = Date.now(); await page.getByTestId('event-search').click(); await expect(page.getByTestId('event-result')).toContainText('2026-03-20 14:'); measurements.eventSearchUiMs = Date.now() - eventStart;
    await page.getByTestId('view-eclipses').click(); await page.getByTestId('eclipse-start').fill('2024-01-01 00:00:00'); await page.getByTestId('eclipse-end').fill('2025-01-01 00:00:00');
    const eclipseStart = Date.now(); await page.getByTestId('eclipse-search').click(); await expect(page.getByTestId('eclipse-select')).toHaveCount(2); measurements.eclipseSearchUiMs = Date.now() - eclipseStart;
    await page.getByTestId('eclipse-select').first().click(); await expect(page.getByTestId('eclipse-local-classification')).toBeVisible();
    await frames('eclipses');
    await page.getByTestId('playback-toggle').click(); await frames('eclipsePlayback'); await page.getByTestId('playback-toggle').click();
    await page.getByTestId('view-sphere').click();
    const before = await page.evaluate(() => window.__SAL_DEBUG__!.getInfo());
    for (let i = 0; i < 8; i++) { await page.getByTestId('view-map').click(); await page.getByTestId('view-sphere').click(); }
    await frames('afterViewCycles');
    const after = await page.evaluate(() => window.__SAL_DEBUG__!.getInfo());
    expect(after!.activeScenes).toBe(1); expect(after!.geometries).toBe(before!.geometries);
    measurements.viewCycles = { before, after };
    expect(externalRequests).toEqual([]); expect(errors).toEqual([]);
    const dir = process.env['SAL_PACKAGED_REPORT_DIR'] ?? '.tmp/p12-packaged'; mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'performance.json'), JSON.stringify(measurements, null, 2) + '\n');
    await page.screenshot({ path: join(dir, 'packaged.png') });
  } finally { await closeApp(app); }
});
