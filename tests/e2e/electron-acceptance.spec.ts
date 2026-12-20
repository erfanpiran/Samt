import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launchApp, closeApp, stubSaveDialog, probePng } from './electronApp';
import { parseProject } from '../../src/core/projects/schema';
import { pickOption } from './helpers';

// One continuous UI experiment, also run against the actual packaged executable.
// The debug hook only observes state/projections; all scientific changes use controls.
test('P15 integrated experiment: bindings, views, recoverable eclipse, reopen and coherent offline export', async () => {
  test.setTimeout(120_000);
  const { app, page } = await launchApp();
  const root = resolve(process.env['SAL_ACCEPTANCE_REPORT_DIR'] ?? '.tmp/p15-flow'); mkdirSync(root, { recursive: true });
  const output = mkdtempSync(join(root, 'experiment-'));
  const errors: string[] = [], requests: string[] = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('request', r => { if (/^https?:/.test(r.url())) requests.push(r.url()); });
  const evidence: Record<string, unknown> = { packaged: await app.evaluate(({ app }) => app.isPackaged), output };
  async function action(name: string) { await page.getByTestId('project-menu').click(); await page.getByTestId(`project-${name}`).click(); await expect(page.getByTestId('project-menu')).toBeEnabled(); }
  async function answer(path: string) { await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog; }, path); }
  async function confirm(response: number) { await app.evaluate(({ dialog }, response) => { dialog.showMessageBox = (async () => ({ response, checkboxChecked: false })) as typeof dialog.showMessageBox; }, response); }
  async function utc(value: string) { await page.getByTestId('time-utc').fill(value); await page.getByTestId('time-utc-apply').click(); await expect.poll(() => page.evaluate(() => window.__SAL_DEBUG__!.observer().utcMs)).toBe(Date.parse(value.replace(' ', 'T') + 'Z')); await expect(page.getByTestId('time-utc')).toHaveValue(value); }
  async function point(frame: string, lon: string, lat: string) { await pickOption(page, 'numeric-frame', frame); if (frame === 'equatorial') await pickOption(page, 'numeric-lon-unit', 'hours'); await page.getByTestId('numeric-lon').fill(lon); await page.getByTestId('numeric-lat').fill(lat); await page.getByTestId('numeric-add-point').click(); }
  const observed = (p: Page) => p.evaluate(() => ({ observer: window.__SAL_DEBUG__!.observer(), points: ['p1', 'p4', 'p5'].map(id => window.__SAL_DEBUG__!.point(id)), construction: window.__SAL_DEBUG__!.construction() }));
  try {
    await page.context().setOffline(true); await page.goto(page.url() + '?debug=1&skipLaunch=1');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.getByRole('button', { name: 'English', exact: true }).click(); await confirm(1); await action('new');
    await pickOption(page, 'observer-preset', 'tehran'); await utc('2026-03-20 09:00:00');
    for (const [lon, lat] of [['19', '0'], ['21', '0'], ['20', '40']]) await point('equatorial', lon!, lat!);
    await page.locator('[data-tool="triangle"]').click();
    for (const id of ['p1', 'p2', 'p3']) {
      // Coordinate clicks have no Playwright actionability check. Let layout/ResizeObserver
      // settle before taking a screen projection, as a user would see the rendered marker.
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const projection = await page.evaluate(id => window.__SAL_DEBUG__!.projectEqj(window.__SAL_DEBUG__!.point(id)!.eqj), id);
      expect(projection?.front).toBe(true); await page.mouse.click(projection!.x, projection!.y);
      expect((await observed(page)).construction.order.filter(key=>key.startsWith('p'))).toEqual(['p1','p2','p3']);
    }
    await expect(page.getByTestId('selection')).toHaveAttribute('data-kind', 'triangle');
    const originalArea = await page.getByTestId('area').innerText(); evidence.triangle = { area: originalArea, angleSum: await page.getByTestId('angle-sum').innerText() };
    expect(Number.parseFloat(originalArea)).toBeGreaterThan(0);
    await page.locator('[data-object="p1"]').click(); const inertial = await page.evaluate(() => window.__SAL_DEBUG__!.point('p1')!.eqj);
    for (const frame of ['horizontal', 'galactic', 'ecliptic', 'equatorial']) { await pickOption(page, 'edit-frame', frame); expect(await page.evaluate(() => window.__SAL_DEBUG__!.point('p1')!.eqj)).toEqual(inertial); }
    expect((await observed(page)).construction.order).toEqual(['p1','p2','p3','t1']);
    const horizonBinding=page.getByTestId('new-binding').locator('input[value="horizon"]');
    await horizonBinding.check();await expect(horizonBinding).toBeChecked();
    await point('horizontal', '180', '30');
    await expect(horizonBinding).toBeChecked();
    expect((await observed(page)).points[1]!.binding).toBe('horizon');
    await page.getByTestId('body-moon').locator('summary').click();
    await page.getByTestId('linked-moon').click(); const before = await observed(page); await utc('2026-03-20 12:00:00');
    const afterTime = await observed(page); await pickOption(page, 'observer-preset', 'cape-town'); const afterSite = await observed(page);
    for (const changed of [afterTime, afterSite]) {
      expect(changed.points[0]!.eqj).toEqual(before.points[0]!.eqj);
      expect(changed.points[1]!.eqj).not.toEqual(before.points[1]!.eqj);
      expect(changed.points[1]!.angles.horizontal.lonDeg).toBeCloseTo(180, 9); expect(changed.points[1]!.angles.horizontal.latDeg).toBeCloseTo(30, 9);
      expect(changed.points[2]!.eqj).not.toEqual(before.points[2]!.eqj);
    }
    expect(afterSite.points[2]!.eqj).not.toEqual(afterTime.points[2]!.eqj); evidence.bindings = { before, afterTime, afterSite };
    await page.getByTestId('view-map').click(); await expect(page.getByTestId('earth-map-svg')).toBeVisible();
    await page.getByTestId('view-observer').click(); await page.getByTestId('sky-look-sun').click(); await page.getByTestId('sky-fov').fill('60');
    await expect(page.locator('canvas.observer-canvas')).toBeVisible(); await expect(page.getByTestId('sphere-viewport')).toBeVisible();
    expect((await observed(page)).observer).toEqual(afterSite.observer);
    evidence.fov = await page.evaluate(() => window.__SAL_DEBUG__!.skyCamera());
    await page.getByTestId('view-gnomon').click(); await page.getByTestId('gnomon-date').fill('2026-03-20');
    await expect(page.getByTestId('gnomon-sample-count')).toContainText('289'); await expect(page.getByTestId('gnomon-tip')).toBeVisible();
    const shadow = await page.getByTestId('gnomon-tip').evaluate(el => ({ east: Number(el.getAttribute('data-east-m')), north: Number(el.getAttribute('data-north-m')) }));
    const altitude = Number.parseFloat(await page.getByTestId('gnomon-alt').innerText()); expect(Math.hypot(shadow.east, shadow.north)).toBeCloseTo(1 / Math.tan(altitude * Math.PI / 180), 6);
    expect((await observed(page)).observer).toEqual(afterSite.observer); evidence.gnomon = { shadow, altitude, utc: afterSite.observer.utcMs };
    const file = join(output, 'آزمایش-نهایی.sal.json'); await stubSaveDialog(app, { canceled: false, filePath: file }); await action('save');
    const savedText = readFileSync(file, 'utf8'), saved = parseProject(savedText); expect(saved.ok).toBe(true);
    await pickOption(page, 'preset-select', 'solar-2024-nasa-peak'); await page.getByTestId('preset-load').click();
    await expect(page.getByTestId('eclipse-local-classification')).toContainText('Total'); await expect(page.getByTestId('eclipse-disks')).toBeVisible();
    await expect(page.getByTestId('preset-restore')).toBeEnabled(); evidence.eclipse = await page.getByTestId('eclipse-snapshot').innerText();
    await page.screenshot({ path: join(output, 'eclipse-en.png') });
    await page.getByTestId('preset-restore').click(); expect(await observed(page)).toEqual(afterSite);
    await page.locator('[data-object="t1"]').click(); await expect(page.getByTestId('area')).toHaveText(originalArea);
    // Reopen the saved experiment through real main/preload validation and recomputation.
    await answer(file); await confirm(2); await action('open'); await expect(page.getByTestId('project-status')).toContainText('Canceled');
    await expect(page.getByTestId('area')).toHaveText(originalArea);
    await confirm(1); await action('open'); await expect(page.getByTestId('project-status')).toContainText('Opened');
    expect((await observed(page)).points).toEqual(afterSite.points); expect((await observed(page)).observer).toEqual(afterSite.observer);
    await page.locator('[data-object="t1"]').click(); await expect(page.getByTestId('area')).toHaveText(originalArea);
    // Optional investigation only: do not add debugger pauses/delay to normal acceptance.
    const diagnostic = process.env['SAL_DIAGNOSE_EXPORT'] === '1' ? await page.context().newCDPSession(page) : null;
    const exportExceptions: string[] = [];
    await diagnostic?.send('Debugger.enable');
    diagnostic?.on('Debugger.paused', event => {
      exportExceptions.push(String(event.data?.description ?? event.reason));
      void diagnostic.send('Debugger.resume');
    });
    await diagnostic?.send('Debugger.setPauseOnExceptions', { state: 'all' });
    await answer(output); await action('export');
    await diagnostic?.detach();
    expect(await page.getByTestId('project-status').innerText(), exportExceptions.join('\n')).toContain('Saved');
    const group = readdirSync(output).find(n => n.startsWith('SAL-')); expect(group).toBeTruthy(); const folder = join(output, group!);
    expect(readdirSync(folder).sort()).toEqual(['experiment.sal.json', 'measurements.csv', 'report.md', 'view.png']);
    const exported = parseProject(readFileSync(join(folder, 'experiment.sal.json'), 'utf8')); expect(exported.ok).toBe(true);
    if (!saved.ok || !exported.ok) throw new Error('invalid saved/exported project');
    expect(exported.value.experimentId).toBe(saved.value.experimentId); expect(exported.value.scene.observer).toEqual(saved.value.scene.observer);
    const report = readFileSync(join(folder, 'report.md'), 'utf8'), csv = readFileSync(join(folder, 'measurements.csv'), 'utf8');
    expect(report).toContain(new Date(afterSite.observer.utcMs).toISOString()); expect(csv).toContain(String(afterSite.observer.utcMs));
    const probe = await probePng(page, readFileSync(join(folder, 'view.png')), [[5, 5]], { x: 0, y: 0, width: 300, height: 300 });
    expect(probe.pixels[0]).toEqual([247, 247, 245, 255]); expect(probe.nonWhiteInRect).toBeGreaterThan(50); evidence.export = { folder, experimentId: exported.value.experimentId, probe };
    // Invalid drafts and a canceled image save leave science unchanged; their feedback
    // follows the current language together with the successful project export.
    await page.getByTestId('view-map').click();
    await pickOption(page, 'location-datum', 'msl');
    await page.getByTestId('location-undulation').fill('999');
    await page.getByTestId('location-datum-apply').click();
    await expect(page.getByTestId('location-card').getByRole('alert')).toContainText('geoid undulation');
    await page.getByTestId('numeric-lat').fill('91'); await page.getByTestId('numeric-add-point').click();
    await expect(page.locator('.numeric').getByRole('alert')).toContainText('valid');
    await stubSaveDialog(app, { canceled: true }); await page.getByTestId('save-image').click();
    await expect(page.getByTestId('save-status')).toHaveText('Saving was canceled.');
    expect((await observed(page)).observer).toEqual(afterSite.observer);
    expect((await observed(page)).points).toEqual(afterSite.points);
    await page.getByRole('button', { name: 'فارسی', exact: true }).click();
    await expect(page.getByTestId('project-status')).toContainText('ذخیره شد');
    await expect(page.locator('.numeric').getByRole('alert')).toContainText('عددهای معتبر');
    await expect(page.getByTestId('location-card').getByRole('alert')).toContainText('ارتفاع ژئوئید');
    await expect(page.getByTestId('save-status')).toHaveText('ذخیره لغو شد.');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(page.getByTestId('project-status')).toContainText('Saved');
    await expect(page.locator('.numeric').getByRole('alert')).toContainText('valid');
    await expect(page.getByTestId('location-card').getByRole('alert')).toContainText('geoid undulation');
    await expect(page.getByTestId('save-status')).toHaveText('Saving was canceled.');
    await page.getByRole('button', { name: 'فارسی', exact: true }).click();
    await page.getByTestId('view-gnomon').click();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 640));
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl'); await expect(page.getByTestId('sphere-viewport')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: join(output, 'gnomon-fa-min.png') });
    expect(errors).toEqual([]); expect(requests).toEqual([]); evidence.networkRequests = requests; evidence.pageErrors = errors;
    evidence.appVersion = await app.evaluate(({ app }) => app.getVersion()); evidence.result = 'passed';
    writeFileSync(join(output, 'acceptance.json'), JSON.stringify(evidence, null, 2));
  } finally { await closeApp(app); }
});
