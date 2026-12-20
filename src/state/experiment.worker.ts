import { executeExperiment, type ExperimentRequest, type JobMessage } from './experimentJobs';
const reply = (message: JobMessage): void => self.postMessage(message);
self.onmessage = (event: MessageEvent<ExperimentRequest>) => {
  try {
    const value = executeExperiment(event.data, fraction => reply({ kind: 'progress', fraction }));
    reply({ kind: 'result', value });
  } catch (error) { reply({ kind: 'error', message: error instanceof Error ? error.message : String(error) }); }
};
