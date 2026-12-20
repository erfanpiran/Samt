# Product Specification — Spherical Astronomy Lab

Status: P00 (2026-10-03). Scientific details are in `SCIENCE_CONVENTIONS.md`; stack in `adr/0001-stack-and-architecture.md`; stage plan in `ROADMAP.md`.

## 1. Purpose
An offline Windows desktop laboratory for exploring spherical geometry and positional astronomy. A user builds constructions directly on a celestial sphere, reads their measurements, switches between four coordinate systems, and (from P05) sees the Sun and Moon for a chosen time and observer location. The result must be both visually clear and numerically explainable.

## 2. Users and platform
- Students, teachers and the author studying spherical astronomy.
- Windows 10/11 x64 desktop. No account, login, paid API, mandatory backend, Docker or runtime download. Core calculations work offline. Installing development dependencies may need internet.
- UI languages: **Persian (RTL) and English (LTR)**. Mathematical expressions, coordinates and numeric fields are isolated LTR runs inside RTL text.

## 3. Component diagram
```mermaid
flowchart LR
  subgraph Electron
    MAIN["main process<br/>window, native dialogs, optional always-on-top"]
    PRE["preload<br/>narrow typed bridge"]
  end
  subgraph Renderer
    UI["ui<br/>panels, i18n fa/en"]
    FEAT["features<br/>earth, observer view, gnomon, scenarios, eclipses"]
    STATE["state<br/>project, observer, UTC time, selection, history"]
    REND["render<br/>Three.js sphere, grids, lines, camera"]
    SCH["schemas<br/>strict manual validators (P09/P11)"]
    ADP["adapters<br/>astronomy-engine behind typed API"]
    COORD["core/coordinates<br/>frames, units, conversions"]
    GEO["core/geometry<br/>pure spherical math"]
  end
  MAIN <-->|typed IPC| PRE
  PRE <-->|contextBridge| UI
  UI --> FEAT --> STATE
  FEAT --> REND
  STATE --> ADP --> COORD --> GEO
  REND --> COORD
  SCH --> COORD
  STATE --> SCH
```
Dependency direction (strict): `core/geometry ← core/coordinates ← adapters ← state ← features/render ← ui`. `core` never imports render, UI, Electron or the astronomy provider. Details/enforcement: ADR-0001 Decision 6.

## 4. Layout and visual rules

2026-12-19 ADR-0015 amendment (Stage P16, supersedes the 2026-10-16 chrome-only clause below): `light` (`#ffffff`) remains the default theme, while explicit user-selected `light`/`dark`/`red` (observing red) themes apply to both application chrome and on-screen 3D viewports (`SphereScene`, `ObserverScene`) via `sceneInk()` for night/planetarium usability. Simulated time/eclipse conditions never auto-switch themes. Exported scientific figures (`SceneExport`) default to print-safe `light` with explicit opt-in toggles for `dark`/`transparent`/`color`/`current`. See `docs/adr/0015-canvas-appearance-and-theme.md`.
- **Default light theme** (`#ffffff`) on fresh profiles; zero automatic theme change from simulated night, eclipse, or darkness. Light, restrained surfaces; readable dark text; minimal scientific accent colors (distinct, accessible colors for coordinate grids), remapped cleanly in explicit `dark` and `red` modes.
- Central area: the celestial sphere. Left: tools. Right: inspector / numeric information. Bottom or top: time and observer controls (placeholders from P01).
- **Main external view**: orthographic camera, circular silhouette; rotation keeps the sphere round (never stretched by window aspect). Bounded zoom; reset view; HiDPI with a pixel-ratio cap; panning cannot lose the sphere off screen.
- **Sphere always visible**: in alternative views (Earth map, observer first-person view, eclipse panels) a synchronized inset of the lab sphere stays visible. "Visible within the app" is different from OS **always-on-top**, which is an optional user toggle, default **off**.
- **Front/back**: front parts of lines are solid, back parts dashed/faint, split exactly at the limb. Default picking targets the visible hemisphere; picking the far side is an explicit operation.
- Labels and hit targets stay readable under zoom.

