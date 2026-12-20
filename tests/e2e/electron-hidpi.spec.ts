import { expect, test } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, closeApp, probePng, stubSaveDialog } from './electronApp';

// Forces a device scale factor on Linux to exercise the same code path as 125/150/200 % display scaling on Windows.
// (It does not replace a check on a real Windows display.)
for (const scale of [1.5, 2]) {
  test(`saved image has device-pixel size at display scale ${scale} and stays white`, async () => {
    const { app, page } = await launchApp([`--force-device-scale-factor=${scale}`]);
    const dir = mkdtempSync(join(tmpdir(), 'sal-hidpi-'));
    try {
      const geometry = await app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0];
        if (!window) throw new Error('no window');
        const [width, height] = window.getContentSize();
        return { width: width ?? 0, height: height ?? 0 };
      });
      const viewport = await page.evaluate(() => {
        const rect = document.querySelector('.stage__viewport')?.getBoundingClientRect();
        if (!rect) throw new Error('no viewport');
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height, dpr: window.devicePixelRatio };
      });
      expect(viewport.dpr).toBeCloseTo(scale, 5);

      const target = join(dir, 'hidpi.png');
      await stubSaveDialog(app, { canceled: false, filePath: target });
      await page.getByTestId('save-image').click();
      await expect(page.getByTestId('save-status')).toContainText('hidpi.png');

      const probe = await probePng(
        page,
        readFileSync(target),
        [[Math.round((viewport.right - 8) * scale), Math.round((viewport.bottom - 8) * scale)]],
        { x: Math.round(viewport.left * scale), y: Math.round(viewport.top * scale), width: Math.round(viewport.width * scale), height: Math.round(viewport.height * scale) },
      );
      expect(Math.abs(probe.width - geometry.width * scale)).toBeLessThanOrEqual(2);
      expect(Math.abs(probe.height - geometry.height * scale)).toBeLessThanOrEqual(2);
      expect(probe.pixels[0]).toEqual([247, 247, 245, 255]);
      expect(probe.nonWhiteInRect).toBeGreaterThan(5000 * scale);
    } finally {
      await closeApp(app);
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
