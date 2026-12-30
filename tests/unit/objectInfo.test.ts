import { describe, expect, it } from 'vitest';
import { bodyStates, createObserverFrames } from '../../src/adapters/astronomyEngine';
import { EMPTY_CONSTRUCTION } from '../../src/core/construction';
import { hitTestInspectables, viewBasis } from '../../src/render/picking';
import { buildObjectInfo } from '../../src/ui/objectInfoModel';
import { en } from '../../src/ui/i18n/messages';

const t = (key: keyof typeof en) => en[key];
const SITE = { latitudeDeg: 35.6892, longitudeDeg: 51.389, heightM: 1190 };
const T0 = Date.UTC(2026, 11, 26, 12, 0, 0);

describe('Click-to-inspect picking & ObjectInfoCard view model (v1.1 §3B)', () => {
  it('prioritizes construction points > bodies > reference points > polar triangle', () => {
    const basis = viewBasis(0, 0, 1, 800, 600);
    const hitBody = hitTestInspectables(
      basis,
      400,
      300,
      [
        { id: 'ncp', kind: 'reference', position: [0, 0, 1], radiusPx: 12 },
        { id: 'moon', kind: 'body', position: [0, 0, 1], radiusPx: 14 },
      ],
      [],
      false,
    );
    expect(hitBody?.kind).toBe('body');
    expect(hitBody?.id).toBe('moon');

    const hitCtor = hitTestInspectables(
      basis,
      400,
      300,
      [
        { id: 'moon', kind: 'body', position: [0, 0, 1], radiusPx: 14 },
        { id: 'p1', kind: 'construction', position: [0, 0, 1] },
      ],
      [],
      false,
    );
    expect(hitCtor?.kind).toBe('construction');
    expect(hitCtor?.id).toBe('p1');

    const hitPolar = hitTestInspectables(
      basis,
      400,
      300,
      [],
      [{ id: 'polar-triangle', kind: 'polar-triangle', points: [[-0.2, 0, 1], [0.2, 0, 1]] }],
      false,
    );
    expect(hitPolar).toEqual({ kind: 'polar-triangle', id: 'polar-triangle' });
  });

  it('builds rich 2-decimal ObjectInfoViewModels for Moon, Sun, Zenith, and Polar Triangle', () => {
    const frames = createObserverFrames(T0, SITE);
    const bodies = bodyStates(T0, SITE);
    const base = {
      language: 'en' as const,
      t,
      precision: 2,
      origin: 'topocentric' as const,
      refraction: false,
      utcMs: T0,
      frames,
      bodies,
      latitudeDeg: SITE.latitudeDeg,
      construction: EMPTY_CONSTRUCTION,
      evaluation: {},
      referenceDirections: { zenith: frames.eqjToHorizontal[2], ncp: [0, 0, 1] as const },
    };

    const moon = buildObjectInfo({ ...base, target: { kind: 'body', id: 'moon' } });
    expect(moon?.title).toBe('Moon');
    expect(moon?.primary.length).toBe(4);
    expect(moon?.additional.map((r) => r.label)).toEqual(
      expect.arrayContaining(['Illumination / Phase', 'Elongation from Sun', 'Ecliptic λ / β', 'Distance', 'Horizon state']),
    );

    const sun = buildObjectInfo({ ...base, target: { kind: 'body', id: 'sun' } });
    expect(sun?.title).toBe('Sun');
    expect(sun?.additional.map((r) => r.label)).toEqual(
      expect.arrayContaining(['Ecliptic λ', 'Equation of Time', 'Distance', 'Sky state']),
    );

    const zenith = buildObjectInfo({ ...base, target: { kind: 'reference', id: 'zenith' } });
    expect(zenith?.title).toBe('Zenith (Z)');
    expect(zenith?.description).toBeTruthy();

    const polar = buildObjectInfo({ ...base, target: { kind: 'polar-triangle', id: 'polar-triangle' } });
    expect(polar?.title).toContain('Polar Triangle');
    expect(polar?.primary.length).toBe(3);
  });
});
