import { firstEclipse, localEclipse } from '../adapters/astronomyEngine';
import { validEclipseSearch, type EclipseOccurrence, type EclipseSearchRequest, type EclipseSearchResult, type LocalEclipse } from '../core/eclipses/model';
import type { Site } from '../core/experiments/schema';
export type EclipseJob = { kind: 'eclipses'; request: EclipseSearchRequest } | { kind: 'eclipse-local'; event: EclipseOccurrence; site: Site };
export type EclipseJobResult = { kind: 'eclipses'; result: EclipseSearchResult; request: EclipseSearchRequest } | { kind: 'eclipse-local'; value: LocalEclipse };
export function executeEclipse(job: EclipseJob, progress: (fraction: number) => void, cancelled: () => boolean): EclipseJobResult {
  if (job.kind === 'eclipse-local') { progress(.1); const value = localEclipse(job.event, job.site); progress(1); return { kind: 'eclipse-local', value }; }
  const r = job.request;
  if (!validEclipseSearch(r)) return { kind: 'eclipses', request: r, result: { kind: 'out-of-range' } };
  const events: EclipseOccurrence[] = [];
  // The provider's search APIs have no end argument. Bound published peaks to the request,
  // at most 8 calls in <=366 days, and run only in the hard-cancellable worker.
  let cursor = r.startUtcMs;
  for (let count = 0; count < 8 && cursor < r.endUtcMs; count++) {
    if (cancelled()) return { kind: 'eclipses', request: r, result: { kind: 'cancelled' } };
    const event = firstEclipse(r.type, cursor);
    if (event.peakUtcMs >= r.endUtcMs) break;
    if (event.peakUtcMs < cursor) throw new RangeError('eclipse search did not advance');
    events.push(event); cursor = event.peakUtcMs + 10 * 86400000;
    progress(Math.min(1, (event.peakUtcMs - r.startUtcMs) / (r.endUtcMs - r.startUtcMs)));
  }
  progress(1);
  return { kind: 'eclipses', request: r, result: events.length ? { kind: 'found', events } : { kind: 'no-event' } };
}
