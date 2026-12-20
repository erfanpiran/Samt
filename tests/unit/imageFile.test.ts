import { describe, expect, it } from 'vitest';
import { defaultImageFileName, ensurePngExtension, errorCodeFromFsError, hasPngSignature, safeFileName } from '../../electron/main/imageFile';

describe('image file helpers', () => {
  it('builds a sortable default file name from local time', () => {
    expect(defaultImageFileName(new Date(2026, 9, 3, 7, 5, 9))).toBe('spherical-astronomy-lab_20261003-070509.png');
    expect(defaultImageFileName(new Date(2026, 0, 31, 23, 59, 59))).toBe('spherical-astronomy-lab_20260131-235959.png');
  });

  it('forces a .png extension without doubling it', () => {
    expect(ensurePngExtension('C:\\Users\\x\\a')).toBe('C:\\Users\\x\\a.png');
    expect(ensurePngExtension('/tmp/a.PNG')).toBe('/tmp/a.PNG');
    expect(ensurePngExtension('/tmp/a.jpg')).toBe('/tmp/a.jpg.png');
    expect(ensurePngExtension('/tmp/a.tar.png')).toBe('/tmp/a.tar.png');
  });

  it('recognizes the PNG signature', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('rest')]);
    expect(hasPngSignature(png)).toBe(true);
    expect(hasPngSignature(Buffer.from('GIF89a......'))).toBe(false);
    expect(hasPngSignature(Buffer.alloc(0))).toBe(false);
    expect(hasPngSignature(png.subarray(0, 8))).toBe(false); // signature only, no data
  });

  it('maps filesystem errors to coarse codes', () => {
    expect(errorCodeFromFsError({ code: 'EACCES' })).toBe('permission-denied');
    expect(errorCodeFromFsError({ code: 'EPERM' })).toBe('permission-denied');
    expect(errorCodeFromFsError({ code: 'ENOENT' })).toBe('not-found');
    expect(errorCodeFromFsError({ code: 'ENOSPC' })).toBe('disk-full');
    expect(errorCodeFromFsError({ code: 'EISDIR' })).toBe('invalid-path');
    expect(errorCodeFromFsError({ code: 'ENAMETOOLONG' })).toBe('invalid-path');
    expect(errorCodeFromFsError({ code: 'EIO' })).toBe('write-failed');
    expect(errorCodeFromFsError(new Error('boom'))).toBe('write-failed');
    expect(errorCodeFromFsError(null)).toBe('write-failed');
  });

  it('never exposes more than the file name', () => {
    expect(safeFileName('/home/someone/private/x.png')).toBe('x.png');
    expect(safeFileName('C:\\Users\\11\\x.png')).toMatch(/x\.png$/);
  });
});
