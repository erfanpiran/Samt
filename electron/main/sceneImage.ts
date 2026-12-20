import { EXPORT_MAX_PNG_BYTES, validateExportSize } from '../../src/shared/sceneExport';
import { hasPngSignature } from './imageFile';
import type { CapturedImage } from './saveImage';

/** Bound the allocation before decoding. The IPC handler also decodes the PNG with nativeImage. */
export function parseScenePng(value: unknown): CapturedImage | null {
  const prefix = 'data:image/png;base64,';
  if (typeof value !== 'string' || !value.startsWith(prefix) || value.length > prefix.length + Math.ceil(EXPORT_MAX_PNG_BYTES / 3) * 4) return null;
  const text = value.slice(prefix.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(text)) return null;
  const png = Buffer.from(text, 'base64');
  if (png.length < 33 || png.length > EXPORT_MAX_PNG_BYTES || !hasPngSignature(png) || png.toString('ascii', 12, 16) !== 'IHDR' || png.readUInt32BE(8) !== 13) return null;
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  return validateExportSize(width, height) ? { png, width, height } : null;
}
