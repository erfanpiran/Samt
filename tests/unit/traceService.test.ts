import { describe, expect, it } from 'vitest';
import type { Vec3 } from '../../src/core/geometry/vector';
import { TraceService, type TraceRequest } from '../../src/state/traceService';

/** Manual scheduler: tasks run only when the test says so (deterministic interleaving). */
function manualScheduler() {
  const queue: (() => void)[] = [];
  return {
    schedule: (task: () => void) => queue.push(task),
    runOne: () => queue.shift()?.(),
    runAll: () => {
      while (queue.length) queue.shift()!();
    },
    get size() {
      return queue.length;
    },
  };
}

const request = (key: string, times: number[], calls: number[]): TraceRequest => ({
  key,
  times,
  samplePrefix: 'sun|topo|site',
  compute: (t): Vec3 => {
    calls.push(t);
    return [t, 0, 0];
  },
});

describe('trace sampling service', () => {
  it('computes in chunks and publishes once complete', () => {
    const s = manualScheduler();
    const published: [string, readonly Vec3[]][] = [];
    const service = new TraceService({ schedule: s.schedule, chunkSize: 4, onResult: (r) => published.push(...r) });
    const calls: number[] = [];
    service.request([request('a', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], calls)]);
    s.runOne();
    expect(calls).toHaveLength(4);
    expect(published).toHaveLength(0);
    s.runAll();
    expect(published).toHaveLength(1);
    expect(published[0]![1].map((v) => v[0])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('discards stale work when a newer request arrives (rapid changes)', () => {
    const s = manualScheduler();
    const published: number[] = [];
    const service = new TraceService({ schedule: s.schedule, chunkSize: 2, onResult: (_r, generation) => published.push(generation) });
    const calls: number[] = [];
    const first = service.request([request('a', [1, 2, 3, 4, 5, 6], calls)]);
    s.runOne(); // first run does 2 samples
    const second = service.request([request('b', [100, 101], calls)]);
    s.runAll();
    expect(published).toEqual([second]);
    expect(published).not.toContain(first);
    expect(calls).toEqual([1, 2, 100, 101]); // the stale run stopped at its next chunk boundary
  });

  it('reuses cached samples for overlapping grids (decimation during playback)', () => {
    const s = manualScheduler();
    const service = new TraceService({ schedule: s.schedule, onResult: () => undefined });
    const calls: number[] = [];
    service.request([request('a', [0, 10, 20, 30], calls)]);
    s.runAll();
    service.request([request('a', [10, 20, 30, 40], calls)]);
    s.runAll();
    expect(calls).toEqual([0, 10, 20, 30, 40]);
    expect(service.computedSamples).toBe(5);
  });

  it('bounds the cache', () => {
    const s = manualScheduler();
    const service = new TraceService({ schedule: s.schedule, cacheLimit: 3, onResult: () => undefined });
    service.request([request('a', [1, 2, 3, 4, 5], [])]);
    s.runAll();
    expect(service.cacheSize).toBe(3);
  });

  it('cancel() prevents publication of the running request', () => {
    const s = manualScheduler();
    let published = 0;
    const service = new TraceService({ schedule: s.schedule, chunkSize: 1, onResult: () => (published += 1) });
    service.request([request('a', [1, 2], [])]);
    service.cancel();
    s.runAll();
    expect(published).toBe(0);
  });
});
