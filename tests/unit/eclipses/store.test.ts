import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useEclipseStore, siteKey } from '../../../src/state/eclipseStore';
import { firstEclipse, localEclipse } from '../../../src/adapters/astronomyEngine';
import { useObserverStore } from '../../../src/state/observerStore';
import { useLabStore } from '../../../src/state/labStore';
import { useEphemerisStore } from '../../../src/state/ephemerisStore';
import { bodyRenderModel } from '../../../src/ui/sceneModels';
import { PRESETS, usePresetStore } from '../../../src/state/presetStore';
import type { ExperimentRequest, JobMessage } from '../../../src/state/experimentJobs';
import type { JobWorker } from '../../../src/state/experimentService';
const workers: FakeWorker[] = [];
class FakeWorker implements JobWorker {
  onmessage: JobWorker['onmessage'] = null; onerror: JobWorker['onerror'] = null; terminated = false; request: ExperimentRequest | null = null;
  constructor() { workers.push(this); }
  terminate() { this.terminated = true; }
  postMessage(r: ExperimentRequest) { this.request = r; }
  reply(message: JobMessage) { this.onmessage?.({ data: message } as MessageEvent<JobMessage>); }
}
beforeEach(()=>{ vi.useFakeTimers(); vi.stubGlobal('Worker',FakeWorker); workers.length=0; useEclipseStore.getState().clear(); usePresetStore.setState(usePresetStore.getInitialState()); });
afterEach(()=>{ useEclipseStore.getState().clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const event=firstEclipse('solar',Date.UTC(2024,3,1));
it('changing site cancels real work and prevents old maximum annotations while new site computes',()=>{
  useObserverStore.getState().setSite({latitudeDeg:25.28667,longitudeDeg:-104.13833,heightM:0}); useEclipseStore.getState().select(event,false);
  const old=workers.at(-1)!, site=useObserverStore.getState().site, value=localEclipse(event,site);
  old.reply({kind:'result',value:{kind:'eclipse-local',value}}); expect(useEclipseStore.getState().local?.kind).toBe('total');
  useObserverStore.getState().setSite({latitudeDeg:40.71667,longitudeDeg:-74.01667,heightM:0});
  expect(old.terminated).toBe(true); expect(useEclipseStore.getState().local).toBeNull();
  old.reply({kind:'result',value:{kind:'eclipse-local',value}}); expect(useEclipseStore.getState().local).toBeNull();
  const fresh=localEclipse(event,useObserverStore.getState().site); workers.at(-1)!.reply({kind:'result',value:{kind:'eclipse-local',value:fresh}});
  expect(useEclipseStore.getState().local?.kind).toBe('partial'); expect(siteKey(fresh.site)).toBe(siteKey(useObserverStore.getState().site));
});
it('cancel and 30-second timeout hard-terminate both jobs, separately from no-event',()=>{
  useEclipseStore.getState().search({type:'solar',startUtcMs:Date.UTC(2024,0,1),endUtcMs:Date.UTC(2025,0,1)});
  const w=workers.at(-1)!; vi.advanceTimersByTime(30000); expect(w.terminated).toBe(true); expect(useEclipseStore.getState().error).toBe('calculation-time-limit');
  useEclipseStore.getState().select(event,false); const local=workers.at(-1)!; useEclipseStore.getState().cancel(); expect(local.terminated).toBe(true); expect(useEclipseStore.getState().localStatus).toBe('cancelled');
});
it('preset recovery includes selected eclipse/request/zoom and recalculates local metadata without changing restored UTC',()=>{
  useLabStore.getState().setStageView('eclipses'); useObserverStore.getState().setUtcMs(event.peakUtcMs+30000); const originalUtc=useObserverStore.getState().utcMs;
  useEclipseStore.getState().select(event,false); useEclipseStore.getState().setZoom(3);
  expect(usePresetStore.getState().load(PRESETS.find(p=>p.id==='octant'))).toBe(true); expect(useEclipseStore.getState().selected).toBeNull();
  usePresetStore.getState().restore(); expect(useEclipseStore.getState().selected).toEqual(event); expect(useEclipseStore.getState().zoom).toBe(3);
  expect(useObserverStore.getState().utcMs).toBe(originalUtc); expect(useLabStore.getState().stageView).toBe('experiments'); expect(useLabStore.getState().pendingExperimentLab).toBe('eclipses'); expect(useEclipseStore.getState().localStatus).toBe('running');
});
it('simultaneous sphere uses same topocentric geometric product even if ordinary-view origin/refraction preferences differ',()=>{
  useLabStore.setState({stageView:'eclipses',display:{...useLabStore.getState().display,showSun:true,showMoon:true}}); useEphemerisStore.setState({origin:'geocentric',refraction:true});
  const model=bodyRenderModel(key=>key); expect(model.bodies[0]?.direction).toEqual(useObserverStore.getState().bodies.sun.topocentric.direction);
  expect(model.bodies[1]?.angularRadius).toBe(useObserverStore.getState().bodies.moon.topocentric.angularRadiusRad);
  expect(useEphemerisStore.getState().origin).toBe('geocentric'); expect(useEphemerisStore.getState().refraction).toBe(true);
});
