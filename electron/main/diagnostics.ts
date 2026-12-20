import { app, screen, type BrowserWindow } from 'electron';
import { arch, release } from 'node:os';
import type { FileLogger } from './logger';

/**
 * Read-only facts written to the application log at startup. They help to diagnose problems that are specific to one
 * machine (for example a screenshot tool that cannot capture the window) without guessing. Nothing here changes behaviour.
 */
export function logStartupDiagnostics(logger: FileLogger, window: BrowserWindow): void {
  const info = (message: string): void => logger.log('info', 'main', `diagnostics: ${message}`);
  try {
    info(`electron ${process.versions.electron}, chromium ${process.versions.chrome}, node ${process.versions.node}`);
    info(`os ${process.platform} ${arch()} ${release()}`);
    for (const display of screen.getAllDisplays()) {
      info(`display ${display.size.width}x${display.size.height} scaleFactor=${display.scaleFactor} internal=${String(display.internal)}`);
    }
    // The application never calls setContentProtection(); this records what the window reports.
    info(`window contentProtected=${String(window.isContentProtected())} alwaysOnTop=${String(window.isAlwaysOnTop())}`);
    info(`gpuFeatureStatus ${JSON.stringify(app.getGPUFeatureStatus())}`);
  } catch (error) {
    logger.log('warn', 'main', `diagnostics failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
