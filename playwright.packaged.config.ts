import { defineConfig } from '@playwright/test';

// Deliberately no static server: actual packaged executable + file:// assets only.
if (!process.env['SAL_PACKAGED_EXECUTABLE']) throw new Error('Set SAL_PACKAGED_EXECUTABLE to the isolated packaged .exe');
export default defineConfig({
  testDir: 'tests/e2e', testMatch: /(packaged|electron-project|electron-acceptance|electron-stellarium)\.spec\.ts/,
  timeout: 90_000, expect: { timeout: 20_000 }, workers: 1, retries: 0,
  reporter: [['list']], outputDir: 'test-results/packaged',
});