## 5. Constructions (P03)
Objects with stable IDs and typed references:
- **Surface point** — by click (ray/sphere) or numeric input in any of the four coordinate systems; movable, labelled, deletable.
- **Great-circle arc** — minor arc between two non-antipodal, non-coincident points. Antipodal endpoints require a plane normal or a guide point.
- **Spherical triangle** — three points; allowed class = simple (Euler) triangle (see SCIENCE_CONVENTIONS §11). Inspector shows side lengths (angular), interior angles, angle sum, spherical excess, area (steradians; radius-based area only if the user supplies a physical radius).
- **Great circle** — from two nondegenerate points or a plane normal.
- **Small circle** — from angular pole and angular radius ρ; clearly distinguished from great circles.
- Undo/redo via command history; moving a vertex updates dependents; deleting a point defines (and tests) the fate of dependents, with no dangling references. Invalid/ambiguous constructions show a Persian/English explanation.
- Built-in examples: octant triangle (angle sum 270°, excess π/2); great-circle versus small-circle demonstration.

Click vs drag: movement below a small pixel threshold places a point; otherwise it rotates the camera. Clicks outside the sphere or on panels never create points.

## 6. Coordinate systems (P04)
Horizontal (Az/Alt), equatorial (RA/Dec), Galactic (l/b), ecliptic (λ/β). Numeric input and display in each; grids and fundamental references (zenith, nadir, celestial poles, horizon, meridian, equator, ecliptic, galactic plane) as toggles. Changing the displayed frame does not move points. Each point is bound `inertial` or `horizon`. Refraction is off for geometric transformations. Poles/zenith show undefined longitude-like coordinates.

## 7. Time, bodies, observer (P05–P07)
- Deterministic UTC time state; editable local time with IANA timezone (initial Asia/Tehran); play/pause, speed, bounded timeline, reset, step; elapsed-time playback; stale calculations discarded.
- Sun and Moon: directions, distances, readouts, horizon visibility, traces; geocentric vs topocentric clearly labelled; enlarged markers separated from true angular disks.
- Observer location: manual latitude/longitude/height (P04), offline low-detail Earth map (P06), first-person view and FOV (P07). Examples (Tehran, Greenwich, equatorial, high-latitude) are demonstration inputs, not surveyed sites.

## 8. Advanced scope (after MVP)
Gnomon/shadow (P08), educational scenarios (P09), eclipses with global/local separation (P10), persistence and reports (P11), verification and packaging (P12), optional Stellarium companion (P13), optional Obsidian/n8n/GraphRAG publishing (P14). Exact global path-of-totality maps are a **later subproject**.

## 9. MVP definition
**MVP = P01–P05**: runnable app + white sphere, pure geometry, construction tools, four coordinate systems with observer/time input, Sun/Moon with time and independent-sample comparison. A useful first stopping point; P12 may package the MVP with a limited scope. Unimplemented features must not appear as complete in the UI or README.

## 10. Non-functional requirements
- **Offline**: bundled calculation code, fonts and data; no runtime CDN, no tile server.
- **Security** (Electron): context isolation, no Node integration in renderer, sandbox where supported, narrow typed preload, CSP, no arbitrary filesystem/shell/network IPC.
- **Performance** (targets to be measured in P12, not claimed): responsive interaction and about 30 fps on the tested configuration for a documented representative scene.
- **Resource hygiene**: one render loop; dispose controls, listeners and GPU resources on unmount.
- **Accuracy**: tolerances per metric in SCIENCE_CONVENTIONS §9; independent reference data (§10 there).
- **Persistence** (P11): versioned JSON project (`.sal.json`), atomic writes, no secrets, PNG/CSV/Markdown exports.
- **Licensing**: all third-party components and data recorded in `THIRD_PARTY.md`; GPL code (Stellarium) is not embedded.

## 11. Acceptance criteria for P00 (this stage)
1. Decisions recorded: route (ADR-0001), stack/versions, direct Three.js, packaging route.
2. Four coordinate systems, axes, signs, units, time, binding specified (SCIENCE_CONVENTIONS).
3. Construction rules, degenerate cases, triangle class specified.
4. MVP/advanced/optional scope and stage dependencies in ROADMAP.
5. Per-metric tolerances and reference-data strategy defined (provisional where marked).
6. Source/license table with date checked and verification status (THIRD_PARTY).
7. No application code or scaffolding of alternative stacks was created.

## 12. Out of scope (v1)
General relativity; ephemeris engine written from scratch; mandatory Stellarium; commercial planetarium integration; exact eclipse-path maps; terrestrial geodesic solver; a Python runtime or backend service in the installed app; code signing and public release (separate explicit actions).
