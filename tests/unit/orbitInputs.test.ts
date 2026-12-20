import { expect, it } from 'vitest';
import { ALTITUDE_RADIUS_KM, classicalAnomalies, classicalPosition, derivedOrbit, fromAltitudes, fromCenterDistances, validateClassical, type ClassicalElements } from '../../src/core/satellites/orbit';
import { satelliteObservation } from '../../src/adapters/satellites';
import { useSatelliteStore } from '../../src/state/satelliteStore';
import { satelliteRenderModel } from '../../src/ui/satelliteRenderModel';
import { en } from '../../src/ui/i18n/messages';
import type { Translate } from '../../src/ui/i18n/useI18n';
const orbit:ClassicalElements={kind:'classical',aKm:10000,e:.2,iDeg:45,raanDeg:30,omegaDeg:40,epochUtcMs:Date.UTC(2026,0,1),anomalyKind:'true',anomalyDeg:120};
it('centre distances and reference-radius heights give the same ellipse, never the same raw distances',()=>{
  const a=fromCenterDistances(7000,11000), b=fromAltitudes(7000-ALTITUDE_RADIUS_KM,11000-ALTITUDE_RADIUS_KM);
  expect(a).toEqual(b); expect(a.aKm).toBe(9000);expect(a.e).toBeCloseTo(2/9,14);
  expect(()=>fromCenterDistances(500,1000)).toThrow(); expect(()=>fromCenterDistances(8000,7000)).toThrow();
  expect(()=>fromCenterDistances(NaN,10000)).toThrow();
  expect(fromCenterDistances(7000,7000).e).toBe(0);
  expect(()=>validateClassical({...orbit,...fromCenterDistances(7000,7000)})).toThrow('circular');
});
it('true, eccentric and mean epoch anomalies produce the same Cartesian propagation',()=>{
  const a=classicalAnomalies(orbit,orbit.epochUtcMs);
  for(const [kind,value] of [['true',a.true],['eccentric',a.eccentric],['mean',a.mean]] as const) {
    const o={...orbit,anomalyKind:kind,anomalyDeg:value*180/Math.PI};validateClassical(o);
    for(const dt of [0,1200,derivedOrbit(orbit).periodS]) {
      const expected=classicalPosition(orbit,orbit.epochUtcMs+dt*1000), actual=classicalPosition(o,orbit.epochUtcMs+dt*1000);
      actual.forEach((v,i)=>expect(v).toBeCloseTo(expected[i]!,7));
    }
  }
});
it('propagation kernel reduces to the analytic circular equatorial case; singular classical input remains explicitly rejected',()=>{
  const o={...orbit,e:0,iDeg:0,raanDeg:0,omegaDeg:0,anomalyKind:'true' as const,anomalyDeg:0};
  expect(()=>validateClassical(o)).toThrow('circular');
  const atEpoch=classicalPosition(o,o.epochUtcMs), quarter=classicalPosition(o,o.epochUtcMs+derivedOrbit(o).periodS*250);
  atEpoch.forEach((v,i)=>expect(v).toBeCloseTo([10000,0,0][i]!,7));
  quarter.forEach((v,i)=>expect(v).toBeCloseTo([0,10000,0][i]!,5));
});
it('radius/altitude are geocentric while range and the rendered direction include observer parallax',()=>{
  const p=classicalPosition(orbit,orbit.epochUtcMs);
  const obs=satelliteObservation(orbit,orbit.epochUtcMs,{latitudeDeg:35,longitudeDeg:51,heightM:1000});
  expect(obs.geocentricRadiusKm).toBeCloseTo(Math.hypot(...p),10);
  expect(obs.referenceAltitudeKm).toBeCloseTo(Math.hypot(...p)-ALTITUDE_RADIUS_KM,10);
  expect(Math.abs(obs.rangeKm-obs.geocentricRadiusKm)).toBeGreaterThan(100);
});
it('marker and projected track visibility are independent and never add construction objects',()=>{
  useSatelliteStore.setState({satellites:[],selectedId:null,enabled:false,showTrack:false});
  const s=useSatelliteStore.getState(), id=s.save('Track test',orbit);
  const t:Translate=key=>en[key];
  s.setShowTrack(true);s.toggleVisible(id);
  expect(satelliteRenderModel(t).points).toHaveLength(0);expect(satelliteRenderModel(t).polylines.length).toBeGreaterThan(0);
  s.setShowTrack(false);expect(satelliteRenderModel(t).polylines).toHaveLength(0);
  s.toggleVisible(id);expect(satelliteRenderModel(t).points).toHaveLength(1);
});
