import type { ExperimentRequest, JobMessage } from './experimentJobs';
export interface JobWorker {
  onmessage: ((event: MessageEvent<JobMessage>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(request: ExperimentRequest): void;
  terminate(): void;
}
/** Hard cancellation terminates actual CPU work, not just publication. New generation also rejects queued replies. */
export class ExperimentService {
  private worker: JobWorker | null = null;
  private generation = 0;
  constructor(private readonly factory: () => JobWorker, private readonly publish: (message: JobMessage) => void) {}
  cancel(): void { this.generation += 1; this.worker?.terminate(); this.worker = null; }
  request(request: ExperimentRequest): void {
    this.cancel(); const generation = this.generation;
    try {
      const worker = this.factory(); this.worker = worker;
      worker.onmessage = event => {
        if (generation !== this.generation) return;
        if (event.data.kind !== 'progress') { this.generation += 1; worker.terminate(); this.worker = null; }
        this.publish(event.data);
      };
      worker.onerror = event => { if (generation === this.generation) { this.cancel(); this.publish({ kind: 'error', message: event.message || 'worker failed' }); } };
      worker.postMessage(request);
    } catch (error) { this.cancel(); this.publish({ kind: 'error', message: error instanceof Error ? error.message : String(error) }); }
  }
}
