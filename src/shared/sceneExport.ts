/** Conservative allocation budget, independent of window size/device pixel ratio. */
export const EXPORT_MAX_PIXELS = 8_388_608;
export const EXPORT_MAX_SIDE = 4096;
export const EXPORT_MAX_PNG_BYTES = 40 * 1024 * 1024;
export type ExportTheme = 'light' | 'dark' | 'transparent' | 'color' | 'current';
export interface SceneExportOptions {
  width: number;
  height: number;
  theme: ExportTheme;
  background: string;
  /** Multiplier on the captured camera zoom; translations as fractions of the image. */
  scale: number;
  offsetX: number;
  offsetY: number;
}
export type SceneExportErrorCode = 'size' | 'settings' | 'gpu' | 'unavailable';
export class SceneExportError extends Error {
  constructor(readonly code: SceneExportErrorCode) { super(code); }
}
export function validateExportSize(width: number, height: number, deviceLimit = EXPORT_MAX_SIDE): boolean {
  return [width, height].every(n => Number.isInteger(n) && n >= 64 && n <= Math.min(deviceLimit, EXPORT_MAX_SIDE)) && width * height <= EXPORT_MAX_PIXELS;
}
export function validateExportOptions(options: SceneExportOptions): void {
  if (!validateExportSize(options.width, options.height)) throw new SceneExportError('size');
  if (!['light', 'dark', 'transparent', 'color', 'current'].includes(options.theme) || !/^#[0-9a-f]{6}$/i.test(options.background)
    || !Number.isFinite(options.scale) || options.scale < 0.1 || options.scale > 4
    || ![options.offsetX, options.offsetY].every(n => Number.isFinite(n) && Math.abs(n) <= 0.5)) throw new SceneExportError('settings');
}
