import type { WebPreferences } from 'electron';
import { pathToFileURL } from 'node:url';
import { ALLOWED_EXTERNAL_URLS, LOG_LEVELS, MAX_LOG_MESSAGE_LENGTH, type LogLevel } from '../../src/shared/bridge';

export interface RendererLocation {
  /** Dev server URL (ELECTRON_RENDERER_URL) when running `npm run dev`, otherwise undefined. */
  readonly devServerUrl?: string | undefined;
  /** Absolute path of the packaged renderer entry (out/renderer/index.html). */
  readonly rendererFilePath: string;
}

/**
 * Only the application's own page may call IPC handlers.
 * Production: the exact local index.html (query/hash ignored). Development: the dev-server origin.
 */
export function isTrustedRendererUrl(rawUrl: string | undefined, location: RendererLocation): boolean {
  if (!rawUrl) return false;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (location.devServerUrl) {
    try {
      return url.origin === new URL(location.devServerUrl).origin;
    } catch {
      return false;
    }
  }
  if (url.protocol !== 'file:') return false;
  const expected = pathToFileURL(location.rendererFilePath);
  return decodeURIComponent(url.pathname).toLowerCase() === decodeURIComponent(expected.pathname).toLowerCase();
}

export function isAllowedExternalUrl(value: unknown): value is (typeof ALLOWED_EXTERNAL_URLS)[number] {
  return typeof value === 'string' && (ALLOWED_EXTERNAL_URLS as readonly string[]).includes(value);
}

export function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && (LOG_LEVELS as readonly string[]).includes(value);
}

const SECRET_PATTERNS: readonly RegExp[] = [
  /\b(authorization|bearer)\s*[:=]?\s*\S+/gi,
  /\b(token|secret|password|passwd|api[_-]?key|access[_-]?key)\s*[:=]\s*\S+/gi,
  /\bgh[pousr]_[A-Za-z0-9]{16,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
];

// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Makes a log message safe to persist: strips control characters, hides the user's home
 * directory and obvious credentials, and bounds the length.
 */
export function sanitizeLogMessage(message: string, homeDir?: string): string {
  let text = message.replace(CONTROL_CHARS, ' ');
  if (homeDir && homeDir.length > 2) {
    const variants = new Set([homeDir, homeDir.replace(/\\/g, '/'), homeDir.replace(/\//g, '\\')]);
    for (const variant of variants) {
      text = text.replace(new RegExp(escapeRegExp(variant), 'gi'), '~');
    }
  }
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, '[redacted]');
  }
  if (text.length > MAX_LOG_MESSAGE_LENGTH) {
    text = `${text.slice(0, MAX_LOG_MESSAGE_LENGTH)}…[truncated]`;
  }
  return text;
}

/** Window options that must never be weakened (checked by tests/unit/security.test.ts). */
export function createSecureWebPreferences(preloadPath: string): WebPreferences {
  return {
    preload: preloadPath,
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    spellcheck: false,
    navigateOnDragDrop: false,
  };
}
