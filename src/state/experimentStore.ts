import { create } from 'zustand';
import type { AnalemmaRequest } from '../core/experiments/analemma';
import type { EventRequest } from '../core/experiments/events';
import { ExperimentService } from './experimentService';
import type { ExperimentRequest, ExperimentResult } from './experimentJobs';
interface ExperimentState {
  status: 'idle' | 'running' | 'done' | 'cancelled' | 'error'; progress: number;
  input: ExperimentRequest | null; result: ExperimentResult | null; error: string | null;
  search(request: EventRequest): void; sample(request: AnalemmaRequest): void; cancel(): void;
}
export const useExperimentStore = create<ExperimentState>()((set) => ({
  status: 'idle', progress: 0, input: null, result: null, error: null,
  search: request => start({ kind: 'events', request }),
  sample: request => start({ kind: 'analemma', request }),
  cancel: () => { service.cancel(); set({ status: 'cancelled', result: null, error: null }); },
}));
const service = new ExperimentService(
  () => new Worker(new URL('./experiment.worker.ts', import.meta.url), { type: 'module' }),
  message => {
    if (message.kind === 'progress') useExperimentStore.setState({ progress: message.fraction });
    else if (message.kind === 'error') useExperimentStore.setState({ status: 'error', error: message.message });
    else useExperimentStore.setState({ status: 'done', progress: 1, result: message.value });
  },
);
function start(input: ExperimentRequest): void {
  useExperimentStore.setState({ status: 'running', progress: 0, input: structuredClone(input), result: null, error: null });
  service.request(structuredClone(input));
}
