import { readWindowAppearance } from './appearance';
import { BrowserWindow, app } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createSecureWebPreferences, type RendererLocation } from './security';

export const APP_TITLE = 'SAMT — Spherical Astronomy Modeling Toolkit';

export function getRendererLocation(): RendererLocation {
  return {
    devServerUrl: app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'],
    rendererFilePath: join(__dirname, '../renderer/index.html'),
  };
}

export function createMainWindow(): BrowserWindow {
  const iconPath = join(__dirname, '../../build/icon.png');
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: APP_TITLE,
    backgroundColor: readWindowAppearance().colors.bg,
    ...(existsSync(iconPath) ? { icon: iconPath } : {}),
    autoHideMenuBar: true,
    webPreferences: createSecureWebPreferences(join(__dirname, '../preload/index.js')),
  });

  // Never reveal an OS menu bar on bare Alt press (keeps free trackball navigation uninterrupted).
  window.setMenuBarVisibility(false);
  // Keep the window title constant; the renderer must not be able to change it.
  window.on('page-title-updated', (event) => event.preventDefault());
  window.once('ready-to-show', () => window.show());

  const location = getRendererLocation();
  if (location.devServerUrl) {
    void window.loadURL(location.devServerUrl);
  } else {
    void window.loadFile(location.rendererFilePath);
  }
  return window;
}
