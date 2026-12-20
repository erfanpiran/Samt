import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RAW_SHA256, buildWorldMap } from '../../tools/assets/build-world-map.mjs';
import asset from '../../src/ui/assets/world-land-110m.json';

describe('bundled Natural Earth world map', () => {
  const raw = readFileSync(new URL('../../assets/natural-earth/ne_110m_land.geojson', import.meta.url), 'utf8');

  it('comes from the pinned Natural Earth 5.1.2 file (hash) and is reproducible from it', () => {
    expect(RAW_SHA256).toBe('9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9');
    expect(buildWorldMap(raw)).toEqual(asset);
    expect(asset.version).toBe('5.1.2');
    expect(asset.source).toContain('public domain');
  });

  it('is small, low detail and inside the valid coordinate range', () => {
    expect(JSON.stringify(asset).length).toBeLessThan(80_000);
    let points = 0;
    for (const ring of asset.rings) {
      expect(ring.length % 2).toBe(0);
      for (let i = 0; i < ring.length; i += 2) {
        expect(Math.abs(ring[i]!)).toBeLessThanOrEqual(180);
        expect(Math.abs(ring[i + 1]!)).toBeLessThanOrEqual(90);
        points += 1;
      }
    }
    expect(points).toBe(5143);
  });

  it('rejects a modified source file', () => {
    expect(() => buildWorldMap(raw.replace('Land', 'land'))).toThrow(/hash/);
  });

  it('records provenance and terms next to the raw file', () => {
    const provenance = readFileSync(new URL('../../assets/natural-earth/PROVENANCE.md', import.meta.url), 'utf8');
    expect(provenance).toContain('v5.1.2');
    expect(provenance).toContain('f1890d9f152c896d250a77557a5751a93d494776');
    expect(provenance).toContain(RAW_SHA256);
    expect(readFileSync(new URL('../../assets/natural-earth/LICENSE.md', import.meta.url), 'utf8')).toContain('public domain');
  });
});
