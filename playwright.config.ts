import { defineConfig } from '@playwright/test';

/**
 * Two projects:
 *  - renderer: the built renderer (out/renderer) in Chromium via a tiny static server. Verifies UI, WebGL scene,
 *    interaction, i18n and resource handling. It is NOT an Electron/Windows run.
 *  - electron: launches the built Electron app (out/main) for real (shell security, IPC bridge, always-on-top, logs).
 * Run `npm run build` first. On Linux CI/containers set SAL_E2E_SOFTWARE_GL=1 (software WebGL) and SAL_E2E_NO_SANDBOX=1.
 */
const chromiumPath = process.env['SAL_CHROMIUM_PATH'];
const softwareGl = process.env['SAL_E2E_SOFTWARE_GL'] === '1';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: 'test-results',
  webServer: {
    command: 'node tests/e2e/static-server.mjs',
    url: 'http://127.0.0.1:4173/index.html',
    reuseExistingServer: true,
    timeout: 20_000,
  },
  projects: [
    {
      name: 'renderer',
      testMatch: /(?:^|[\\/])(renderer|construction|coordinates|ephemeris|earthmap|observer|gnomon|experiments|eclipses|input-layout|scene-export|satellites|product-workspace|hardening|qol|qol-perf|olympiad-overlays|learning|p22-qol|p23-animations|p24-retouch|p25-rework|p26-release|p27-polish|p28-final|v11-stage1|v11-stage5a|v11-stage5b|v11-stage6a|v11-stage6b|v11-stage7a|v11-stage7b|v11-stage7c|projections|kepler-satellites|gnomon-3d|experiments-lab)\.spec\.ts$/,
      use: {
        baseURL: 'http://127.0.0.1:4173',
        viewport: { width: 1360, height: 860 },
        launchOptions: {
          ...(chromiumPath ? { executablePath: chromiumPath } : {}),
          args: softwareGl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [],
        },
      },
    },
    { name: 'electron', testMatch: /electron.*\.spec\.ts/ },
  ],
});
