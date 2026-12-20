import { applyMatrix } from '../core/coordinates/frames';
import { dailyTimes, shadowSamples, type CivilDay, type DailyShadowTrace } from '../core/gnomon/dailyTrace';
import { bodyState, eqjToEnuMatrix, solarNoons, type ObserverSite } from '../adapters/astronomyEngine';
import { TraceService } from './traceService';

/** Reuse the P05 generation-token scheduler and bounded cache. One instance per mounted gnomon workspace. */
export class GnomonTraceService {
  private pending: { day: CivilDay; site: ObserverSite; heightM: number } | null = null;
  private readonly sampler: TraceService;

  constructor(onResult: (trace: DailyShadowTrace) => void, schedule: (task: () => void) => void = (task) => { setTimeout(task, 0); }, onError: (error: unknown) => void = (error) => { throw error; }) {
    this.sampler = new TraceService({
      schedule: (task) => schedule(() => { try { task(); } catch (error) { this.cancel(); onError(error); } }),
      chunkSize: 32,
      onResult: (results) => {
        const p = this.pending;
        const directions = results.get('sun');
        if (!p || !directions) return;
        onResult({
          schema: 'sal.gnomon-trace.v1', day: p.day, site: { ...p.site }, heightM: p.heightM,
          stepMs: 300_000, model: 'topocentric-sun-centre-geometric-parallel-rays',
          solarNoonUtcMs: solarNoons(p.day.startUtcMs, p.day.endUtcMs, p.site),
          samples: shadowSamples(dailyTimes(p.day), directions, p.heightM),
        });
      },
    });
  }

  request(day: CivilDay, site: ObserverSite, heightM: number): void {
    this.pending = { day, site: { ...site }, heightM };
    this.sampler.request([{
      key: 'sun', times: dailyTimes(day), samplePrefix: `gnomon|${site.latitudeDeg}|${site.longitudeDeg}|${site.heightM}`,
      compute: (utcMs) => applyMatrix(eqjToEnuMatrix(utcMs, site), bodyState('sun', 'topocentric', utcMs, site).direction),
    }]);
  }

  cancel(): void { this.pending = null; this.sampler.cancel(); }
}
