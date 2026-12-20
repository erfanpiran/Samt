import { describe, expect, it, beforeEach } from 'vitest';
import refs from '../fixtures/satellite-references.json';
import { createObserverFrames } from '../../src/adapters/astronomyEngine';
import { ecefToTopocentric, geocentricPosition, satelliteDisplayDirection, satelliteObservation, temeAtMinutes, temeToEcefKm, validatedOrbit } from '../../src/adapters/satellites';
import { applyMatrix } from '../../src/core/coordinates/frames';
import { classicalPosition, derivedOrbit, eccentricFromMean, fromAltitudes, meanFromTrue, parseUtc, trueFromEccentric, validateClassical, type ClassicalElements } from '../../src/core/satellites/orbit';
import { findPasses } from '../../src/core/satellites/passes';
import { parseOmm, parseTle, sourceAge, tleChecksum } from '../../src/core/satellites/source';
import { useSatelliteStore } from '../../src/state/satelliteStore';
import { satelliteRenderModel, satelliteTrackError } from '../../src/ui/satelliteRenderModel';
import { useObserverStore } from '../../src/state/observerStore';
import { en } from '../../src/ui/i18n/messages';

const tle = refs.published[0]!.lines.join('\n');
const orbit: ClassicalElements = { kind: 'classical', aKm:10000, e:.3, iDeg:60, raanDeg:0, omegaDeg:0, anomalyKind:'mean', anomalyDeg:0, epochUtcMs:Date.UTC(2000,0,1) };
function closeVec(actual: readonly number[], expected: readonly number[], tolerance: number) { actual.forEach((v,i) => expect(Math.abs(v - expected[i]!)).toBeLessThan(tolerance)); }
function checksum(line: string): string { const sum = [...line.slice(0,68)].reduce((s,c) => s + (/\d/.test(c) ? Number(c) : c === '-' ? 1 : 0), 0); return line.slice(0,68) + sum % 10; }

describe('classical orbit validation and independent Cartesian integration', () => {
  it.each([
    ['missing epoch', {epochUtcMs:NaN}, 'epoch'], ['hyperbolic', {e:1.1}, 'eccentricity'], ['negative eccentricity', {e:-.1}, 'eccentricity'], ['negative axis', {aKm:-1}, 'axis'],
    ['intersects Earth', {aKm:7000}, 'earth'], ['circular', {e:0}, 'circular'], ['nearly circular', {e:1e-8}, 'circular'], ['equatorial', {iDeg:0}, 'equatorial'], ['retrograde equatorial', {iDeg:180}, 'equatorial'], ['nearly equatorial', {iDeg:1e-7}, 'equatorial'], ['RAAN range', {raanDeg:360}, 'angles'], ['anomaly range', {anomalyDeg:-1}, 'angles'], ['NaN', {omegaDeg:NaN}, 'finite'],
  ])('rejects %s', (_label, change, error) => { expect(() => validateClassical({...orbit,...change})).toThrow(error); });
  it('requires explicit calendar-valid UTC, including leap day and leap-second rejection', () => {
    for (const bad of ['', '2026-01-01', '2026-01-01T00:00:00', '2026-02-30T00:00:00Z', '2026-01-01T00:00:60Z']) expect(() => parseUtc(bad)).toThrow('epoch');
    expect(parseUtc('2024-02-29T12:34:56Z')).toBe(Date.UTC(2024,1,29,12,34,56));
  });
  it('converts mutually exclusive perigee/apogee input with documented radius convention', () => {
    expect(fromAltitudes(621.863,6621.863)).toEqual({aKm:10000,e:.3});
    for (const pair of [[-1,500],[500,400],[NaN,600]]) expect(() => fromAltitudes(pair[0]!,pair[1]!)).toThrow('altitudes');
    const d = derivedOrbit(orbit);
    expect(d.perigeeRadiusKm).toBe(7000); expect(d.apogeeRadiusKm).toBe(13000);
    expect(d.periodS).toBeCloseTo(9952.014050491189,7); // independent SciPy fixture / analytic two-body period
  });
  it('matches DOP853 Cartesian integration at quarter/half/full orbit (1 mm, UTC-double quantization)', () => {
    refs.classical.samples.forEach(s => closeVec(classicalPosition(orbit, orbit.epochUtcMs+s.seconds*1000),s.positionKm,1e-6));
  });
  it('distinguishes mean/true anomaly and solves the high-eccentricity branch', () => {
    // e=1/2, E=90°: ν=120°, M=90°−0.5 rad. Exact geometric identity.
    expect(meanFromTrue(2*Math.PI/3,.5)).toBeCloseTo(1.0707963267948966,13);
    expect(eccentricFromMean(1.0707963267948966,.5)).toBeCloseTo(Math.PI/2,13);
    expect(trueFromEccentric(Math.PI/2,.5)).toBeCloseTo(2*Math.PI/3,13);
    expect(eccentricFromMean(0,.999999)).toBeLessThan(1e-12);
    expect(eccentricFromMean(Math.PI,.999999)).toBeCloseTo(Math.PI,13);
    const a = {...orbit, e:.5,aKm:16000, anomalyKind:'true' as const,anomalyDeg:120};
    const b = {...a,anomalyKind:'mean' as const,anomalyDeg:61.35211024345884};
    closeVec(classicalPosition(a,orbit.epochUtcMs),classicalPosition(b,orbit.epochUtcMs),1e-8);
  });
  it('nonzero node/perigee rotations put the ascending/descending nodes on opposite equatorial directions', () => {
    // Polar orbit, ascending node at +Y, perigee 90° past it at +Z; geometric cardinal reference.
    const polar={...orbit,iDeg:90,raanDeg:90,omegaDeg:90,anomalyKind:'true' as const};
    closeVec(classicalPosition({...polar,anomalyDeg:0},orbit.epochUtcMs),[0,0,7000],1e-9);
    closeVec(classicalPosition({...polar,anomalyDeg:270},orbit.epochUtcMs),[0,9100,0],1e-9);
    closeVec(classicalPosition({...polar,anomalyDeg:90},orbit.epochUtcMs),[0,-9100,0],1e-9);
  });
});

