import { BRIDGE_GLOBAL_NAME, type LabBridge, type LogLevel } from '../shared/bridge';

/** The desktop bridge exists only inside Electron; in a plain browser (tests, previews) it is undefined. */
export function getBridge(): LabBridge | undefined {
  const candidate = (window as unknown as Record<string, unknown>)[BRIDGE_GLOBAL_NAME];
  return candidate && typeof candidate === 'object' ? (candidate as LabBridge) : undefined;
}

/** Sends a message to the application log (main process sanitizes it); falls back to the console. */
export function logToApp(level: LogLevel, message: string): void {
  const bridge = getBridge();
  if (bridge) {
    try {
      bridge.log(level, message);
      return;
    } catch {
      // fall through to console
    }
  }
  const method = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
  method(`[sal] ${message}`);
}
