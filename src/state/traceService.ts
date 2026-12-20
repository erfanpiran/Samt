import type { Vec3 } from '../core/geometry/vector';

/**
 * Incremental, cancellable sampling for body traces (P05). Pure scheduling logic with injectable `compute` and
 * `schedule`, so it can be tested without timers or the provider.
 * - Samples are cached by key (body, origin, site, instant, space); trace grids are aligned to their step, so moving
 *   time during playback mostly reuses cached samples.
 * - Work runs in small chunks; every new request bumps a generation number and the older run stops at its next chunk
 *   boundary — stale results are never published.
 */

export interface TraceRequest {
  /** Identifies what is being traced; results are published under this key. */
  readonly key: string;
  readonly times: readonly number[];
  /** Cache key prefix for one sample (everything except the time). */
  readonly samplePrefix: string;
  readonly compute: (utcMs: number) => Vec3;
}

export interface TraceServiceOptions {
  readonly schedule: (task: () => void) => void;
  readonly onResult: (results: ReadonlyMap<string, readonly Vec3[]>, generation: number) => void;
  readonly chunkSize?: number;
  readonly cacheLimit?: number;
}

export class TraceService {
  private generation = 0;
  private readonly cache = new Map<string, Vec3>();
  computedSamples = 0;

  constructor(private readonly options: TraceServiceOptions) {}

  get currentGeneration(): number {
    return this.generation;
  }

  get cacheSize(): number {
    return this.cache.size;
  }

  /** Cancels any running request; the next published result belongs to a newer request. */
  cancel(): void {
    this.generation += 1;
  }

  request(requests: readonly TraceRequest[]): number {
    const generation = ++this.generation;
    const chunk = this.options.chunkSize ?? 64;
    const results = new Map<string, Vec3[]>(requests.map((r) => [r.key, new Array<Vec3>(r.times.length)]));
    const jobs: { request: TraceRequest; index: number }[] = [];
    for (const request of requests) request.times.forEach((_t, index) => jobs.push({ request, index }));
    let cursor = 0;

    const run = (): void => {
      if (generation !== this.generation) return; // stale: a newer request superseded this one
      const end = Math.min(jobs.length, cursor + chunk);
      for (; cursor < end; cursor += 1) {
        const { request, index } = jobs[cursor]!;
        const t = request.times[index]!;
        const key = `${request.samplePrefix}|${t}`;
        let value = this.cache.get(key);
        if (value) {
          // refresh LRU position
          this.cache.delete(key);
          this.cache.set(key, value);
        } else {
          value = request.compute(t);
          this.computedSamples += 1;
          this.cache.set(key, value);
          const limit = this.options.cacheLimit ?? 20_000;
          if (this.cache.size > limit) this.cache.delete(this.cache.keys().next().value as string);
        }
        results.get(request.key)![index] = value;
      }
      if (cursor < jobs.length) this.options.schedule(run);
      else this.options.onResult(results, generation);
    };
    this.options.schedule(run);
    return generation;
  }
}
