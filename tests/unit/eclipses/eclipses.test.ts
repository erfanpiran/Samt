import { describe, expect, it } from 'vitest';
import references from '../../fixtures/p10-eclipse-references.json';
import { firstEclipse, localEclipse, bodyStates, providerDeltaTSeconds } from '../../../src/adapters/astronomyEngine';
import { angularDisk, shadowSection } from '../../../src/core/eclipses/geometry';
import { normalizeKnownNonZero } from '../../../src/core/geometry/vector';
import { executeEclipse } from '../../../src/state/eclipseJobs';
import { eclipseSnapshot } from '../../../src/state/eclipseSnapshot';
const solar = firstEclipse('solar', Date.UTC(2024, 3, 1)), lunar = firstEclipse('lunar', Date.UTC(2025, 2, 1));

describe('independent NASA inputs and explicit time conversion', () => {
  it.each([['solar', references.solar, solar], ['lunar', references.lunar, lunar]] as const)('%s identity and global peak match independent converted TT/UT', (_name, ref, actual) => {
    const converted = Date.parse(ref.rawPeakTt) - ref.sourceDeltaTSeconds * 1000;
    expect(converted).toBe(Date.parse(ref.convertedPeakUtc));
    expect(actual.kind).toBe(ref.kind); expect(actual.type).toBe(ref.type);
    expect(Math.abs(actual.peakUtcMs - converted) / 1000).toBeLessThanOrEqual(references.toleranceSeconds.globalPeak);
    expect(actual.deltaTSeconds).toBeCloseTo(providerDeltaTSeconds(actual.peakUtcMs), 4);
  });
  it.each(Object.entries(references.lunar.contactsUtc))('lunar %s phase contact matches NASA UT within 180 s', (id, stamp) => {
    const c = lunar.contacts.find(c => c.id === id); expect(c).toBeDefined();
    expect(Math.abs(c!.utcMs - Date.parse(stamp)) / 1000).toBeLessThanOrEqual(references.toleranceSeconds.phaseContact);
  });
  it('NASA peak-site totality is local and above the horizon', () => {
    const ref = references.solar.peakSiteExpected, local = localEclipse(solar, references.solar.peakSite);
    expect(local.kind).toBe(ref.kind); expect(local.obscuration).toBe(1); expect(local.visibility).toBe('above');
    expect(local.contacts.map(c => c.id)).toEqual(['C1', 'C2', 'maximum', 'C3', 'C4']);
    expect(Math.abs(local.contacts.find(c => c.id === 'maximum')!.visibilityAltitudeDeg - ref.sunAltitudeDeg)).toBeLessThanOrEqual(ref.altitudeToleranceDeg);
  });
  it('New York is partial despite global totality: contacts/area from independent standard-clock inputs', () => {
    const ref = references.solar.newYork, local = localEclipse(solar, ref.site);
    expect(local.kind).toBe('partial'); expect(local.visibility).toBe('above');
    expect(local.contacts.map(c => c.id)).toEqual(['C1', 'maximum', 'C4']);
    for (const [index, [id, stamp]] of Object.entries(ref.contactsUtc).entries()) {
      expect(Date.parse(`2024-04-08T${ref.rawStandardClock[index]}:00Z`) - ref.sourceOffsetHours * 3600000).toBe(Date.parse(stamp));
      expect(Math.abs(local.contacts.find(c => c.id === id)!.utcMs - Date.parse(stamp)) / 1000).toBeLessThanOrEqual(references.toleranceSeconds.phaseContact);
    }
    expect(Math.abs(local.obscuration! - ref.obscuration)).toBeLessThanOrEqual(ref.obscurationTolerance);
  });
  it('Tehran cannot borrow the next 2027 locally visible eclipse as a 2024 event', () => {
    const local = localEclipse(solar, references.solar.tehran.site);
    expect(local.status).toBe('no-visible-local-event'); expect(local.kind).toBeNull(); expect(local.obscuration).toBeNull(); expect(local.contacts).toEqual([]);
  });
  it.each([references.lunar.newYork, references.lunar.tehran])('lunar regional visible/nonvisible case at $site.longitudeDeg°, $site.latitudeDeg° with calculated contact altitudes', ref => {
    const local = localEclipse(lunar, ref.site); expect(local.kind).toBe('total'); expect(local.visibility).toBe(ref.visibility);
    expect(local.contacts).toHaveLength(7); expect(local.contacts.every(c => c.altitudeConvention === 'geometric-moon-centre')).toBe(true);
    expect(local.contacts.every(c => c.aboveHorizon)).toBe(ref.visibility === 'above');
  });
});

