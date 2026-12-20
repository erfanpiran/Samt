import type { DialogLanguage, LogLevel, SaveImageResult } from '../../src/shared/bridge';
import { defaultImageFileName, ensurePngExtension, errorCodeFromFsError, hasPngSignature, safeFileName } from './imageFile';
import type { CaptureRect } from '../../src/shared/projectTransport';

export interface CapturedImage {
  readonly png: Buffer;
  readonly width: number;
  readonly height: number;
}

/** Everything that touches Electron or the filesystem is injected, so the orchestration is unit-tested without Electron. */
export interface SaveImageDeps {
  /** Captures the application window's content. Throws on failure. */
  capture(rect?: CaptureRect): Promise<CapturedImage>;
  /** Shows the native save dialog. Resolves to the chosen path, or undefined when the user cancels. */
  chooseFile(defaultFileName: string, language: DialogLanguage): Promise<string | undefined>;
  /** Writes atomically (temporary file + rename); must clean up its temporary file on failure. */
  writeFileAtomic(filePath: string, data: Buffer): Promise<void>;
  now(): Date;
  log(level: LogLevel, message: string): void;
}

/**
 * Creates the "save app image" action. Calls are serialized: while one is in progress (capture, dialog or write),
 * another request returns `busy` instead of opening a second dialog.
 */
export function createImageSaver(deps: SaveImageDeps): (language: DialogLanguage, rect?: CaptureRect) => Promise<SaveImageResult> {
  let running = false;

  return async (language, rect) => {
    if (running) return { status: 'busy' };
    running = true;
    try {
      // Capture first: the file shows the window as it was when the user clicked, not after the dialog.
      let image: CapturedImage;
      try {
        image = await deps.capture(rect);
      } catch (error) {
        deps.log('error', `save image: capture failed: ${error instanceof Error ? error.message : String(error)}`);
        return { status: 'error', code: 'capture-failed' };
      }
      if (image.width < 1 || image.height < 1 || !hasPngSignature(image.png)) {
        deps.log('error', `save image: capture produced an unusable image (${image.width}x${image.height}, ${image.png.length} bytes)`);
        return { status: 'error', code: 'empty-image' };
      }

      let chosen: string | undefined;
      try {
        chosen = await deps.chooseFile(defaultImageFileName(deps.now()), language);
      } catch (error) {
        deps.log('error', `save image: dialog failed: ${error instanceof Error ? error.message : String(error)}`);
        return { status: 'error', code: 'dialog-failed' };
      }
      if (!chosen) {
        deps.log('info', 'save image: canceled by the user');
        return { status: 'canceled' };
      }

      const target = ensurePngExtension(chosen);
      try {
        await deps.writeFileAtomic(target, image.png);
      } catch (error) {
        const code = errorCodeFromFsError(error);
        deps.log('error', `save image: write failed (${code}) for ${safeFileName(target)}`);
        return { status: 'error', code };
      }

      const fileName = safeFileName(target);
      deps.log('info', `save image: saved ${fileName} (${image.width}x${image.height}, ${image.png.length} bytes)`);
      return { status: 'saved', fileName, width: image.width, height: image.height, bytes: image.png.length };
    } finally {
      running = false;
    }
  };
}