describe('TLE and restricted OMM GP profile', () => {
  it('parses fixed columns, optional name, epoch, units and keeps source distinct', () => {
    const source = parseTle(`VANGUARD\r\n${tle.replace(/\n/g,'\r\n')}`);
    expect(source.kind).toBe('tle'); expect(source.catalogId).toBe('00005'); expect(source.e).toBe(.1859667); expect(source.meanMotionRevDay).toBe(10.82419157);
    expect(new Date(source.epochUtcMs).toISOString()).toBe('2000-06-27T18:50:19.733Z');
  });
  it('checks length, checksum, all numeric columns, catalog identity and impossible epoch', () => {
    const [a,b] = refs.published[0]!.lines;
    expect(tleChecksum(a!)).toBe(true);
    expect(() => parseTle(tle.slice(0,-1)+'0')).toThrow('checksum');
    expect(() => parseTle(`${a}\n${b!.slice(0,40)}`)).toThrow('tleFormat');
    expect(() => parseTle(`${a}\n${checksum(b!.slice(0,2)+'00006'+b!.slice(7))}`)).toThrow('catalog');
    expect(() => parseTle(`${checksum(a!.slice(0,20)+'999.00000000'+a!.slice(32))}\n${b}`)).toThrow('epoch');
    expect(() => parseTle(`${a}\n${checksum(b!.slice(0,26)+'9999999'+b!.slice(33))}`)).not.toThrow(); // e<1 valid mean element (propagator may reject)
    expect(() => parseTle(`${checksum(a!.slice(0,54)+'xxxxx'+a!.slice(59))}\n${b}`)).toThrow('tleFormat');
  });
  const vanguard = { NORAD_CAT_ID:5, EPOCH:'2000-06-27T18:50:19.733568', INCLINATION:34.2682, RA_OF_ASC_NODE:348.7242, ECCENTRICITY:.1859667, ARG_OF_PERICENTER:331.7664, MEAN_ANOMALY:19.3264, MEAN_MOTION:10.82419157, BSTAR:.000028098, MEAN_MOTION_DOT:.00000023, MEAN_MOTION_DDOT:0 };
  it('OMM equivalent mean elements match TLE at equal minutes from epoch (0.1 mm)', () => {
    const omm = parseOmm(JSON.stringify(vanguard));
    closeVec(temeAtMinutes(omm,360),temeAtMinutes(parseTle(tle),360),1e-7);
    expect(parseOmm(JSON.stringify([vanguard])).catalogId).toBe('5');
  });
  it.each([{REF_FRAME:'J2000'},{TIME_SYSTEM:'TAI'},{CENTER_NAME:'MARS'},{MEAN_ELEMENT_THEORY:'KEPLER'},{CCSDS_OMM_VERS:'2.0'},{REF_FRAME_EPOCH:'2000-01-01T12:00:00Z'},{EPHEMERIS_TYPE:4}])('rejects unsupported OMM %j', change => { expect(() => parseOmm(JSON.stringify({...vanguard,...change}))).toThrow('unsupported'); });
  it('rejects missing epoch/required source values and multiple records', () => {
    expect(() => parseOmm(JSON.stringify({...vanguard,EPOCH:undefined}))).toThrow('epoch');
    expect(() => parseOmm(JSON.stringify({...vanguard,BSTAR:''}))).toThrow('omm');
    expect(() => parseOmm(JSON.stringify({...vanguard,ECCENTRICITY:1}))).toThrow('eccentricity');
    expect(() => parseOmm(JSON.stringify([vanguard,vanguard]))).toThrow('omm');
  });
  it('reparses at trust boundary and never edits parsed TLE mean elements', () => {
    const source = parseTle(tle);
    expect(validatedOrbit({...source,e:.99})).toEqual(source);
  });
  it('age warning uses selected UTC, works backward, and is explicitly heuristic', () => {
    expect(sourceAge(0,15*86400000)).toEqual({days:15,stale:true,future:false});
    expect(sourceAge(0,-15*86400000)).toEqual({days:-15,stale:true,future:true});
    expect(sourceAge(0,14*86400000).stale).toBe(false);
  });
});

