import { bodyState, eqjToEnuMatrix, eqjToEqdMatrix, nextEvent, siderealTimes } from '../adapters/astronomyEngine';
import { applyMatrix, normalizeDegrees, vectorToAngles } from '../core/coordinates/frames';
import { analemmaClockGrid, type AnalemmaRequest, type AnalemmaSample } from '../core/experiments/analemma';
import { validEventRequest, type AstroEvent, type EventRequest, type EventResult } from '../core/experiments/events';
import { validSite } from '../core/experiments/schema';
import { executeEclipse, type EclipseJob, type EclipseJobResult } from './eclipseJobs';

export type ExperimentRequest = { kind: 'events'; request: EventRequest } | { kind: 'analemma'; request: AnalemmaRequest } | EclipseJob;
export type ExperimentResult = { kind: 'events'; result: EventResult } | { kind: 'analemma'; samples: readonly AnalemmaSample[]; request: AnalemmaRequest } | EclipseJobResult;
export type JobMessage = { kind: 'progress'; fraction: number } | { kind: 'result'; value: ExperimentResult } | { kind: 'error'; message: string };

/** Runs in a module worker in production; synchronous/injectable for deterministic tests.
 * Each provider event window is at most one day, never a single unbounded polar search. */
export function executeExperiment(job: ExperimentRequest, progress: (fraction: number) => void, cancelled: () => boolean = () => false): ExperimentResult {
  if (job.kind === 'eclipses' || job.kind === 'eclipse-local') return executeEclipse(job, progress, cancelled);
  if (job.kind === 'events') {
    const r = job.request;
    if (!validEventRequest(r)) return { kind: 'events', result: { kind: 'out-of-range' } };
    const events: AstroEvent[] = [], duration = r.endUtcMs - r.startUtcMs;
    for (let start = r.startUtcMs; start < r.endUtcMs; start += 86400000) {
      if (cancelled()) return { kind: 'events', result: { kind: 'cancelled' } };
      const end = Math.min(r.endUtcMs, start + 86400000);
      let cursor = start;
      while (cursor < end) {
        const event = nextEvent({ ...r, startUtcMs: cursor, endUtcMs: end });
        if (!event) break;
        events.push(event); cursor = event.utcMs + 1000;
      }
      progress((end - r.startUtcMs) / duration);
    }
    return { kind: 'events', result: events.length ? { kind: 'found', events } : { kind: 'no-event', events: [] } };
  }
  const r = job.request;
  if (!validSite(r.site)) throw new RangeError('invalid analemma site');
  const grid = analemmaClockGrid(r), samples: AnalemmaSample[] = [];
  for (const [i, clock] of grid.entries()) {
    if (cancelled()) throw new Error('cancelled');
    let values: Pick<AnalemmaSample, 'azimuthDeg' | 'altitudeDeg' | 'hourAngleDeg' | 'declinationDeg'> = { azimuthDeg: null, altitudeDeg: null, hourAngleDeg: null, declinationDeg: null };
    if (clock.utcMs !== null) {
      const sun = bodyState('sun', 'topocentric', clock.utcMs, r.site).direction;
      const horizontal = vectorToAngles('horizontal', applyMatrix(eqjToEnuMatrix(clock.utcMs, r.site), sun));
      const equatorial = vectorToAngles('equatorial', applyMatrix(eqjToEqdMatrix(clock.utcMs), sun));
      const ha = equatorial.lonDeg === undefined ? null : normalizeDegrees(siderealTimes(clock.utcMs, r.site.longitudeDeg).lastHours * 15 - equatorial.lonDeg + 180) - 180;
      values = { azimuthDeg: horizontal.lonDeg ?? null, altitudeDeg: horizontal.latDeg, hourAngleDeg: ha, declinationDeg: equatorial.latDeg };
    }
    samples.push({ ...clock, ...values });
    if (i % 8 === 0 || i === grid.length - 1) progress((i + 1) / grid.length);
  }
  return { kind: 'analemma', request: r, samples };
}
