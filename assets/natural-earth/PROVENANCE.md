# Natural Earth 1:110m land — provenance

| Field | Value |
|---|---|
| Dataset | Natural Earth, 1:110m physical vectors, **Land** (`ne_110m_land`) |
| Version | **5.1.2** (git tag `v5.1.2`, commit `f1890d9f152c896d250a77557a5751a93d494776`) |
| Source | Official Natural Earth repository: https://github.com/nvkelso/natural-earth-vector — file `geojson/ne_110m_land.geojson` at tag `v5.1.2` |
| Retrieved | 2026-10-03 from `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_110m_land.geojson` (naturalearthdata.com itself was blocked by the session proxy) |
| SHA-256 (raw file) | `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9` (138 160 bytes, 127 polygons, 5 143 vertices) |
| Terms | Public domain ("All versions of Natural Earth raster + vector map data … are in the public domain"), see `LICENSE.md` copied from the same tag and https://www.naturalearthdata.com/about/terms-of-use/ . Optional credit: "Made with Natural Earth." |
| Use in the app | `tools/assets/build-world-map.mjs` converts the raw file to `src/ui/assets/world-land-110m.json` (rings as flat [lon, lat, …] arrays, coordinates rounded to 0.01°). The derived file is bundled into the renderer; nothing is downloaded at run time. `tests/unit/worldMapAsset.test.ts` re-derives it from this raw file and checks the hash. |
| Coordinates | Longitude/latitude in degrees (WGS84 datum per Natural Earth); polygons are already split at the ±180° meridian. |
