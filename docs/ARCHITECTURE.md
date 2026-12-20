# Architecture — SAMT (Spherical Astronomy Lab)

SAMT is a strictly offline Electron + React + TypeScript + Three.js desktop application structured as a one-way directed acyclic graph enforced by `dependency-cruiser` (`.dependency-cruiser.cjs`).

## Layering & Dependency DAG

```text
core/geometry  →  core/coordinates  →  adapters  →  state  →  render  →  ui
```

| Layer | Directory | Responsibility |
| --- | --- | --- |
| **Pure Geometry & Science Core** | `src/core/` | Framework-agnostic spherical trigonometry, geodesy, gnomon/sundials, analytical satellites, eclipses, equations of time, diurnal arcs, precession, and declarative JSON schemas (`sal.problem.v1`, `sal.preset.v1`, `sal.quotes.v1`). Zero DOM, React, Zustand, or Three.js imports. |
| **Adapters** | `src/adapters/` | Thin wrapper around `astronomy-engine` (sole ephemeris provider) and `satellite.js` (SGP4 propagation), converting external bases once into canonical internal conventions (`EQJ`, `ENU`, radians internally, degrees at boundaries). |
| **State** | `src/state/` | Zustand stores for UI preferences (`sal.ui.v1`), observer/time, constructions (undo/redo), ephemeris traces, learning progress, Olympiad overlays, and analytical satellites. |
| **Render** | `src/render/` | Direct Three.js WebGL scenes (`SphereScene`, `ObserverScene`), `TransitionController`, `OlympiadLayer`, `ConstructionLayer`, and detached RGBA offscreen PNG exporter (`SceneExport`) with archival credit stamping. |
| **UI** | `src/ui/` | Bilingual (`en` LTR / `fa` RTL) React 19 interface, SVG views (`MapView`, `GnomonView`, `EclipseView`, `ExperimentsView`, `SatellitesView`), Proof Reader, Launch Screen, Corner Watermark, and About Dialog. |
| **Electron Shell** | `electron/` | Sandboxed `BrowserWindow` (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`), typed frozen `window.labBridge` preload, validated IPC handlers (file dialogs, image/CSV export, explicit external-link allowlist), and optional local Stellarium loopback client. |

## Demand-Rendered 0% Idle GPU Engine

`SphereScene` renders **only when dirty** (user orbit/zoom, state change, or an active `TransitionController` tween). Once progressive `LineGeometry.instanceCount` arc reveals or camera transitions settle, the render loop stops submitting frames until the next interaction. Offscreen figure exports restore full `instanceCount = salTotalInstances` so exported PNGs never capture partial mid-tween arcs.

## Offline-First Security & CSP

Production builds enforce a strict Content Security Policy configured in `electron.vite.config.ts`:

```text
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; object-src 'none'
```

All fonts (`Inter`, `Vazirmatn`), Natural Earth 1:110m map polygons, historical scientist quotes (250 entries), problem banks, and scientific providers are bundled locally. Navigation and new-window events are blocked in the main process; only the two author contact links (`https://t.me/nightmilitant` and `mailto:erfanpiran588@gmail.com`) are permitted through the IPC `openExternal` allowlist on explicit click.

## Scientific Conventions

See [`SCIENCE_CONVENTIONS.md`](SCIENCE_CONVENTIONS.md) for the authoritative contract: `EQJ` J2000 baseline frame, horizontal azimuth `0° = North` clockwise (`N → E`), West-positive hour angle `H = LST − α`, East-positive geographic longitude, ellipsoidal height datum, and refraction OFF by default for geometry and gnomon math.
