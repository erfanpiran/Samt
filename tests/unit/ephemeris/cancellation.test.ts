import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLabStore } from '../../../src/state/labStore';
import { refreshTraces, traceService, useEphemerisStore } from '../../../src/state/ephemerisStore';
import { DEFAULT_DISPLAY_OPTIONS } from '../../../src/shared/viewTypes';

beforeEach(()=>{
  vi.useFakeTimers();
  useLabStore.setState({display:{...DEFAULT_DISPLAY_OPTIONS,showBodyTraces:false}});
  useEphemerisStore.setState({traceSpan:'day',traces:{},tracePending:false});
  useLabStore.getState().toggleDisplay('showBodyTraces');
  expect(useEphemerisStore.getState().tracePending).toBe(true);
  expect(useEphemerisStore.getState().traces).toEqual({});
});
afterEach(()=>{traceService.cancel();vi.clearAllTimers();vi.useRealTimers();});

it('rebuilds cleared derived traces for the same inputs after project hydration',()=>{
  vi.runAllTimers();
  const before=useEphemerisStore.getState().traces;
  expect(Object.keys(before)).toHaveLength(2);
  useEphemerisStore.setState({traces:{}}); // Project load deliberately clears derived data.
  refreshTraces();vi.runAllTimers();
  expect(useEphemerisStore.getState().traces).toEqual(before);
});

it.each(['traces','span','bodies'] as const)('cancel before the first sample through %s clears busy state and can restart',mode=>{
  if(mode==='traces')useLabStore.getState().toggleDisplay('showBodyTraces');
  else if(mode==='span')useEphemerisStore.getState().setTraceSpan('off');
  else useLabStore.setState({display:{...useLabStore.getState().display,showSun:false,showMoon:false}});
  // Project export waits on this flag: a cancelled job must not leave it stuck forever.
  expect(useEphemerisStore.getState().tracePending).toBe(false);
  vi.runAllTimers();expect(useEphemerisStore.getState().traces).toEqual({});
  useEphemerisStore.getState().setTraceSpan('day');
  useLabStore.setState({display:{...DEFAULT_DISPLAY_OPTIONS}});
  vi.runAllTimers();
  expect(useEphemerisStore.getState().tracePending).toBe(false);
  expect(Object.keys(useEphemerisStore.getState().traces).sort()).toEqual(['moon','sun']);
});
