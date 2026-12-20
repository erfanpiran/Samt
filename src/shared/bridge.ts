import type { AppTheme } from './appearance';
import type { CaptureRect, ProjectRequest, ProjectResult } from './projectTransport';
import type { StellariumRequest, StellariumResult } from './stellarium';
/**
 * Contract between the Electron main process, the preload script and the renderer.
 * Pure types and constants only: no Electron or DOM imports, so every side can import it.
 * Every operation is narrow, typed and validated in the main process; the renderer
 * gets no filesystem, shell or network access through this bridge.
 */

export const IPC_CHANNELS = {
  setAppearance: 'lab:window:appearance',
  getAppInfo: 'lab:app:get-info',
  getAlwaysOnTop: 'lab:window:get-always-on-top',
  setAlwaysOnTop: 'lab:window:set-always-on-top',
  log: 'lab:log',
  saveWindowImage: 'lab:window:save-image',
  saveSceneImage: 'lab:scene:save-image',
  saveCsv: 'lab:data:save-csv',
  project: 'lab:project',
  stellarium: 'lab:stellarium',
  openExternal: 'lab:shell:open-external',
  closeRequested: 'lab:project:close-requested',
  closeApproved: 'lab:project:close-approved',
} as const;

export const LOG_LEVELS = ['info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Upper bound for one renderer log message (characters). Longer messages are truncated. */
export const MAX_LOG_MESSAGE_LENGTH = 2000;

export interface AppInfo {
  readonly name: string;
  readonly version: string;
  readonly electron: string;
  readonly chrome: string;
  readonly platform: string;
  readonly packaged: boolean;
}

/** UI language, also used by the main process for native dialog texts. */
export const DIALOG_LANGUAGES = ['fa', 'en'] as const;
export type DialogLanguage = (typeof DIALOG_LANGUAGES)[number];

export const SAVE_IMAGE_ERROR_CODES = [
  'capture-failed',
  'empty-image',
  'dialog-failed',
  'invalid-path',
  'permission-denied',
  'not-found',
  'disk-full',
  'write-failed',
] as const;
export type SaveImageErrorCode = (typeof SAVE_IMAGE_ERROR_CODES)[number];

/**
 * Outcome of "save app image". Only the file NAME is reported back (never the full path), and failures carry a
 * coarse code instead of raw operating-system error text.
 */
export type SaveImageResult =
  | { readonly status: 'saved'; readonly fileName: string; readonly width: number; readonly height: number; readonly bytes: number }
  | { readonly status: 'canceled' }
  | { readonly status: 'busy' }
  | { readonly status: 'error'; readonly code: SaveImageErrorCode };

export type SaveCsvErrorCode = 'invalid-request' | 'write-failed';

/** Outcome of saving a UTF-8 CSV table. Reports only the file name, never the full directory path. */
export type SaveCsvResult =
  | { readonly status: 'saved'; readonly fileName: string; readonly bytes: number }
  | { readonly status: 'canceled' }
  | { readonly status: 'busy' }
  | { readonly status: 'error'; readonly code: SaveCsvErrorCode };

/** Exact allowlist for external contact links invoked on direct user click. */
export const ALLOWED_EXTERNAL_URLS = [
  'https://github.com/erfanpiran/Samt',
  'https://t.me/nightmilitant',
  'mailto:erfanpiran588@gmail.com',
] as const;
export type AllowedExternalUrl = (typeof ALLOWED_EXTERNAL_URLS)[number];

export interface LabBridge {
  setAppearance(mode: AppTheme, intensity: number): Promise<void>;
  stellarium(request: StellariumRequest): Promise<StellariumResult>;
  getAppInfo(): Promise<AppInfo>;
  /** Optional OS-level "always on top" for the app window. Independent of sphere visibility inside the UI. */
  getAlwaysOnTop(): Promise<boolean>;
  /** Resolves to the state actually applied by the OS window. */
  setAlwaysOnTop(enabled: boolean): Promise<boolean>;
  /** Fire-and-forget log line written to the application log file (sanitized in the main process). */
  log(level: LogLevel, message: string): void;
  /**
   * Only on explicit user action: captures THIS application window's content (sphere and panels, without the
   * operating-system title bar and frame), asks where to save through a native dialog and writes a PNG.
   * It never captures the desktop or other windows.
   */
  saveWindowImage(language: DialogLanguage, rect?: CaptureRect): Promise<SaveImageResult>;
  /** A renderer-generated PNG, validated and saved through a native dialog; never captures the window. */
  saveSceneImage(language: DialogLanguage, pngDataUrl: string): Promise<SaveImageResult>;
  /** Saves a validated UTF-8 CSV string via a native save dialog (basename suggestion only, never a path). */
  saveCsv(language: DialogLanguage, suggestedName: string, csv: string): Promise<SaveCsvResult>;
  /** Opens only an allowlisted author contact URL via the OS shell; rejects all other URLs. */
  openExternal(url: AllowedExternalUrl): Promise<boolean>;
  project(request: ProjectRequest): Promise<ProjectResult>;
  onCloseRequested(listener: () => void): () => void;
  approveClose(approved: boolean): void;
}

/** Name under which the preload script exposes the bridge on `window`. */
export const BRIDGE_GLOBAL_NAME = 'labBridge';
