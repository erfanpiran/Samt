import { resolveTheme, validTheme } from '../../src/shared/appearance';
import { saveWindowAppearance } from './appearance';
import { BrowserWindow, app, dialog, ipcMain, nativeImage, shell, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { basename, join } from 'node:path';
import { DIALOG_LANGUAGES, IPC_CHANNELS, type AppInfo, type DialogLanguage, type SaveCsvResult, type SaveImageResult } from '../../src/shared/bridge';
import type { FileLogger } from './logger';
import { validCsvExportInput } from './saveCsv';
import { createImageSaver } from './saveImage';
import { createSaveImageDeps, writeFileAtomic } from './saveImageDeps';
import { isAllowedExternalUrl, isLogLevel, isTrustedRendererUrl } from './security';
import { getRendererLocation } from './window';
import { createProjectFiles, validCaptureRect } from './projectFiles';
import { createStellariumClient } from './stellarium';
import { parseScenePng } from './sceneImage';

type AnyIpcEvent = IpcMainEvent | IpcMainInvokeEvent;

function assertTrusted(event: AnyIpcEvent): void {
  const url = event.senderFrame?.url;
  if (!isTrustedRendererUrl(url, getRendererLocation())) {
    throw new Error('IPC call rejected: untrusted sender');
  }
}

function windowOf(event: AnyIpcEvent): BrowserWindow {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window) throw new Error('IPC call rejected: no window for sender');
  return window;
}