describe('independent Vallado / Skyfield frame, observer and pass verification', () => {
  for (const testCase of refs.published) it(`Vallado ${testCase.catalog}, near/deep-space TEME vectors, 0.02 mm`, () => {
    const source = parseTle(testCase.lines.join('\n'));
    testCase.vectors.forEach(v => closeVec(temeAtMinutes(source,v.minutes),v.temeKm,2e-8));
  });
  it('TEME→PEF/ECEF matches independent Skyfield gmst1982 (1 m)', () => {
    refs.observations.forEach(v => closeVec(temeToEcefKm(v.temeKm as [number,number,number],v.utcMs),v.ecefKm,.001));
  });
  it('topocentric geometric Az/El/range matches Skyfield at Tehran, Cape Town and pole', () => {
    const source = parseTle(tle);
    refs.observations.forEach(v => {
      const actual = satelliteObservation(source,v.utcMs,v.site);
      expect(Math.abs(actual.azimuthDeg!-v.azimuthDeg)).toBeLessThan(.0001);
      expect(Math.abs(actual.elevationDeg-v.elevationDeg)).toBeLessThan(.0001);
      expect(Math.abs(actual.rangeKm-v.rangeKm)).toBeLessThan(.01); // Date truncates sub-ms source fixtures
    });
  });
  it('Earth-fixed cardinal directions and zenith, without inertial-frame identification', () => {
    closeVec(ecefToTopocentric([6378.1366,1,0],{latitudeDeg:0,longitudeDeg:0,heightM:0}),[1,0,0],1e-9);
    closeVec(ecefToTopocentric([6378.1366,0,1],{latitudeDeg:0,longitudeDeg:0,heightM:0}),[0,1,0],1e-9);
    const frames = createObserverFrames(Date.UTC(2000,0,1),{latitudeDeg:35,longitudeDeg:51,heightM:0});
    closeVec(applyMatrix(frames.eqjToHorizontal,satelliteDisplayDirection([0,0,1],frames)),[0,0,1],1e-12);
  });
  it('updates with observer/time for both models, without touching input elements', () => {
    for (const model of [orbit,parseTle(tle)]) {
      const snapshot=JSON.stringify(model), site={latitudeDeg:0,longitudeDeg:0,heightM:0};
      const a=satelliteObservation(model,model.epochUtcMs,site);
      expect(satelliteObservation(model,model.epochUtcMs+60000,site).azimuthDeg).not.toBe(a.azimuthDeg);
      expect(satelliteObservation(model,model.epochUtcMs,{...site,longitudeDeg:90}).elevationDeg).not.toBe(a.elevationDeg);
      expect(JSON.stringify(model)).toBe(snapshot);
    }
  });
  it('24 h pass contacts, maxima and count match independent Skyfield + SciPy', () => {
    const reference=refs.passSearch, source=parseTle(reference.lines.join('\n'));
    const result=findPasses(t => satelliteObservation(source,t,reference.site).elevationDeg,reference.startUtcMs);
    const complete=result.passes.filter(p=>p.riseUtcMs!==null && p.setUtcMs!==null);
    expect(complete).toHaveLength(reference.passes.length);
    complete.forEach((p,i)=> {
      const r=reference.passes[i]!;
      expect(Math.abs(p.riseUtcMs!-r.riseUtcMs)).toBeLessThan(200);
      expect(Math.abs(p.setUtcMs!-r.setUtcMs)).toBeLessThan(200);
      expect(Math.abs(p.peakUtcMs-r.peakUtcMs)).toBeLessThan(500);
      expect(Math.abs(p.maxElevationDeg-r.maxElevationDeg)).toBeLessThan(.001);
    });
  });
  it('reports no pass and clipped ongoing intervals without invented contacts', () => {
    expect(findPasses(()=>-10,0,100).passes).toEqual([]);
    expect(findPasses(()=>30,0,100).passes[0]).toMatchObject({riseUtcMs:null,setUtcMs:null,maxElevationDeg:30});
    const clipped=findPasses(t=>10-t/1000,0,100).passes[0]!;
    expect(clipped.riseUtcMs).toBeNull(); expect(clipped.setUtcMs).toBeCloseTo(10000,-2);
  });
  it('rejects failed/decayed propagation rather than showing invalid coordinates', () => {
    // Vallado verification case 28872, MINOTAUR R/B, decayed within 50 min.
    const decayed = parseTle('1 28872U 05037B   05333.02012661  .25992681  00000-0  24476-3 0  1534\n2 28872  96.4736 157.9986 0303955 244.0492 110.6523 16.46015938 10708');
    expect(()=>geocentricPosition(decayed,decayed.epochUtcMs)).not.toThrow();
    expect(()=>geocentricPosition(decayed,decayed.epochUtcMs+3600000)).toThrow('propagation');
    expect(()=>geocentricPosition(decayed,NaN)).toThrow('epoch');
  });
  it('deep-space cache supports nonmonotonic time requests without changing results', () => {
    const source=parseTle(refs.published[1]!.lines.join('\n'));
    const first=temeAtMinutes(source,-5000);
    temeAtMinutes(source,6000); temeAtMinutes(source,-10000);
    closeVec(temeAtMinutes(source,-5000),first,1e-10);
  });
});

