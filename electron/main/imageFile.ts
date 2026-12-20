import { basename, extname } from 'node:path';
import { SAVE_IMAGE_ERROR_CODES, type SaveImageErrorCode } from '../../src/shared/bridge';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const pad = (value: number, length = 2): string => String(value).padStart(length, '0');

/** `spherical-astronomy-lab_YYYYMMDD-HHMMSS.png` in local time. */
export function defaultImageFileName(date: Date): string {
  const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `spherical-astronomy-lab_${day}-${time}.png`;
}

/** The dialog filter is PNG; if the user typed a name without (or with another) extension, make it .png. */
export function ensurePngExtension(filePath: string): string {
  return extname(filePath).toLowerCase() === '.png' ? filePath : `${filePath}.png`;
}

export function hasPngSignature(data: Uint8Array): boolean {
  return data.length > PNG_SIGNATURE.length && PNG_SIGNATURE.every((byte, index) => data[index] === byte);
}

/** Maps a Node filesystem error to a coarse, non-leaking code. */
export function errorCodeFromFsError(error: unknown): SaveImageErrorCode {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  switch (code) {
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
    case 'EBUSY':
      return 'permission-denied';
    case 'ENOENT':
      return 'not-found';
    case 'ENOSPC':
    case 'EDQUOT':
      return 'disk-full';
    case 'EISDIR':
    case 'ENAMETOOLONG':
    case 'EINVAL':
    case 'ENOTDIR':
      return 'invalid-path';
    default:
      return 'write-failed';
  }
}

export function isSaveImageErrorCode(value: unknown): value is SaveImageErrorCode {
  return typeof value === 'string' && (SAVE_IMAGE_ERROR_CODES as readonly string[]).includes(value);
}

/** Only the file name is ever sent to the renderer or the log. */
export function safeFileName(filePath: string): string {
  return basename(filePath);
}
