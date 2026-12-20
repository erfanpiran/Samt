// Prepares the Electron binary for `npm run dev`, `npm run start` and the Electron e2e tests.
//
// Why this exists: Electron 44 has no postinstall step. Its binary is fetched lazily by the package's own
// `require('electron')` path, but electron-vite reads node_modules/electron/path.txt itself and stops with
// "Electron uninstall" when it is missing. This script runs the package's OFFICIAL installer
// (node_modules/electron/install.js, which uses @electron/get with checksum validation) and then verifies the result.
//
// Usage: node scripts/setup-electron.mjs [--check] [--force]
//   (no flag)  install if missing or unhealthy; a healthy installation is left alone (no download)
//   --check    only verify; exit code 2 when Electron is not ready
//   --force    remove dist/ and path.txt first, then reinstall (cached archive is reused, checksum still validated)
// Exit codes: 0 ready, 1 install failed, 2 --check found a problem.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { explainInstallFailure, inspectInstall, installPlatform } from './electron-setup-lib.mjs';

const args = new Set(process.argv.slice(2));
const checkOnly = args.has('--check');
const force = args.has('--force');

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(projectRoot, 'package.json'));

const log = (message) => console.info(`[setup:electron] ${message}`);
const fail = (code, message) => {
  console.error(`[setup:electron] ERROR: ${message}`);
  process.exit(code);
};

let packageJsonPath;
try {
  packageJsonPath = require.resolve('electron/package.json');
} catch {
  fail(1, 'The "electron" package is not installed. Run "npm.cmd ci" first.');
}
const packageDir = dirname(packageJsonPath);
const { version } = JSON.parse(readFileSync(packageJsonPath, 'utf8'));

const readText = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};
const inspect = () =>
  inspectInstall({ packageDir, version, platform: installPlatform(process.env, process.platform), readText, exists: existsSync });

function cacheDirectory() {
  if (process.env.electron_config_cache) return process.env.electron_config_cache;
  if (process.platform === 'win32') return join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData', 'Local'), 'electron', 'Cache');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Caches', 'electron');
  return join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'electron');
}

/** Runs the downloaded binary as plain Node (no window, no display needed) to prove that it really executes. */
function verifyExecutable(binaryPath) {
  const result = spawnSync(binaryPath, ['-p', 'process.versions.electron'], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8',
    timeout: 30_000,
  });
  if (result.error) return { ok: false, detail: result.error.message };
  const reported = (result.stdout ?? '').trim();
  if (result.status !== 0 || reported !== version) {
    return { ok: false, detail: `exit ${result.status}, reported version "${reported}" (expected ${version}) ${(result.stderr ?? '').trim()}` };
  }
  return { ok: true, detail: reported };
}

function reportReady(state) {
  const run = verifyExecutable(state.binaryPath);
  if (!run.ok) {
    fail(
      checkOnly ? 2 : 1,
      `Electron ${version} is unpacked at ${state.binaryPath} but could not be executed (${run.detail}). ` +
        'Antivirus or an OS policy may be blocking it. Run "npm.cmd run setup:electron -- --force" after allowing the file.',
    );
  }
  log(`Electron ${version} is ready: ${state.binaryPath} (executable check passed)`);
}

function runOfficialInstaller() {
  const installer = join(packageDir, 'install.js');
  return new Promise((resolve) => {
    let captured = '';
    const child = spawn(process.execPath, [installer], { stdio: ['inherit', 'pipe', 'pipe'], env: process.env });
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      captured += chunk;
    });
    child.stderr.on('data', (chunk) => {
      process.stderr.write(chunk);
      captured += chunk;
    });
    child.on('error', (error) => resolve({ status: 1, output: `${captured}\n${error.message}` }));
    child.on('close', (status) => resolve({ status: status ?? 1, output: captured }));
  });
}

async function main() {
  if (process.env.ELECTRON_EXEC_PATH) {
    // electron-vite honours this variable; we do not manage a user-provided executable.
    if (!existsSync(process.env.ELECTRON_EXEC_PATH)) fail(checkOnly ? 2 : 1, `ELECTRON_EXEC_PATH points to a missing file: ${process.env.ELECTRON_EXEC_PATH}`);
    log(`ELECTRON_EXEC_PATH is set; using ${process.env.ELECTRON_EXEC_PATH} (not managed by this script).`);
    return;
  }

  let state = inspect();
  if (state.healthy && !force) {
    reportReady(state);
    return;
  }
  if (checkOnly) {
    fail(2, `Electron ${version} is not ready: ${state.problems.join('; ')}. Run "npm.cmd run setup:electron".`);
  }
  if (!state.healthy) log(`Electron ${version} needs installation: ${state.problems.join('; ')}`);

  if (process.env.ELECTRON_SKIP_BINARY_DOWNLOAD) {
    fail(1, 'ELECTRON_SKIP_BINARY_DOWNLOAD is set, so the official installer would download nothing. Unset it (PowerShell: Remove-Item Env:ELECTRON_SKIP_BINARY_DOWNLOAD) and run again.');
  }

  if (force) {
    log('--force: removing dist/ and path.txt before reinstalling');
    rmSync(join(packageDir, 'dist'), { recursive: true, force: true });
    rmSync(join(packageDir, 'path.txt'), { force: true });
  }

  log(`Running the official Electron installer for ${version} (download is checksum-validated; cache: ${cacheDirectory()})...`);
  const result = await runOfficialInstaller();
  if (result.status !== 0) {
    const { message } = explainInstallFailure(result.output, { cacheDir: cacheDirectory(), env: process.env });
    fail(1, message);
  }

  state = inspect();
  if (!state.healthy) {
    fail(1, `The installer finished but the installation is still incomplete: ${state.problems.join('; ')}.`);
  }
  reportReady(state);
}

main().catch((error) => fail(1, error instanceof Error ? error.message : String(error)));
