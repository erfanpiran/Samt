import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

const files = [...sourceFiles(join(root, 'electron')), ...sourceFiles(join(root, 'src'))].map((file) => ({
  path: relative(root, file).replaceAll('\\', '/'),
  text: readFileSync(file, 'utf8'),
}));

/** Matches code, not comments: lines starting with // or * are ignored. */
function codeLines(text: string): string[] {
  return text.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
}

function offenders(pattern: RegExp, allowed: readonly string[] = []): string[] {
  return files
    .filter((file) => !allowed.includes(file.path))
    .filter((file) => codeLines(file.text).some((line) => pattern.test(line)))
    .map((file) => file.path);
}

describe('the application never blocks or hijacks screen capture, and never weakens Electron security', () => {
  it('does not enable content protection (which makes screenshots black or blocked)', () => {
    expect(offenders(/setContentProtection\s*\(/)).toEqual([]);
  });

  it('does not register global shortcuts or intercept keyboard input at window level', () => {
    expect(offenders(/globalShortcut/)).toEqual([]);
    expect(offenders(/before-input-event/)).toEqual([]);
  });

  it('does not capture the desktop or request display capture', () => {
    expect(offenders(/desktopCapturer/)).toEqual([]);
    expect(offenders(/setDisplayMediaRequestHandler/)).toEqual([]);
    expect(offenders(/getDisplayMedia/)).toEqual([]);
  });

  it('captures only its own window contents, and only in the save-image dependency module', () => {
    expect(offenders(/capturePage\s*\(/, ['electron/main/saveImageDeps.ts'])).toEqual([]);
    expect(offenders(/webContents\.capturePage/, ['electron/main/saveImageDeps.ts'])).toEqual([]);
  });

  it('does not turn off GPU acceleration or sandboxing, and keeps Node out of the renderer', () => {
    expect(offenders(/disableHardwareAcceleration/)).toEqual([]);
    expect(offenders(/appendSwitch\s*\(\s*['"](disable-gpu|disable-software-rasterizer|no-sandbox|disable-web-security)/)).toEqual([]);
    expect(offenders(/sandbox:\s*false|contextIsolation:\s*false|nodeIntegration:\s*true|webSecurity:\s*false/)).toEqual([]);
  });

  it('does not turn the window transparent or frameless', () => {
    // Window options exist only in the main process; `transparent: true` on a Three.js material (renderer) is unrelated.
    const mainProcess = files.filter((file) => file.path.startsWith('electron/')).map((file) => file.path);
    const windowOffenders = offenders(/transparent:\s*true|frame:\s*false/).filter((path) => mainProcess.includes(path));
    expect(windowOffenders).toEqual([]);
  });

  it('scans a meaningful number of source files', () => {
    expect(files.length).toBeGreaterThan(20);
  });
});
