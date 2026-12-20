#!/usr/bin/env node
/**
 * Builds the bundled low-detail world map from the pinned Natural Earth file (assets/natural-earth/PROVENANCE.md).
 *   node tools/assets/build-world-map.mjs          writes src/ui/assets/world-land-110m.json
 *   node tools/assets/build-world-map.mjs --check  fails if the committed file differs from a fresh build
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const RAW = `${root}assets/natural-earth/ne_110m_land.geojson`;
const OUT = `${root}src/ui/assets/world-land-110m.json`;
export const RAW_SHA256 = '9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9';

export function buildWorldMap(rawText) {
  const sha256 = createHash('sha256').update(rawText).digest('hex');
  if (sha256 !== RAW_SHA256) throw new Error(`unexpected Natural Earth file hash ${sha256}`);
  const geojson = JSON.parse(rawText);
  const rings = [];
  for (const feature of geojson.features) {
    const polygons = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates;
    for (const polygon of polygons) {
      for (const ring of polygon) rings.push(ring.flatMap(([lon, lat]) => [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]));
    }
  }
  return {
    source: 'Natural Earth 1:110m Land (ne_110m_land), public domain',
    version: '5.1.2',
    rawSha256: sha256,
    precisionDeg: 0.01,
    rings,
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const text = `${JSON.stringify(buildWorldMap(readFileSync(RAW, 'utf8')))}\n`;
  if (process.argv.includes('--check')) {
    if (readFileSync(OUT, 'utf8') !== text) {
      console.error('src/ui/assets/world-land-110m.json is out of date; run node tools/assets/build-world-map.mjs');
      process.exit(1);
    }
    console.log('world map asset is up to date');
  } else {
    writeFileSync(OUT, text);
    console.log(`wrote ${OUT} (${text.length} bytes)`);
  }
}
