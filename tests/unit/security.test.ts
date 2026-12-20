import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isAllowedExternalUrl, isLogLevel, isTrustedRendererUrl, sanitizeLogMessage, createSecureWebPreferences } from '../../electron/main/security';
import { validCsvExportInput } from '../../electron/main/saveCsv';
import { MAX_LOG_MESSAGE_LENGTH } from '../../src/shared/bridge';

const rendererFilePath = process.platform === 'win32' ? 'C:\\Apps\\Spherical Astronomy Lab\\resources\\app.asar\\out\\renderer\\index.html' : '/opt/lab/out/renderer/index.html';

describe('window security options', () => {
  const prefs = createSecureWebPreferences('/x/preload.js');
  it('keeps isolation on and Node off in every context', () => {
    expect(prefs.contextIsolation).toBe(true);
    expect(prefs.nodeIntegration).toBe(false);
    expect(prefs.nodeIntegrationInWorker).toBe(false);
    expect(prefs.nodeIntegrationInSubFrames).toBe(false);
    expect(prefs.sandbox).toBe(true);
    expect(prefs.webSecurity).toBe(true);
    expect(prefs.allowRunningInsecureContent).toBe(false);
    expect(prefs.webviewTag).toBe(false);
    expect(prefs.preload).toBe('/x/preload.js');
  });
});

describe('IPC sender validation', () => {
  it('accepts only the packaged index.html (query/hash ignored)', () => {
    const url = pathToFileURL(rendererFilePath).href;
    expect(isTrustedRendererUrl(url, { rendererFilePath })).toBe(true);
    expect(isTrustedRendererUrl(`${url}?debug=1#x`, { rendererFilePath })).toBe(true);
  });

  it('rejects other files, remote pages, and garbage', () => {
    expect(isTrustedRendererUrl(pathToFileURL('/tmp/evil.html').href, { rendererFilePath })).toBe(false);
    expect(isTrustedRendererUrl('https://example.com/out/renderer/index.html', { rendererFilePath })).toBe(false);
    expect(isTrustedRendererUrl('about:blank', { rendererFilePath })).toBe(false);
    expect(isTrustedRendererUrl('not a url', { rendererFilePath })).toBe(false);
    expect(isTrustedRendererUrl(undefined, { rendererFilePath })).toBe(false);
    expect(isTrustedRendererUrl('', { rendererFilePath })).toBe(false);
  });

  it('in development accepts only the dev-server origin', () => {
    const location = { rendererFilePath, devServerUrl: 'http://localhost:5173/' };
    expect(isTrustedRendererUrl('http://localhost:5173/index.html', location)).toBe(true);
    expect(isTrustedRendererUrl('http://localhost:5174/', location)).toBe(false);
    expect(isTrustedRendererUrl('http://evil.test:5173/', location)).toBe(false);
    expect(isTrustedRendererUrl(pathToFileURL(rendererFilePath).href, location)).toBe(false);
  });
});

describe('log sanitizing', () => {
  it('validates levels', () => {
    expect(isLogLevel('info')).toBe(true);
    expect(isLogLevel('error')).toBe(true);
    expect(isLogLevel('debug')).toBe(false);
    expect(isLogLevel(7)).toBe(false);
  });

  it('hides the home directory and credentials', () => {
    const home = ['C:', 'Users', 'example'].join('\\\\');
    const text = sanitizeLogMessage(`${home}\\Documents\\x.ts and ${home.replaceAll("\\\\", "/")}/y token=abc123 Authorization: Bearer sk-abcdefghijklmnopqrstuv ghp_abcdefghijklmnopqrstuvwxyz`, home);
    expect(text).not.toContain('Users');
    expect(text).not.toContain('abc123');
    expect(text).not.toContain('sk-abcdef');
    expect(text).not.toContain('ghp_');
    expect(text).toContain('~');
  });

  it('removes control characters and bounds the length', () => {
    const cleaned = sanitizeLogMessage('a\nb\u0000c\u001b[31m');
    expect([...cleaned].every((char) => char.charCodeAt(0) >= 32)).toBe(true);
    const long = sanitizeLogMessage('x'.repeat(MAX_LOG_MESSAGE_LENGTH * 3));
    expect(long.length).toBeLessThan(MAX_LOG_MESSAGE_LENGTH + 40);
    expect(long.endsWith('[truncated]')).toBe(true);
  });
});

describe('CSV export IPC validation', () => {
  it('accepts safe basename CSV payloads', () => {
    const ok = validCsvExportInput('en', 'gnomon-2026-06-21.csv', 'a,b\r\n1,2\r\n');
    expect(ok?.suggestedName).toBe('gnomon-2026-06-21.csv');
    expect(ok?.bytes).toBeGreaterThan(0);
  });

  it('rejects directory traversal, wrong extension, empty payloads, and credentials', () => {
    expect(validCsvExportInput('en', '../evil.csv', 'a,b')).toBeNull();
    expect(validCsvExportInput('en', 'dir/file.csv', 'a,b')).toBeNull();
    expect(validCsvExportInput('en', 'file.exe', 'a,b')).toBeNull();
    expect(validCsvExportInput('en', 'ok.csv', '')).toBeNull();
    expect(validCsvExportInput('fr', 'ok.csv', 'a,b')).toBeNull();
    expect(validCsvExportInput('en', 'ok.csv', 'token=supersecret1234')).toBeNull();
  });
});

describe('external URL allowlist', () => {
  it('permits only the three exact author contact URLs', () => {
    expect(isAllowedExternalUrl('https://github.com/erfanpiran/Samt')).toBe(true);
    expect(isAllowedExternalUrl('https://t.me/nightmilitant')).toBe(true);
    expect(isAllowedExternalUrl('mailto:erfanpiran588@gmail.com')).toBe(true);
    expect(isAllowedExternalUrl('https://t.me/other')).toBe(false);
    expect(isAllowedExternalUrl('https://evil.example/')).toBe(false);
    expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedExternalUrl('file:///C:/Windows/System32/cmd.exe')).toBe(false);
    expect(isAllowedExternalUrl(undefined)).toBe(false);
  });
});
