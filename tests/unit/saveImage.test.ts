import { describe, expect, it, vi } from 'vitest';
import { createImageSaver, type SaveImageDeps } from '../../electron/main/saveImage';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('payload')]);

function makeDeps(overrides: Partial<SaveImageDeps> = {}): SaveImageDeps & { logs: string[]; written: { path: string; size: number }[] } {
  const logs: string[] = [];
  const written: { path: string; size: number }[] = [];
  return {
    capture: async () => ({ png: PNG, width: 640, height: 480 }),
    chooseFile: async () => '/tmp/chosen/image',
    writeFileAtomic: async (path, data) => {
      written.push({ path, size: data.length });
    },
    now: () => new Date(2026, 9, 3, 12, 0, 0),
    log: (level, message) => logs.push(`${level}: ${message}`),
    ...overrides,
    logs,
    written,
  };
}

describe('save app image orchestration', () => {
  it('saves the captured PNG, appends .png and reports only the file name', async () => {
    const deps = makeDeps();
    const result = await createImageSaver(deps)('en');
    expect(result).toEqual({ status: 'saved', fileName: 'image.png', width: 640, height: 480, bytes: PNG.length });
    expect(deps.written).toEqual([{ path: '/tmp/chosen/image.png', size: PNG.length }]);
    expect(deps.logs.join('\n')).not.toContain('/tmp/chosen'); // no directories in the log
  });

  it('proposes a timestamped default name and passes the UI language to the dialog', async () => {
    const chooseFile = vi.fn(async () => undefined);
    await createImageSaver(makeDeps({ chooseFile }))('fa');
    expect(chooseFile).toHaveBeenCalledWith('spherical-astronomy-lab_20261003-120000.png', 'fa');
  });

  it('captures BEFORE the dialog opens', async () => {
    const order: string[] = [];
    const deps = makeDeps({
      capture: async () => {
        order.push('capture');
        return { png: PNG, width: 10, height: 10 };
      },
      chooseFile: async () => {
        order.push('dialog');
        return undefined;
      },
    });
    await createImageSaver(deps)('en');
    expect(order).toEqual(['capture', 'dialog']);
  });

  it('a canceled dialog writes nothing', async () => {
    const deps = makeDeps({ chooseFile: async () => undefined });
    expect(await createImageSaver(deps)('en')).toEqual({ status: 'canceled' });
    expect(deps.written).toHaveLength(0);
  });

  it('reports capture failures, empty captures and unusable images without opening a dialog', async () => {
    const chooseFile = vi.fn(async () => '/x.png');
    expect(
      await createImageSaver(makeDeps({ capture: async () => Promise.reject(new Error('gpu')), chooseFile }))('en'),
    ).toEqual({ status: 'error', code: 'capture-failed' });
    expect(
      await createImageSaver(makeDeps({ capture: async () => ({ png: PNG, width: 0, height: 0 }), chooseFile }))('en'),
    ).toEqual({ status: 'error', code: 'empty-image' });
    expect(
      await createImageSaver(makeDeps({ capture: async () => ({ png: Buffer.from('not a png at all'), width: 5, height: 5 }), chooseFile }))('en'),
    ).toEqual({ status: 'error', code: 'empty-image' });
    expect(chooseFile).not.toHaveBeenCalled();
  });

  it('reports dialog failures', async () => {
    const deps = makeDeps({ chooseFile: async () => Promise.reject(new Error('no dialog')) });
    expect(await createImageSaver(deps)('en')).toEqual({ status: 'error', code: 'dialog-failed' });
  });

  it('maps write failures to coarse codes and keeps the saver usable afterwards', async () => {
    let fail: { code: string } | null = { code: 'ENOSPC' };
    const deps = makeDeps({
      writeFileAtomic: async () => {
        if (fail) throw Object.assign(new Error('secret C:\\Users\\11\\x'), fail);
      },
    });
    const save = createImageSaver(deps);
    expect(await save('en')).toEqual({ status: 'error', code: 'disk-full' });
    expect(deps.logs.join('\n')).not.toContain('Users'); // raw OS message is never logged
    fail = null;
    expect((await save('en')).status).toBe('saved');
  });

  it('serializes requests: a second click while saving gets "busy" and opens no second dialog', async () => {
    let release: (value: string | undefined) => void = () => undefined;
    const chooseFile = vi.fn(async (): Promise<string | undefined> => '/tmp/b.png');
    chooseFile.mockImplementationOnce(() => new Promise<string | undefined>((resolve) => (release = resolve)));
    const deps = makeDeps({ chooseFile });
    const save = createImageSaver(deps);
    const first = save('en');
    await vi.waitFor(() => expect(chooseFile).toHaveBeenCalledTimes(1)); // the dialog is open
    expect(await save('en')).toEqual({ status: 'busy' });
    release('/tmp/a.png');
    expect((await first).status).toBe('saved');
    expect(chooseFile).toHaveBeenCalledTimes(1);
    expect((await save('en')).status).toBe('saved'); // free again
  });
});