export function registerIpcHandlers(logger: FileLogger): void {
  ipcMain.handle(IPC_CHANNELS.setAppearance,async(event,mode:unknown,intensity:unknown)=>{
    assertTrusted(event);
    if(!validTheme(mode) || typeof intensity!=='number' || !Number.isFinite(intensity) || intensity<0.6 || intensity>1) throw new TypeError('invalid appearance');
    windowOf(event).setBackgroundColor(resolveTheme(mode,intensity).colors.bg);
    await saveWindowAppearance(mode,intensity);
  });
  const companions = new WeakMap<BrowserWindow, ReturnType<typeof createStellariumClient>>();
  ipcMain.handle(IPC_CHANNELS.stellarium, (event, request: unknown) => {
    assertTrusted(event);
    const window = windowOf(event);
    let client = companions.get(window);
    if (!client) {
      client = createStellariumClient(); companions.set(window, client);
      window.once('closed', () => client?.dispose());
      window.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => { if (isMainFrame) client?.dispose(); });
    }
    return client.request(request);
  });
  // One saver per window, created lazily; each serializes its own save requests.
  const savers = new WeakMap<BrowserWindow, ReturnType<typeof createImageSaver>>();
  const sceneSaves = new WeakSet<BrowserWindow>();
  const csvSaves = new WeakSet<BrowserWindow>();
  ipcMain.handle(IPC_CHANNELS.saveCsv, async (event, language: unknown, suggestedName: unknown, csv: unknown): Promise<SaveCsvResult> => {
    assertTrusted(event);
    const valid = validCsvExportInput(language, suggestedName, csv);
    if (!valid) return { status: 'error', code: 'invalid-request' };
    const window = windowOf(event);
    if (csvSaves.has(window)) return { status: 'busy' };
    csvSaves.add(window);
    const fa = valid.language === 'fa';
    try {
      const result = await dialog.showSaveDialog(window, {
        title: fa ? 'خروجی CSV دادهٔ علمی' : 'Export scientific CSV data',
        defaultPath: join(app.getPath('documents'), valid.suggestedName),
        filters: [{ name: 'CSV', extensions: ['csv'] }],
        properties: ['createDirectory', 'showOverwriteConfirmation'],
      });
      if (result.canceled || !result.filePath) return { status: 'canceled' };
      const target = result.filePath.toLowerCase().endsWith('.csv') ? result.filePath : `${result.filePath}.csv`;
      await writeFileAtomic(target, Buffer.from(valid.csv, 'utf8'));
      return { status: 'saved', fileName: basename(target), bytes: valid.bytes };
    } catch {
      logger.log('warn', 'main', 'csv export failed');
      return { status: 'error', code: 'write-failed' };
    } finally {
      csvSaves.delete(window);
    }
  });
  ipcMain.handle(IPC_CHANNELS.saveSceneImage, async (event, language: unknown, png: unknown): Promise<SaveImageResult> => {
    assertTrusted(event);
    if (language !== 'fa' && language !== 'en') throw new TypeError('invalid language');
    const window = windowOf(event);
    if (sceneSaves.has(window)) return { status: 'busy' };
    sceneSaves.add(window);
    try {
      const image = parseScenePng(png);
      if (!image) return { status: 'error', code: 'empty-image' };
      const decoded = nativeImage.createFromBuffer(image.png);
      const size = decoded.getSize();
      if (decoded.isEmpty() || size.width !== image.width || size.height !== image.height) return { status: 'error', code: 'empty-image' };
      const deps = createSaveImageDeps(window, logger, undefined, 'scene');
      return await createImageSaver({ ...deps, capture: async () => image })(language);
    } finally { sceneSaves.delete(window); }
  });
  const files = new WeakMap<BrowserWindow, ReturnType<typeof createProjectFiles>>();
  const projectFiles = (window: BrowserWindow) => {
    let value = files.get(window);
    if (!value) { value = createProjectFiles(window, logger); files.set(window, value); }
    return value;
  };
  ipcMain.handle(IPC_CHANNELS.project, (event, request: unknown) => {
    assertTrusted(event);
    return projectFiles(windowOf(event)).request(request as Parameters<ReturnType<typeof createProjectFiles>['request']>[0]);
  });
  ipcMain.on(IPC_CHANNELS.closeApproved, (event, approved: unknown) => {
    assertTrusted(event);
    if (typeof approved === 'boolean') projectFiles(windowOf(event)).approveClose(approved);
  });

  ipcMain.handle(IPC_CHANNELS.openExternal, async (event, url: unknown): Promise<boolean> => {
    assertTrusted(event);
    if (!isAllowedExternalUrl(url)) {
      logger.log('warn', 'main', 'rejected non-allowlisted external url');
      return false;
    }
    await shell.openExternal(url);
    return true;
  });

  ipcMain.handle(IPC_CHANNELS.getAppInfo, (event): AppInfo => {
    assertTrusted(event);
    return {
      name: app.getName(),
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      platform: process.platform,
      packaged: app.isPackaged,
    };
  });

  ipcMain.handle(IPC_CHANNELS.getAlwaysOnTop, (event): boolean => {
    assertTrusted(event);
    return windowOf(event).isAlwaysOnTop();
  });

  ipcMain.handle(IPC_CHANNELS.setAlwaysOnTop, (event, enabled: unknown): boolean => {
    assertTrusted(event);
    if (typeof enabled !== 'boolean') throw new TypeError('setAlwaysOnTop expects a boolean');
    const window = windowOf(event);
    window.setAlwaysOnTop(enabled);
    return window.isAlwaysOnTop();
  });

  ipcMain.handle(IPC_CHANNELS.saveWindowImage, (event, language: unknown, rect?: unknown): Promise<SaveImageResult> => {
    assertTrusted(event);
    if (typeof language !== 'string' || !(DIALOG_LANGUAGES as readonly string[]).includes(language)) {
      throw new TypeError('saveWindowImage expects "fa" or "en"');
    }
    const window = windowOf(event);
    if (rect !== undefined) {
      if (!validCaptureRect(rect, window.getContentBounds())) throw new TypeError('invalid capture rectangle');
    }
    let saver = savers.get(window);
    if (!saver) {
      saver = createImageSaver(createSaveImageDeps(window, logger));
      savers.set(window, saver);
    }
    return saver(language as DialogLanguage, rect as Parameters<typeof validCaptureRect>[0] as Parameters<ReturnType<typeof createImageSaver>>[1]);
  });

  ipcMain.on(IPC_CHANNELS.log, (event, level: unknown, message: unknown) => {
    try {
      assertTrusted(event);
    } catch {
      return;
    }
    if (!isLogLevel(level) || typeof message !== 'string') return;
    logger.log(level, 'renderer', message);
  });
}
