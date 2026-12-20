import { BrowserWindow, Menu, app, session } from 'electron';
import { join } from 'node:path';
import { logStartupDiagnostics } from './diagnostics';
import { registerIpcHandlers } from './ipc';
import { FileLogger } from './logger';
import { createMainWindow } from './window';

const logger = new FileLogger(join(app.getPath('userData'), 'logs'));

process.on('uncaughtException', (error) => logger.log('error', 'main', `uncaughtException: ${error.stack ?? error.message}`));
process.on('unhandledRejection', (reason) => logger.log('error', 'main', `unhandledRejection: ${String(reason)}`));

// One instance only: a second launch focuses the existing window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;

  const openMainWindow = (): void => {
    const window = createMainWindow();
    mainWindow = window;
    window.once('ready-to-show', () => logStartupDiagnostics(logger, window));
    mainWindow.on('closed', () => {
      mainWindow = null;
    });
    mainWindow.webContents.on('render-process-gone', (_event, details) =>
      logger.log('error', 'main', `render-process-gone: ${details.reason} (exit ${details.exitCode})`),
    );
    mainWindow.webContents.on('unresponsive', () => logger.log('warn', 'main', 'renderer unresponsive'));
    mainWindow.webContents.on('did-fail-load', (_event, code, description) =>
      logger.log('error', 'main', `did-fail-load: ${code} ${description}`),
    );
  };

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('web-contents-created', (_event, contents) => {
    // The app never navigates away from its own page, opens windows, or embeds webviews.
    contents.on('will-navigate', (navigation) => navigation.preventDefault());
    contents.on('will-attach-webview', (attach) => attach.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  });

  app.on('child-process-gone', (_event, details) =>
    logger.log('error', 'main', `child-process-gone: ${details.type} ${details.reason}`),
  );

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openMainWindow();
  });

  void app.whenReady().then(() => {
    // Deny every permission request (camera, notifications, ...): the lab needs none.
    session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    if (app.isPackaged) Menu.setApplicationMenu(null);
    registerIpcHandlers(logger);
    logger.log('info', 'main', `started v${app.getVersion()} packaged=${String(app.isPackaged)}`);
    openMainWindow();
  });
}
