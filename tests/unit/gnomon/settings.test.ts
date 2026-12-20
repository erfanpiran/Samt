import { describe, expect, it } from 'vitest';
import { useGnomonStore } from '../../../src/state/gnomonStore';
import { useObserverStore } from '../../../src/state/observerStore';
import { useConstructionStore } from '../../../src/state/constructionStore';
import { useSkyViewStore } from '../../../src/state/skyViewStore';

describe('gnomon settings', () => {
  it('conversions, scale and demo never alter scientific observer or constructions or sky camera', () => {
    const observer = useObserverStore.getState(), construction = useConstructionStore.getState(), sky = useSkyViewStore.getState();
    const settings = useGnomonStore.getState();
    expect(settings.setHeightM(2)).toBe(true); settings.setUnit('cm');
    expect(settings.setRadiusM(10)).toBe(true); settings.setDemo('east');
    expect(useGnomonStore.getState()).toMatchObject({ heightM: 2, unit: 'cm', radiusM: 10, demo: 'east' });
    expect(useObserverStore.getState()).toBe(observer);
    expect(useConstructionStore.getState()).toBe(construction);
    expect(useSkyViewStore.getState()).toBe(sky);
    useGnomonStore.setState({ heightM: 1, unit: 'm', radiusM: 5, demo: null });
  });

  it('rejects invalid lengths and leaves the last valid state intact', () => {
    const settings = useGnomonStore.getState();
    for (const value of [0, -1, Infinity, NaN, 1e-8, 1e10]) {
      expect(settings.setHeightM(value)).toBe(false);
      expect(settings.setRadiusM(value)).toBe(false);
    }
    expect(useGnomonStore.getState()).toBe(settings);
  });
});
