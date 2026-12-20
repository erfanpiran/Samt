// Pure helpers for scripts/setup-electron.mjs (no side effects at import time; unit-tested).
import { join } from 'node:path';

/** Mirrors `getPlatformPath()` of node_modules/electron/install.js (the official installer). */
export function electronPlatformPath(platform) {
  switch (platform) {
    case 'mas':
    case 'darwin':
      return 'Electron.app/Contents/MacOS/Electron';
    case 'freebsd':
    case 'openbsd':
    case 'linux':
      return 'electron';
    case 'win32':
      return 'electron.exe';
    default:
      throw new Error(`Electron builds are not available on platform: ${platform}`);
  }
}

/** Platform the official installer targets: same precedence as install.js. */
export function installPlatform(env, processPlatform) {
  return env.ELECTRON_INSTALL_PLATFORM || env.npm_config_platform || processPlatform;
}

/**
 * Inspects an Electron installation the same way the official installer decides "already installed"
 * (dist/version matches the package version, path.txt names the platform binary, the binary exists),
 * and additionally reports each problem so the user can see what is missing.
 *
 * @param {{ packageDir: string, version: string, platform: string, readText: (p: string) => string | null, exists: (p: string) => boolean }} options
 */
export function inspectInstall({ packageDir, version, platform, readText, exists }) {
  const expectedPathTxt = electronPlatformPath(platform);
  const distVersionRaw = readText(join(packageDir, 'dist', 'version'));
  const pathTxt = readText(join(packageDir, 'path.txt'));
  const binaryPath = join(packageDir, 'dist', pathTxt ?? expectedPathTxt);
  const problems = [];

  if (distVersionRaw === null) problems.push('dist/version is missing');
  else if (distVersionRaw.replace(/^v/, '').trim() !== version) {
    problems.push(`dist/version is ${distVersionRaw.trim()} but the installed package is ${version}`);
  }
  if (pathTxt === null) problems.push('path.txt is missing');
  else if (pathTxt !== expectedPathTxt) problems.push(`path.txt is "${pathTxt}" but this platform needs "${expectedPathTxt}"`);
  if (!exists(binaryPath)) problems.push(`the Electron executable is missing (${binaryPath})`);

  return { healthy: problems.length === 0, problems, binaryPath, expectedPathTxt };
}

/**
 * Turns the output of a failed official install into an actionable explanation.
 * Never suggests disabling checksum validation.
 *
 * @param {string} output combined stdout/stderr text of the installer
 * @param {{ cacheDir?: string, env?: Record<string, string | undefined> }} [context]
 * @returns {{ category: 'network' | 'proxy-or-tls' | 'not-found' | 'checksum' | 'permission' | 'unknown', message: string }}
 */
export function explainInstallFailure(output, context = {}) {
  const text = String(output);
  const cache = context.cacheDir ? ` (download cache: ${context.cacheDir})` : '';
  const mirror = context.env?.ELECTRON_MIRROR ? ` ELECTRON_MIRROR is set to ${context.env.ELECTRON_MIRROR}.` : '';

  if (/checksum|integrity|sha256|SHASUMS/i.test(text)) {
    return {
      category: 'checksum',
      message:
        `The downloaded Electron archive failed its integrity check${cache}. Validation was NOT disabled. ` +
        'Delete the cached file and run "npm.cmd run setup:electron -- --force" again; if it keeps failing, the network path (proxy, mirror, antivirus) is altering the download.',
    };
  }
  if (/self[- ]signed|certificate|CERT_|UNABLE_TO_VERIFY|SSL|TLS|proxy|407|ECONNREFUSED.*(127\.0\.0\.1|localhost)/i.test(text)) {
    return {
      category: 'proxy-or-tls',
      message:
        'The download was blocked by a proxy or a TLS/certificate problem. Check HTTPS_PROXY / HTTP_PROXY (and "npm config get proxy"), ' +
        'corporate certificate settings (NODE_EXTRA_CA_CERTS) and, if you use a mirror, ELECTRON_MIRROR.' +
        mirror +
        ' TLS verification was NOT disabled.',
    };
  }
  if (/fetch failed|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|socket hang up|network|getaddrinfo|timed out/i.test(text)) {
    return {
      category: 'network',
      message:
        'Electron could not be downloaded: the network is unreachable or timed out. Connect to the internet (github.com must be reachable, or set ELECTRON_MIRROR) ' +
        'and run "npm.cmd run setup:electron" again. A partially downloaded file is not kept as a valid installation.' +
        mirror +
        cache,
    };
  }
  if (/404|Not Found|not exist/i.test(text)) {
    return {
      category: 'not-found',
      message:
        'The Electron archive for this version/platform was not found on the download server (HTTP 404). ' +
        'Check that ELECTRON_MIRROR (if set) hosts this exact version.' +
        mirror,
    };
  }
  if (/EPERM|EACCES|EBUSY|EEXIST|ENOSPC|operation not permitted|permission denied|access is denied/i.test(text)) {
    return {
      category: 'permission',
      message:
        'The Electron archive was downloaded but could not be unpacked (permission, locked file or disk space). ' +
        'Close any running Electron/Spherical Astronomy Lab window, make sure antivirus is not quarantining electron.exe, ' +
        'check free disk space and that the project folder is writable, then run "npm.cmd run setup:electron -- --force".',
    };
  }
  return {
    category: 'unknown',
    message: 'The official Electron installer failed. See the output above; fix the reported problem and run "npm.cmd run setup:electron" again.',
  };
}
