# Natural Earth 1:50m land, lakes & country borders — provenance

| Field | Value |
|---|---|
| Datasets | Natural Earth 1:50m physical & cultural vectors: `ne_50m_land`, `ne_50m_lakes`, `ne_50m_admin_0_boundary_lines_land` |
| Version | **5.1.2** (git tag `v5.1.2`) |
| Source | Official Natural Earth repository: https://github.com/nvkelso/natural-earth-vector (`geojson/` at tag `v5.1.2`) |
| Retrieved | 2026-12-30 from `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/` |
| SHA-256 (`ne_50m_land.geojson`) | `e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b` (1,636,166 bytes, 1,420 polygons, 1 Caspian Sea hole, 60,669 vertices) |
| SHA-256 (`ne_50m_lakes.geojson`) | `d350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52` (876,018 bytes, 412 lakes, 53 island holes, 19,778 vertices) |
| SHA-256 (`ne_50m_admin_0_boundary_lines_land.geojson`) | `2faac4f6b34386f3d21b6e018cf151f241f00e5c936d44dd17d7d9bfb147fa48` (760,189 bytes, 393 land boundary lines, 19,859 vertices) |
| Terms | Public domain (see `LICENSE.md` and https://www.naturalearthdata.com/about/terms-of-use/ ). Optional credit: "Made with Natural Earth." |
| Use in the app | `tools/assets/build-world-map-50m.mjs` encodes the raw files as delta-encoded integer coordinates (0.02° precision) into `src/ui/assets/world-atlas-50m.json`. Bundled offline into the renderer; nothing is fetched at run time. |
