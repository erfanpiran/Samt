import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { electronPlatformPath, explainInstallFailure, inspectInstall, installPlatform } from '../../scripts/electron-setup-lib.mjs';

const packageDir = join('/p', 'node_modules', 'electron');

function fakeFs(files: Record<string, string>) {
  return {
    readText: (path: string) => files[path] ?? null,
    exists: (path: string) => path in files,
  };
}

describe('electron setup: platform mapping (mirrors the official installer)', () => {
  it('maps platforms to their executable', () => {
    expect(electronPlatformPath('win32')).toBe('electron.exe');
    expect(electronPlatformPath('linux')).toBe('electron');
    expect(electronPlatformPath('darwin')).toBe('Electron.app/Contents/MacOS/Electron');
    expect(() => electronPlatformPath('plan9')).toThrow();
  });

  it('honours the same environment overrides as install.js', () => {
    expect(installPlatform({}, 'win32')).toBe('win32');
    expect(installPlatform({ npm_config_platform: 'linux' }, 'win32')).toBe('linux');
    expect(installPlatform({ ELECTRON_INSTALL_PLATFORM: 'darwin', npm_config_platform: 'linux' }, 'win32')).toBe('darwin');
  });
});

describe('electron setup: installation health', () => {
  const healthy = {
    [join(packageDir, 'dist', 'version')]: '44.5.1',
    [join(packageDir, 'path.txt')]: 'electron.exe',
    [join(packageDir, 'dist', 'electron.exe')]: 'binary',
  };

  it('accepts a complete installation (and a leading "v" in dist/version)', () => {
    expect(inspectInstall({ packageDir, version: '44.5.1', platform: 'win32', ...fakeFs(healthy) }).healthy).toBe(true);
    const withV = { ...healthy, [join(packageDir, 'dist', 'version')]: 'v44.5.1\n' };
    expect(inspectInstall({ packageDir, version: '44.5.1', platform: 'win32', ...fakeFs(withV) }).healthy).toBe(true);
  });

  it('reports the exact reason for the failure the user saw (no path.txt, no dist)', () => {
    const result = inspectInstall({ packageDir, version: '44.5.1', platform: 'win32', ...fakeFs({}) });
    expect(result.healthy).toBe(false);
    expect(result.problems.join(' ')).toContain('path.txt is missing');
    expect(result.problems.join(' ')).toContain('dist/version is missing');
    expect(result.problems.join(' ')).toContain('executable is missing');
  });

  it('detects a wrong version, a wrong platform file and a missing binary', () => {
    const wrongVersion = { ...healthy, [join(packageDir, 'dist', 'version')]: '43.0.0' };
    expect(inspectInstall({ packageDir, version: '44.5.1', platform: 'win32', ...fakeFs(wrongVersion) }).problems.join(' ')).toContain('43.0.0');
    const wrongPlatform = { ...healthy, [join(packageDir, 'path.txt')]: 'electron' };
    expect(inspectInstall({ packageDir, version: '44.5.1', platform: 'win32', ...fakeFs(wrongPlatform) }).healthy).toBe(false);
    const { [join(packageDir, 'dist', 'electron.exe')]: _removed, ...noBinary } = healthy;
    expect(inspectInstall({ packageDir, version: '44.5.1', platform: 'win32', ...fakeFs(noBinary) }).healthy).toBe(false);
  });
});

describe('electron setup: failure explanations', () => {
  it('classifies network problems and never suggests disabling validation', () => {
    for (const text of ['TypeError: fetch failed', 'getaddrinfo ENOTFOUND github.com', 'connect ETIMEDOUT 1.2.3.4:443', 'read ECONNRESET']) {
      const result = explainInstallFailure(text, { cacheDir: 'C:\\cache' });
      expect(result.category).toBe('network');
      expect(result.message).toContain('setup:electron');
      expect(result.message).toContain('C:\\cache');
    }
  });

  it('classifies proxy/TLS, checksum, 404 and permission problems', () => {
    expect(explainInstallFailure('self-signed certificate in certificate chain').category).toBe('proxy-or-tls');
    expect(explainInstallFailure('Error: Failed to validate checksum for electron-v44.zip').category).toBe('checksum');
    expect(explainInstallFailure('HTTPError: Response code 404 (Not Found)').category).toBe('not-found');
    expect(explainInstallFailure("EPERM: operation not permitted, unlink 'electron.exe'").category).toBe('permission');
    expect(explainInstallFailure('something unexpected').category).toBe('unknown');
  });

  it('mentions that validation stays enabled for checksum and TLS failures', () => {
    expect(explainInstallFailure('checksum mismatch').message).toMatch(/NOT disabled/);
    expect(explainInstallFailure('SSL error').message).toMatch(/NOT disabled/);
    expect(explainInstallFailure('checksum mismatch').message).not.toMatch(/ELECTRON_SKIP|disable validation|unsafe/i);
  });
});
