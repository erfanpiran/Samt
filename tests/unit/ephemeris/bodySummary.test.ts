import { describe, expect, it } from 'vitest';
import { bodyStates, createObserverFrames } from '../../../src/adapters/astronomyEngine';
import { summarizeBody, sunMoonSeparationDeg, sunState } from '../../../src/state/bodySummary';

const SITE = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };

describe('body readouts', () => {
  it('report both origins; horizon visibility uses topocentric data; refraction only adds an apparent altitude', () => {
    const t = Date.UTC(2025, 2, 20, 8, 0); // morning in Tehran
    const states = bodyStates(t, SITE);
    const frames = createObserverFrames(t, SITE);
    const plain = summarizeBody('sun', states, frames, false);
    const refracted = summarizeBody('sun', states, frames, true);
    expect(plain.apparentAltitudeDeg).toBeNull();
    expect(refracted.geometricAltitudeDeg).toBe(plain.geometricAltitudeDeg);
    expect(refracted.apparentAltitudeDeg!).toBeGreaterThan(refracted.geometricAltitudeDeg);
    expect(plain.geocentric.origin).toBe('geocentric');
    expect(plain.topocentric.origin).toBe('topocentric');
    expect(plain.aboveHorizon).toBe(plain.geometricAltitudeDeg > 0);
  });

  it('a body just below the geometric horizon can be above it apparently (refraction ≈ 0.5° at the horizon)', () => {
    // search the instant of geometric sunrise within ±1 min, then look 1 min before it
    let t = Date.UTC(2025, 2, 20, 2, 0);
    const frames = (ms: number) => createObserverFrames(ms, SITE);
    for (; t < Date.UTC(2025, 2, 20, 4, 0); t += 60_000) {
      if (summarizeBody('sun', bodyStates(t, SITE), frames(t), false).geometricAltitudeDeg > 0) break;
    }
    const before = t - 60_000;
    const geometric = summarizeBody('sun', bodyStates(before, SITE), frames(before), false);
    const apparent = summarizeBody('sun', bodyStates(before, SITE), frames(before), true);
    expect(geometric.aboveHorizon).toBe(false);
    expect(apparent.aboveHorizon).toBe(true);
  });

  it('day/twilight states follow the geometric altitude thresholds', () => {
    expect(sunState(10)).toBe('day');
    expect(sunState(0)).toBe('day');
    expect(sunState(-0.1)).toBe('civil');
    expect(sunState(-6.5)).toBe('nautical');
    expect(sunState(-12.5)).toBe('astronomical');
    expect(sunState(-18.5)).toBe('night');
  });

  it('Sun–Moon separation is computed per origin and the origins differ (parallax)', () => {
    const t = Date.UTC(2024, 3, 8, 18, 18);
    const mazatlan = { latitudeDeg: 23.2494, longitudeDeg: -106.4111, heightM: 10 };
    const s = bodyStates(t, mazatlan);
    const topo = sunMoonSeparationDeg(s, 'topocentric');
    const geo = sunMoonSeparationDeg(s, 'geocentric');
    expect(topo).toBeLessThan(0.1); // total solar eclipse seen from Mazatlán
    expect(geo - topo).toBeGreaterThan(0.25); // lunar parallax changes the Sun–Moon separation substantially
  });
});
