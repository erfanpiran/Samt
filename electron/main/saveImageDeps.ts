import { app, dialog, type BrowserWindow } from 'electron';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { DialogLanguage } from '../../src/shared/bridge';
import type { FileLogger } from './logger';
import type { CapturedImage, SaveImageDeps } from './saveImage';
import type { CaptureRect } from '../../src/shared/projectTransport';

const DIALOG_TEXT: Readonly<Record<DialogLanguage, { title: string; filter: string }>> = {
  fa: { title: 'ذخیرهٔ تصویر برنامه', filter: 'تصویر PNG' },
  en: { title: 'Save application image', filter: 'PNG image' },
};

export async function writeFileAtomic(filePath: string, data: Buffer): Promise<void> {
  const temporary = `${filePath}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await fs.writeFile(temporary, data, { flag: 'wx' });
    await fs.rename(temporary, filePath);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Real dependencies of the "save app image" action for one window.
 * `capturePage()` returns what this window's web contents currently show (sphere and panels) in device pixels;
 * it does not include the operating-system title bar/frame, other windows or the desktop.
 */
export function createSaveImageDeps(window: BrowserWindow, logger: FileLogger, rect?: CaptureRect, kind: 'window' | 'scene' = 'window'): SaveImageDeps {
  return {
    async capture(requestedRect = rect): Promise<CapturedImage> {
      if (window.isDestroyed()) throw new Error('window is destroyed');
      const image = await window.webContents.capturePage(requestedRect);
      if (image.isEmpty()) throw new Error('capturePage returned an empty image');
      const { width, height } = image.getSize();
      return { png: image.toPNG(), width, height };
    },
    async chooseFile(defaultFileName, language): Promise<string | undefined> {
      const text = DIALOG_TEXT[language];
      const result = await dialog.showSaveDialog(window, {
        title: kind === 'scene' ? (language === 'fa' ? 'خروجی گرافیکی کره' : 'Export sphere graphics') : text.title,
        defaultPath: join(app.getPath('pictures'), kind === 'scene' ? defaultFileName.replace('.png', '-sphere.png') : defaultFileName),
        filters: [{ name: text.filter, extensions: ['png'] }],
        properties: ['createDirectory', 'showOverwriteConfirmation'],
      });
      return result.canceled || !result.filePath ? undefined : result.filePath;
    },
    writeFileAtomic,
    now: () => new Date(),
    log: (level, message) => logger.log(level, 'main', message),
  };
}
