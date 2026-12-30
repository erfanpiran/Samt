import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RAW_50M_HASHES, buildWorldAtlas50m } from '../../tools/assets/build-world-map-50m.mjs';
import atlas from '../../src/ui/assets/world-atlas-50m.json';
import { decodeDeltaRing } from '../../src/ui/projections/projectionWarp';

describe('bundled Natural Earth 1:50m atlas', () => {
  it('matches pinned Natural Earth 5.1.2 SHA-256 hashes and decodes reproducibly', () => {
    const base = new URL('../../assets/natural-earth/', import.meta.url);
    const land = readFileSync(new URL('ne_50m_land.geojson', base), 'utf8');
    const lakes = readFileSync(new URL('ne_50m_lakes.geojson', base), 'utf8');
    const borders = readFileSync(new URL('ne_50m_admin_0_boundary_lines_land.geojson', base), 'utf8');
    expect(atlas.hashes).toEqual(RAW_50M_HASHES);
    expect(atlas.version).toBe('5.1.2');
    expect(buildWorldAtlas50m(land, lakes, borders)).toEqual(atlas);
  });

  it('includes high-detail land, Caspian Sea hole, inland lakes with island holes, and country borders', () => {
    expect(atlas.land.length).toBeGreaterThan(1000);
    expect(atlas.land.some((p) => p.length > 1)).toBe(true); // Caspian Sea hole
    expect(atlas.lakes.length).toBeGreaterThan(300);
    expect(atlas.lakes.some((p) => p.length > 1)).toBe(true); // Lake islands preserved
    expect(atlas.borders.length).toBeGreaterThan(300);

    // Verify Caspian Sea hole encompasses (50.5°E, 41.5°N)
    const caspianPoly = atlas.land.find((p) => p.length > 1)!;
    const hole = decodeDeltaRing(caspianPoly[1]!, atlas.scale);
    let inside = false;
    const x = 50.5;
    const y = 41.5;
    for (let i = 0, j = hole.length - 2; i < hole.length; j = i, i += 2) {
      const xi = hole[i]!;
      const yi = hole[i + 1]!;
      const xj = hole[j]!;
      const yj = hole[j + 1]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    expect(inside).toBe(true);

    // Spot-check coordinate bounds across all polygons
    for (const poly of atlas.land) {
      const ring = decodeDeltaRing(poly[0]!, atlas.scale);
      expect(ring.length % 2).toBe(0);
      for (let i = 0; i < ring.length; i += 2) {
        expect(Math.abs(ring[i]!)).toBeLessThanOrEqual(180.05);
        expect(Math.abs(ring[i + 1]!)).toBeLessThanOrEqual(90.05);
      }
    }
  });
});
