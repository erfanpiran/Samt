#!/usr/bin/env node
/**
 * Builds the bundled high-detail Natural Earth 1:50m atlas asset from the pinned GeoJSON files
 * (see assets/natural-earth/PROVENANCE-50m.md).
 *
 * Output: src/ui/assets/world-atlas-50m.json
 *   - Delta-encoded integer coordinates scaled by 50 (0.02° precision ≈ 2.2 km at equator,
 *     over 4× finer than a single pixel at 4096×2048).
 *   - Format per ring: [x0, y0, dx1, dy1, dx2, dy2, ...] (integers; divide by `scale` for degrees).
 *   - `land`: array of polygons, each `[outerRing, ...holeRings]` (includes Caspian Sea hole!).
 *   - `lakes`: array of polygons, each `[outerRing, ...holeRings]` (preserves lake islands via evenodd).
 *   - `borders`: array of international land boundary polylines.
 *
 * Note: keeps `src/ui/assets/world-land-110m.json` and `build-world-map.mjs` untouched.
 *   node tools/assets/build-world-map-50m.mjs          writes src/ui/assets/world-atlas-50m.json
 *   node tools/assets/build-world-map-50m.mjs --check  fails if the committed file differs
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const DIR = `${root}assets/natural-earth/`;
const OUT = `${root}src/ui/assets/world-atlas-50m.json`;

export const RAW_50M_HASHES = {
  land: 'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b',
  lakes: 'd350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52',
  borders: '2faac4f6b34386f3d21b6e018cf151f241f00e5c936d44dd17d7d9bfb147fa48',
};

const SCALE = 50; // 0.02° resolution

function sha256(text) {
  return createHash('sha256').update(text).digest('hex');
}

function encodeRing(coords, closed) {
  const out = [];
  let px = 0;
  let py = 0;
  let count = 0;
  for (let i = 0; i < coords.length; i += 1) {
    const x = Math.round(coords[i][0] * SCALE) || 0;
    const y = Math.round(coords[i][1] * SCALE) || 0;
    if (count > 0 && x === px && y === py) continue;
    if (count === 0) out.push(x, y);
    else out.push(x - px, y - py);
    px = x;
    py = y;
    count += 1;
  }
  const minPairs = closed ? 3 : 2;
  return count >= minPairs ? out : null;
}

function encodePolygons(geojson) {
  const polys = [];
  for (const feature of geojson.features) {
    const geom = feature.geometry;
    if (!geom) continue;
    const list = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : [];
    for (const poly of list) {
      const rings = [];
      for (const ring of poly) {
        const enc = encodeRing(ring, true);
        if (enc) rings.push(enc);
      }
      if (rings.length > 0 && rings[0]) polys.push(rings);
    }
  }
  return polys;
}

function encodeLines(geojson) {
  const lines = [];
  for (const feature of geojson.features) {
    const geom = feature.geometry;
    if (!geom) continue;
    const list = geom.type === 'LineString' ? [geom.coordinates] : geom.type === 'MultiLineString' ? geom.coordinates : [];
    for (const line of list) {
      const enc = encodeRing(line, false);
      if (enc) lines.push(enc);
    }
  }
  return lines;
}

export function buildWorldAtlas50m(landText, lakesText, bordersText) {
  const hashes = {
    land: sha256(landText),
    lakes: sha256(lakesText),
    borders: sha256(bordersText),
  };
  for (const [k, expected] of Object.entries(RAW_50M_HASHES)) {
    if (hashes[k] !== expected) throw new Error(`unexpected Natural Earth 50m ${k} hash ${hashes[k]}`);
  }
  return {
    source: 'Natural Earth 1:50m Land, Lakes & Admin-0 Land Boundaries, public domain',
    version: '5.1.2',
    scale: SCALE,
    hashes,
    land: encodePolygons(JSON.parse(landText)),
    lakes: encodePolygons(JSON.parse(lakesText)),
    borders: encodeLines(JSON.parse(bordersText)),
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const landText = readFileSync(`${DIR}ne_50m_land.geojson`, 'utf8');
  const lakesText = readFileSync(`${DIR}ne_50m_lakes.geojson`, 'utf8');
  const bordersText = readFileSync(`${DIR}ne_50m_admin_0_boundary_lines_land.geojson`, 'utf8');
  const text = `${JSON.stringify(buildWorldAtlas50m(landText, lakesText, bordersText))}\n`;
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== text) {
      console.error('src/ui/assets/world-atlas-50m.json is out of date; run node tools/assets/build-world-map-50m.mjs');
      process.exit(1);
    }
    console.log('world-atlas-50m.json is up to date');
  } else {
    writeFileSync(OUT, text);
    console.log(`wrote ${OUT} (${text.length} bytes)`);
  }
}
