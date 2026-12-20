import { describe, expect, it } from 'vitest';
import { validateExportOptions, validateExportSize } from '../../src/shared/sceneExport';
import { parseScenePng } from '../../electron/main/sceneImage';
import { formatCoordinate, formatFrameLatitude, formatFrameLongitude } from '../../src/ui/format';
import { mergePersisted, useLabStore } from '../../src/state/labStore';

describe('scene export allocation and transport bounds', () => {
  it('accepts HD/4K but rejects excessive area, fractional/nonfinite dimensions and device limits', () => {
    expect(validateExportSize(3840, 2160)).toBe(true);
    for (const [w, h] of [[4096, 4096], [5000, 64], [63, 64], [1280.5, 720], [NaN, 720], [Infinity, 720]]) expect(validateExportSize(w!, h!)).toBe(false);
    expect(validateExportSize(1920, 1080, 1024)).toBe(false);
    expect(() => validateExportOptions({ width: 1280, height: 720, theme: 'transparent', background: '#ffffff', scale: 1, offsetX: 0, offsetY: 0 })).not.toThrow();
    expect(() => validateExportOptions({ width: 1280, height: 720, theme: 'dark', background: '#ffffff', scale: NaN, offsetX: 0, offsetY: 0 })).toThrow('settings');
  });
  it('rejects untrusted PNG headers before native decoding/allocation', () => {
    for (const value of [null, 42, 'data:image/jpeg;base64,AAAA', 'data:image/png;base64,!!!!']) expect(parseScenePng(value)).toBeNull();
    const png = Buffer.alloc(33);
    Buffer.from([137,80,78,71,13,10,26,10]).copy(png); png.writeUInt32BE(13,8); png.write('IHDR',12);
    png.writeUInt32BE(100000,16); png.writeUInt32BE(100000,20);
    expect(parseScenePng(`data:image/png;base64,${png.toString('base64')}`)).toBeNull();
    png.writeUInt32BE(1920,16); png.writeUInt32BE(1080,20);
    expect(parseScenePng(`data:image/png;base64,${png.toString('base64')}`)?.width).toBe(1920); // header only; IPC must still decode the image
  });
});

describe('coordinate display preferences', () => {
  it('rounds text only, removes negative zero and preserves undefined longitude', () => {
    const angle = { lonDeg: 123.123456789, latDeg: -0.00000001 };
    expect(formatCoordinate(-12.3456, 2)).toBe('-12.35');
    expect(formatFrameLatitude(angle, 2)).toBe('+0.00°');
    expect(formatFrameLongitude('equatorial', angle, 'undefined', 0)).toBe('8 h (123°)');
    expect(formatFrameLongitude('horizontal', { latDeg: 90, lonDeg: undefined }, 'undefined', 2)).toBe('undefined');
    expect(angle).toEqual({ lonDeg: 123.123456789, latDeg: -0.00000001 });
  });
  it('validates persisted precision and does not change the camera or scientific display switches', () => {
    const before = useLabStore.getState();
    useLabStore.getState().setCoordinatePrecision(8); useLabStore.getState().toggleObserverInfo();
    expect(useLabStore.getState().camera).toBe(before.camera);
    expect(useLabStore.getState().display).toBe(before.display);
    for (const value of [-1,9,1.5,'2',Infinity]) expect(mergePersisted({coordinatePrecision:value}, before).coordinatePrecision).toBeNull();
    expect(mergePersisted({coordinatePrecision:0,observerInfoVisible:false}, before)).toMatchObject({coordinatePrecision:0,observerInfoVisible:false});
    useLabStore.setState(before);
  });
});