describe('satellite display state is isolated from scientific construction', () => {
  beforeEach(()=>useSatelliteStore.setState({satellites:[],selectedId:null,enabled:false,showTrack:false}));
  const t = (key:keyof typeof en) => en[key];
  it('defaults empty; add/edit/select/hide/disable/remove preserve original observer and orbit', () => {
    const observer=useObserverStore.getState(), actions=useSatelliteStore.getState();
    expect(satelliteRenderModel(t).points).toEqual([]);
    const id=actions.save('test',orbit);
    expect(satelliteRenderModel(t).points).toHaveLength(1);
    actions.toggleVisible(id); expect(satelliteRenderModel(t).points).toHaveLength(0);
    actions.toggleVisible(id); actions.setEnabled(false); expect(satelliteRenderModel(t).points).toHaveLength(0);
    actions.save('edited',{...orbit,raanDeg:30},id);
    expect(useSatelliteStore.getState().satellites).toHaveLength(1);
    expect(useObserverStore.getState()).toBe(observer);
    actions.remove(id); expect(useSatelliteStore.getState().selectedId).toBeNull();
  });
  it('does not mutate existing state on invalid save or empty name', () => {
    const actions=useSatelliteStore.getState();
    expect(()=>actions.save('x',{...orbit,e:0})).toThrow('circular');
    expect(()=>actions.save('',orbit)).toThrow('limit');
    expect(useSatelliteStore.getState().satellites).toHaveLength(0);
  });
  it('edit retains hidden/disabled flags, and a future track failure has explicit diagnostics', () => {
    const actions=useSatelliteStore.getState(), observer=useObserverStore.getState();
    const id=actions.save('near limit',{...orbit,epochUtcMs:Date.UTC(2100,11,31)});
    actions.toggleVisible(id); actions.setEnabled(false); actions.save('renamed',orbit,id);
    expect(useSatelliteStore.getState().enabled).toBe(false);
    expect(useSatelliteStore.getState().satellites[0]!.visible).toBe(false);
    try {
      useObserverStore.getState().setUtcMs(Date.UTC(2100,11,31,23,59,30));
      actions.toggleVisible(id); actions.setEnabled(true); actions.setShowTrack(true);
      expect(satelliteRenderModel(t).points).toHaveLength(1);
      expect(satelliteRenderModel(t).polylines).toHaveLength(0);
      expect(satelliteTrackError(t)).toBe('epoch');
    } finally { useObserverStore.setState(observer); }
  });
});