describe('provider search range, optional phases and cancellation', () => {
  it('only eclipse occurrences are returned, not every full/new Moon', () => {
    const p: number[] = [], r = executeEclipse({kind:'eclipses',request:{type:'solar',startUtcMs:Date.UTC(2024,0,1),endUtcMs:Date.UTC(2025,0,1)}}, x=>p.push(x),()=>false);
    if (r.kind !== 'eclipses' || r.result.kind !== 'found') throw new Error('result');
    expect(r.result.events.map(e=>e.kind)).toEqual(['total','annular']); expect(p.at(-1)).toBe(1);
    expect(p).toEqual([...p].sort((a,b)=>a-b));
  });
  it('no-event, out-of-range and cancelled remain different', () => {
    const request = {type:'solar' as const,startUtcMs:Date.UTC(2024,0,1),endUtcMs:Date.UTC(2024,0,2)};
    expect(executeEclipse({kind:'eclipses',request},()=>{},()=>false)).toMatchObject({result:{kind:'no-event'}});
    expect(executeEclipse({kind:'eclipses',request},()=>{},()=>true)).toMatchObject({result:{kind:'cancelled'}});
    for (const r of [{...request,endUtcMs:request.startUtcMs},{...request,startUtcMs:Date.UTC(1899,0,1)},{...request,endUtcMs:Date.UTC(2025,0,3)}]) expect(executeEclipse({kind:'eclipses',request:r},()=>{},()=>false)).toMatchObject({result:{kind:'out-of-range'}});
  });
  it('peak at the exclusive end is absent; global solar contacts are not fabricated', () => {
    const r = executeEclipse({kind:'eclipses',request:{type:'solar',startUtcMs:Date.UTC(2024,3,1),endUtcMs:solar.peakUtcMs}},()=>{},()=>false);
    expect(r).toMatchObject({result:{kind:'no-event'}}); expect(solar.contacts).toEqual([]);
  });
  it.each([['penumbral', Date.UTC(2024,2,1),['P1','maximum','P4']],['partial',Date.UTC(2024,8,1),['P1','U1','maximum','U4','P4']]] as const)('%s lunar eclipse omits absent phase contacts', (kind, start, ids) => {
    const event = firstEclipse('lunar',start); expect(event.kind).toBe(kind); expect(event.contacts.map(c=>c.id)).toEqual(ids);
  });
  it('rejects unsupported observer/event inputs before a local search', () => {
    expect(()=>localEclipse({...solar,peakUtcMs:Date.UTC(2200,0,1)},references.solar.peakSite)).toThrow();
    expect(()=>localEclipse(solar,{latitudeDeg:91,longitudeDeg:0,heightM:0})).toThrow();
  });
});

describe('independent physical geometry and consistent snapshot', () => {
  it('cone radii obey similar triangles; antumbra beyond the tip stays signed', () => {
    const a = shadowSection([-1000,0,0],[100,3,4],100,10);
    expect(a.axialKm).toBe(100); expect(a.offsetKm).toBe(5); expect(a.umbraRadiusKm).toBe(1); expect(a.penumbraRadiusKm).toBe(21);
    expect(a.coneLengthKm).toBeCloseTo(1000/9,12);
    expect(shadowSection([-1000,0,0],[200,0,0],100,10).umbraRadiusKm).toBe(-8);
  });
  it('common angular scale preserves radii ratio and direction/separation independently of pixels', () => {
    const r = Math.PI/180, a = angularDisk(normalizeKnownNonZero([1,0,0]),normalizeKnownNonZero([Math.cos(.2*r),Math.sin(.2*r),0]),.25*r,.27*r);
    expect(a.xRad/r).toBeCloseTo(.2,12); expect(a.yRad).toBe(0); expect(a.otherRadiusRad/a.targetRadiusRad).toBeCloseTo(1.08,12);
    expect(a.separationRad).toBeCloseTo(Math.hypot(a.xRad,a.yRad),12);
    expect(Number.isFinite(angularDisk(normalizeKnownNonZero([0,0,1]),normalizeKnownNonZero([1,0,0]),.1,.2).xRad)).toBe(true);
  });
  it('local disks match exact P05 body products at one UTC/site, not cosmetic scale or stale site', () => {
    const site=references.solar.peakSite, bodies=bodyStates(solar.peakUtcMs,site), s=eclipseSnapshot('solar',solar.peakUtcMs,site,bodies);
    expect(s.solarDisk.targetRadiusRad).toBe(bodies.sun.topocentric.angularRadiusRad); expect(s.solarDisk.otherRadiusRad).toBe(bodies.moon.topocentric.angularRadiusRad);
    expect(s.sun.product.aberration).toBe(false); expect(s.moon.product.refraction).toBe(false);
    expect(()=>eclipseSnapshot('solar',solar.peakUtcMs+1,site,bodies)).toThrow('mismatched');
    expect(()=>eclipseSnapshot('solar',solar.peakUtcMs,{...site,latitudeDeg:0},bodies)).toThrow('mismatched');
  });
  it('antipodal directions never draw coincident disks at the undefined position angle', () => {
    const a = angularDisk(normalizeKnownNonZero([1,0,0]),normalizeKnownNonZero([-1,0,0]),.01,.02);
    expect(a.separationRad).toBe(Math.PI); expect(Math.hypot(a.xRad,a.yRad)).toBe(Math.PI);
  });
  it('lunar illustration uses Earth shadow at the Moon, not visible Sun/Moon disk overlap', () => {
    const site=references.lunar.newYork.site, s=eclipseSnapshot('lunar',lunar.peakUtcMs,site,bodyStates(lunar.peakUtcMs,site));
    expect(s.solarDisk.separationRad).toBeGreaterThan(170*Math.PI/180); expect(s.lunarShadow.axialKm).toBeGreaterThan(380000);
    expect(s.lunarShadow.offsetKm+s.moonRadiusKm).toBeLessThan(s.lunarShadow.umbraRadiusKm);
    expect(s.radiiKm.earthShadow).toBe(6459); expect(s.lunarDisk.otherRadiusRad).toBeGreaterThan(s.lunarDisk.targetRadiusRad);
    expect(JSON.parse(JSON.stringify(localEclipse(lunar,site)))).toEqual(localEclipse(lunar,site));
  });
});
