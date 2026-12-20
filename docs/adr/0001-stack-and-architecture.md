# ADR-0001 — Stack, architecture route and packaging

- Status: **Accepted** (P00, 2026-10-03)
- Scope: whole project; revisit only through a new ADR.
- Evidence: npm registry queries and package inspection performed 2026-10-03 (see `docs/PROGRESS.md` for the commands); license/source table in `docs/THIRD_PARTY.md`.

## Context
We need an offline Windows desktop laboratory with an interactive, always-round celestial sphere on a plain white background, spherical-geometry construction tools, four coordinate systems, Sun/Moon ephemerides, and later save/report/package features. Constraints from the master contract: no mandatory backend, Docker, cloud, paid API, login, Rust toolchain or Python runtime in the installed app; one executable astronomy provider; pure geometry independent of rendering.

## Decision 1 — Route: custom white lab UI on reusable libraries
Three approaches were evaluated.

| Approach | Gain | Cost / risk | Verdict |
|---|---|---|---|
| **A. Custom UI over libraries** (Three.js + Astronomy Engine) | Exact UX we need (white sphere, construction tools, per-object binding), small dependency surface, MIT stack | We write the UI, picking, limb clipping, tests | **Chosen** |
| B. Modify an existing planetarium (Stellarium C++/Qt GPL-2.0; Astrarium C#/WPF MIT) | Mature sky rendering, catalogs | Sky-centric UX is opposite to a white geometry lab; large codebases; GPL obligations for Stellarium; Astrarium port to TS is manual | Rejected |
| C. Control a separate planetarium (Stellarium Remote Control) | Rich sky view for free | Two apps, port/plugin/version coupling, cannot host geometry tools | Optional companion only (P13) |

Astrarium (MIT) remains a design reference; its code is not reused. Starry Night is a commercial manual comparison reference only.

## Decision 2 — Stack and pinned candidate versions
Versions are the registry `latest` (or the newest compatible) on 2026-10-03. They are **candidates**: P01 must install, build and run them, and record any adjustment in PROGRESS and in this ADR's "Amendments".

| Component | Version | Reason / compatibility note |
|---|---|---|
| Node.js (dev + CI) | **>= 22.12 LTS** | Electron 44 `engines.node >= 22.12.0`; Vite 7 needs `^20.19 \|\| >=22.12`. The user's installed Node version was not inspected in P00 — P01 begins with `node --version`. |
| Electron | 44.5.1 | Current stable; MIT. Sandbox, context isolation per Electron security guidance. |
| React / react-dom | 19.3.0 | UI panels only (not the scene). |
| TypeScript | **~6.0.3** (not 7.0.2) | 7.0.2 is `latest`, but `typescript-eslint@8.71.0` declares peer `typescript >=4.8.4 <6.1.0`; 6.0.x keeps lint tooling supported. Re-evaluate 7.x later via ADR. |
| Vite | **7.3.6** (not 8.3.2) | `electron-vite@5.0.0` (stable) peers `vite ^5 \|\| ^6 \|\| ^7`; Vite 8 support exists only in `electron-vite@6.0.0-beta.5`. Choosing Vite 7 avoids a beta build tool. |
| electron-vite | 5.0.0 | One config for main/preload/renderer. |
| @vitejs/plugin-react | 5.2.0 | Peers include Vite 7 (6.1.1 needs Vite 8). |
| three | 0.186.1 (+ `@types/three` 0.186.0) | Orthographic camera, raycasting, line rendering. MIT. |
| astronomy-engine | 2.1.19 (MIT) | Only astronomy provider. **Last published 2023-12-14** (npm `time.modified`); author states long-term maintenance and a 1-arcminute goal vs NOVAS. Treat as stable-but-static; no accuracy claim beyond what we measure. |
| zustand | 5.0.15 | Small store; no immer needed initially. |
| zod | 4.6.5 | Project/report schema validation (P11), preset schema (P09). |
| vitest | 5.0.3 | Peers include Vite 7. |
| @playwright/test | 1.63.0 | Electron/e2e smoke and screenshots. |
| electron-builder | 26.15.3 | Windows x64 NSIS installer and portable target; MIT. |

Lockfile `package-lock.json` is committed in P01; CI uses `npm ci`. If any pin fails to resolve or run, fall back to the previous compatible minor and amend, never silently float with `^`/`latest`.

## Decision 3 — Direct Three.js, not React Three Fiber (decided once)
- One scene, one render loop, custom picking (ray/sphere), limb-aware front/back line splitting, and explicit disposal are simpler to reason about imperatively.
- `@react-three/fiber@9.8.1` peers `react >=19 <19.4`, coupling the scene to React minor releases for little benefit.
- Pure geometry (`core/`) must not import Three.js; the render module is a plain TypeScript class driven by state subscriptions. React only hosts the canvas and panels.
- Not to be revisited in later stages without a new ADR.

## Decision 4 — Tauri and Python routes (rejected for v1)
- **Tauri**: smaller bundles and lower memory, but requires the Rust toolchain (forbidden by the contract) and a second language/runtime for native code; WebView2 rendering differences complicate the WebGL checks. Revisit only if Electron size/memory proves unacceptable.
- **Python (PySide6 + Astropy/Skyfield)**: strongest scientific libraries, but packaging a Python runtime + Qt + large ephemeris data into a Windows app is heavier, interactive 3D picking/limb rendering is more work, and the contract forbids a Python runtime in the installed app. Python is kept **only** as separate validation tooling (reference fixtures).

## Decision 5 — Build and Windows packaging
- Dev/build: `electron-vite` (`dev`, `build`, `preview`).
- Package: `electron-builder` targets `nsis` (installer) and `portable`, arch `x64`. Unsigned unless the owner supplies a certificate; README/release notes must say "unsigned". ARM64 is out of scope until hardware/build evidence exists.
- Packaging validation runs on a Windows runner (`windows-latest`) in CI where practical (P12).

## Decision 6 — Architecture and dependency direction
```
electron/main ──(typed IPC)── electron/preload ──(contextBridge)── renderer
renderer:  ui → features → { state, render } → adapters → core/coordinates → core/geometry
                                   schemas (zod) → core types
```
Rules (to be enforced by lint/`dependency-cruiser` in P01):
1. `core/geometry` imports nothing from the project or from Three/React/Electron/astronomy-engine.
2. `core/coordinates` may import only `core/geometry` types.
3. `adapters/*` may import `core/*` and `astronomy-engine`; never React/Three/DOM.
4. `render/*` may import `core/*` types and `three`; never `adapters` or UI.
5. `state/*` holds scientific state (observer, UTC instant, objects, bindings), imports `core` and adapter *interfaces*.
6. `ui/*` and `features/*` may import everything above them in the chain; nothing imports `ui`.
7. The renderer has no Node integration; filesystem and optional local network access exist only as narrow, typed, validated IPC operations.

## Consequences
- Dependency pins are conservative (Vite 7, TS 6) because of tool peer ranges, not because newer versions are bad; revisit when `electron-vite` 6 and `typescript-eslint` support them.
- The astronomy provider is isolated behind a typed adapter, so a validated alternative (e.g. a Skyfield-generated data path) could be added later without touching geometry or UI.

## Amendments

### A1 — P01 verification of the version pins (2026-10-03)
All pins in Decision 2 were installed for real (`npm install`, then `npm ci` from the lockfile) on Node 22.22.0 / npm 10.9.4 without `--force` or `--legacy-peer-deps`; `npm ls` reports no invalid, missing or extraneous packages; typecheck, lint, unit tests, build and the e2e suites pass (see PROGRESS). No pin had to change. Details and additions:

- Added/pinned exactly (no `^`; `.npmrc` has `save-exact=true` and `engine-strict=true`): `eslint` 10.12.0 (peer of `typescript-eslint@8.71.0`: `^8.57 || ^9 || ^10`; engines `^22.13`), `@eslint/js` 10.0.1, `eslint-plugin-react-hooks` 7.1.1, `globals` 17.13.0, `dependency-cruiser` 18.5.0, `@types/node` 24.19.1 (same major as the `@types/node` Electron 44 depends on), `@types/react`/`@types/react-dom` 19.3.0, `@fontsource-variable/inter` and `@fontsource-variable/vazirmatn` 5.3.0.
- Minimum Node therefore is **22.13** (ESLint 10), recorded in `package.json` `engines`.
- `zod` is not installed yet (first needed in P09/P11).
- All runtime libraries (React, Three.js, Zustand, fonts) are bundled by Vite into the renderer, so they live in `devDependencies`; the app has no runtime `node_modules`, and the packaged `app.asar` is about 2 MB.
- `electron-vite@5.0.0` accepts Vite 7.3.6 (peer `^5 || ^6 || ^7`) — the reason for Vite 7 stands. `typescript-eslint@8.71.0` accepts TypeScript 6.0.3 (`<6.1.0`) — the reason for TS 6 stands.
- Electron 44 has **no postinstall**: the binary is downloaded lazily only by the package's own `require('electron')` path (`Downloading Electron binary...`). **Correction (A2):** `electron-vite dev` does not use that path, so a fresh `npm ci` + `npm run dev` fails with "Electron uninstall" — see A2.
- Main and preload are built as CommonJS (no `"type": "module"`): a sandboxed preload cannot be an ES module.
- `npm audit` reports a high-severity advisory (GHSA-ch52-4w7c-c8xp, `http-cache-semantics` via `electron-builder` → `@electron/get` → `got`). It affects the build tool's download client, not the shipped app; the suggested fix (downgrade to `electron-builder@26.5.0`) is not accepted. Re-check when `electron-builder` releases a fix.
- Windows packaging: `electron-builder --win --x64 --dir` works from Linux and produced `release/win-unpacked`; NSIS/portable targets need Windows (the Linux attempt failed with `spawn wine ENOENT`). Real installer/portable builds are therefore **pending on the user's Windows machine** (P01 provides the configuration; P12 owns packaging acceptance).

### A2 — Correction A: reproducible Electron binary setup (2026-10-03)
- Cause (confirmed in source): `electron-vite@5.0.0` `getElectronPath()` (`node_modules/electron-vite/dist/chunks/lib-*.js`) reads `node_modules/electron/path.txt` directly and throws `Error('Electron uninstall')` when it is missing; it never calls the `electron` package's lazy downloader. After `npm ci` there is no `path.txt` because Electron 44 has no postinstall. Reported on the owner's Windows machine; `node .\node_modules\electron\install.js` fixed it.
- Decision: add `npm run setup:electron` (`scripts/setup-electron.mjs`) that runs the package's own `install.js` (same pinned version, `@electron/get` checksum validation untouched), mirrors its "already installed" test so a healthy install is never re-downloaded, verifies the executable by running it headless, and explains failures. Hooked as `predev`, `prestart`, `pretest:e2e:electron`. Deliberately **not** a `postinstall`: `build`, unit tests, lint and packaging stay independent of the binary and of the network.
- Not chosen: setting `ELECTRON_EXEC_PATH` by hand, using a different Electron version, or disabling checksum validation.

### A3 — Correction A: in-app image saving (2026-10-03)
- New bridge operation `saveWindowImage(language)` (now 5 functions). Main process: sender validated, language validated (`fa`/`en`), capture via `webContents.capturePage()` (this window only), native `dialog.showSaveDialog`, atomic write, coarse error codes, serialized requests. No desktop capture, no renderer filesystem access.
- Startup diagnostics (read-only) are written to the log. Content protection, GPU acceleration and Electron security settings were **not** changed; a static test guards against `setContentProtection`, global shortcuts, window-level key interception, desktop capture, transparent/frameless windows and GPU/sandbox switches.

### A4 — P04: astronomy-provider adapter, galactic definition, validation tooling (2026-10-03)
- `astronomy-engine` 2.1.19 is installed with an exact pin. Like the other renderer libraries it is a **devDependency bundled by Vite** into `out/renderer` (ES module build): the installed app has no runtime `node_modules`, and the provider runs offline (renderer and Electron e2e check that no external request is made and that the bundled copy reproduces the installed package's sidereal time).
- Only `src/adapters/astronomyEngine.ts` imports the provider. It returns plain row-major matrices (`Matrix3`), numbers and documented units; provider types never leave the file. The provider's horizontal basis (North, West, Up) is converted to the lab's East/North/Up in exactly one function (`NWU_TO_ENU`). Matrices are read by rotating basis vectors (the provider's `RotateVector` uses the transposed array).
- **Galactic coordinates use our own constant rotation** (`EQJ_TO_GALACTIC` in `src/core/coordinates/frames.ts`): the IAU 1958 system on FK5 J2000 axes with Astropy's FK5 constants (NGP α = 192.8594812065348°, δ = 27.12825118085622°, l(NCP) = 122.9319185680026°). Reason: the provider's `Rotation_EQJ_GAL` is derived from the B1950 constants with the provider's own precession and nutation and differs from the standard FK5-J2000 definition by **8.76″** (measured against Astropy); ours agrees with Astropy to double precision. EQJ axes are treated as FK5 J2000 axes; the residual FK5 ↔ mean-dynamical-J2000 offset (hundredths of an arcsecond) is documented, not modelled.
- Ecliptic: the provider's mean J2000 ecliptic (IAU 2006 obliquity 84381.406″) is used unchanged. Horizontal: provider's EQJ → HOR (true equator of date, apparent sidereal time, geodetic up), no refraction.
- Validation tooling: `tools/validation/generate_frame_fixtures.py` (Python, Astropy 8.0.1 / PyERFA 2.0.1.5 / NumPy 2.1.3, separate venv, never shipped) writes `tests/fixtures/frame-references.json` with provenance; consistent with Decision 4 (Python only as validation tooling).
- Not chosen: the provider's galactic matrix (8.76″ off the standard definition); hand-written precession/nutation (the provider stays the single astronomy model); `src/features` (no feature module was needed yet).

### A5 — P05: Sun/Moon through the adapter, simulation time, Skyfield/DE421 validation (2026-10-03)
- Sun and Moon come only from the existing provider through `src/adapters/astronomyEngine.ts` (`GeoVector`, `Equator(…, ofdate=false, aberration=false)`, `Refraction`, `Illumination`) — no custom orbital formulas. Corrections are recorded per product (Sun light-time corrected; Moon geometric; no aberration, deflection or refraction in directions).
- Simulation time is a pure elapsed-time function (`src/core/time/playback.ts`) driven by a small store and one `requestAnimationFrame` loop in the UI; the observer store keeps the single UTC instant. Per-tick work is ≈ 0.05 ms (frames + 4 body states, measured in Node). During playback, reference grids and traces are moved by object matrices instead of rebuilt; traces are sampled on step-aligned grids through a cancellable, cached, chunked `TraceService` (stale results are discarded).
- Independent references: JPL Horizons was blocked (HTTP 403), so the "pinned Skyfield/JPL validation setup" option of the plan is used: Skyfield 1.55 with JPL DE421 and IERS finals2000A from the pinned PyPI package `skyfield-data` 7.0.0 (checksums recorded). Python stays validation-only (Decision 4).
- Not chosen: a Web Worker for traces (measured cost too small to justify the extra bundle/IPC complexity); aberration toggles (the provider ignores aberration for the Moon, so a toggle would mix products); global time overrides (e.g. forcing ΔT) to improve agreement.

### A6 — P06: observer location, height datum and the world map (2026-10-03)
- One observer model: the observer store keeps a stated `location` (geodetic latitude, east longitude, elevation, datum, geoid undulation) and derives the provider `site` (ellipsoidal height). The map, the numeric fields and named locations all write to it; there is no parallel observer state.
- Height datum: the provider's `terra()` is ellipsoidal (audited and tested), so MSL elevations are converted with a user-supplied geoid undulation (default 0, stated). No geoid grid is bundled (size vs. < 0.1″ effect).
- Map: a 2D plate carrée SVG of Natural Earth 1:110m land (public domain, 5.1.2, bundled; 66 KB derived JSON) rather than a 3D globe — exact click ↔ latitude/longitude mapping, natural seam/pole handling, no extra WebGL context. The celestial sphere stays visible as an inset (same scene, same state).
- Not chosen: live tiles or map APIs (forbidden), a geoid model, GeographicLib (no terrestrial distance tool is offered), automatic time-zone lookup from coordinates (a time zone is a civil choice).


### A7 — P07: first-person observer view and explicit field of view (2026-10-03)
- New pure core module `src/core/view/skyCamera.ts` (allowed by `core-is-pure`): pointing, camera basis on the observer's ENU frame, rectangular perspective FOV (governing axis + aspect), frustum and cone inclusion, sky boundaries, drag. Its own display-state store `src/state/skyViewStore.ts` (persisted as `sal.skyview.v1`), separate from the observer/time store, so camera changes cannot alter scientific state.
- Projection: rectilinear perspective (gnomonic) from the observer — what a camera at the observer records, and the only projection in which great circles are straight lines and a rectangular image is bounded by planes through the eye. A second Three.js scene (`ObserverScene`, one more WebGL context, mounted only in the observer view) renders it, configured from the core model; equality of the two projections is a unit test.
- The first-person view and the external sphere share one display-model builder (`src/ui/sceneModels.ts`) so both draw exactly the same evaluated directions; the FOV trace on the sphere (`FovLayer`) is computed by the same core camera with the measured first-person aspect ratio.
- Layout: a third stage view "Observer view" (grid like the map view); the sphere stays visible as an inset, and "swap" makes the sphere primary with the first-person view as the inset.
- Not chosen: a fisheye/stereographic all-sky view (useful later, but not a rectangular camera FOV), React Three Fiber (Decision 3), deriving parallax from a camera position, using render clipping planes for visibility, a third copy of body/construction data per view.

### A8 — P08: gnomon workspace and deterministic civil-day trace (2026-10-04)
- Pure ENU shadow/civil-day models in `core/gnomon`; metres internally with m/cm/ft at UI boundaries. State settings never write observer/camera/constructions. The existing observer store supplies the current topocentric Sun; no second astronomical observer or independent time state.
- SVG top-down ground and schematic elevation, reusing the existing sphere inset. No third WebGL context, new library or provider. Scientific lengths are independent of drawing radius and SVG pixels.
- Reuse P05 `TraceService` (generation cancellation, chunked sampling, bounded vector cache); each mounted request owns its cancellation lifecycle. Every trace explicitly records the chosen IANA civil day's UTC boundaries, sampling step, observer site, height, model and raw results for P11 export. No line crosses horizon/night/off-scale gaps.
- Solar transit provider search is only a seed because it includes aberration; refine the seed against the same geometric topocentric Sun direction as the gnomon. Discard the provider event's refracted horizontal coordinates.
- Windows verification exposed a pre-existing Electron test assumption: tests inherited the real persistent profile. The test helper now launches each Electron instance with a fresh `--user-data-dir` under ignored workspace `.tmp/electron-e2e` and asserts `app.getPath('userData')` matches. No production main/preload/security changes.

### A9 — P09: declarative presets, live pole and cancellable experiment worker (2026-10-04)
- `sal.preset` v1 uses a small strict runtime allowlist validator in `core/experiments/schema.ts`, including unknown-field rejection, bounded values, IANA zones, earlier-point references and version rejection. No expressions, JavaScript or executable callback fields. Zod was a candidate, never installed: keep the existing dependency set for this bounded contract; reconsider a shared validation library for broader P11 project schemas. Tests cover every catalog entry, invalid/future versions and atomic rejection. This amends the original planned Zod adoption in P09.
- Materialize and evaluate an owned preset clone before publishing state. Keep the first full pre-experiment recovery checkpoint in session memory through subsequent switches/resets; Restore explicitly consumes it and pauses playback. It preserves construction history, transient state, observer, panels, display, cameras and settings. P11 must persist recovery/provenance and implement unsaved-change/close handling; P09 does not claim file recovery.
- The north pole of date is a live `pole-of-date` point binding, resolved by observer context, rather than a fixed horizon vector: changing latitude must not turn a celestial pole into a terrestrial direction. The zenith remains horizon-bound; of-date H/declination initialize inertial EQJ points. Tests verify actual triangle distances and latitude/time behavior, including the southern hemisphere.
- Event scanning (at most 366 one-day windows) and annual civil-clock ephemerides run in a bundled module worker. Hard cancellation terminates CPU work; generations reject queued/stale replies, including replies after terminal completion. The existing P05/P08 trace service remains unchanged. No Node access, new IPC, CSP relaxation, external runtime request, extra provider or WebGL context.
- Not chosen: evaluating user scripts, overwriting unsaved construction without recovery, hard-coded annual seasonal UTC dates, hiding historical DST behind a fixed offset, long synchronous UI searches or adding eclipse simulations before P10.

### A10 — P10: provider eclipse authority, shared drawings and optional local phases (2026-10-04)

- Reuse the P09 bundled module worker/service for two independent finder/local job lifecycles, with hard cancellation, stale-terminal protection and a 30 s limit. Provider APIs have no end parameter; constrain output/scan calls and distinguish no-event from failure. No extra provider, library, WebGL context, IPC or security relaxation.
- Classification/contact authority stays in the adapter's audited provider outputs. The implementation filters fully night-time local solar events, unlike the implication in its declarations. Match returned local peak to the selected occurrence (±18 h); do not substitute its next visible event. Local circumstances invalidate on every site change; below-horizon contacts stay available, absent phases remain absent.
- The existing observer body states form a checked single snapshot for physical angular disks, educational shadow cross-sections and the permanent sphere. P10 temporarily selects geometric topocentric sphere products, preserving user preferences for other views. Label apparent-event versus no-aberration drawing differences; pixels/cone illustrations never reclassify an eclipse. Lunar shadow uses a stated mean Earth +88 km model; coverage colors carry no atmospheric brightness claim.
- Add five historical definitions to the existing declarative v1 catalog (recognized enum extensions, no field migration), retain 16 old definitions and expand recovery to eclipse selection/search/zoom; restoring recalculates site metadata. Durable persistence waits for P11. Exact totality paths need a separately validated solver/data substage.
- P10 audit remediation updates only transitive `http-cache-semantics` 4.2.0 → 4.3.0 within the existing `^4.0.0` requirement; no direct pins, app version or architecture change. See PROGRESS/THIRD_PARTY for advisory exposure and actual registry/verification results.

### A11 — P11: declarative project inputs and native file capabilities (2026-10-04)

- Extend the P09 strict manual validation approach for the first `sal.project` v1 format; no new Zod dependency or direct pin changes. A bounded, exact-field validator checks scientific inputs and stable references before preparation/publication. The project schema is pure core; shared transport is a leaf and Electron imports only shared contracts. Unknown versions never downgrade and no fictitious older project format is migrated.
- Save inputs/provenance, never GPU/provider/derived caches. Recompute observer/construction/events/eclipse products before publication; open paused with fresh undo history. Preserve actual P10 controls and the first pre-preset recovery scene; an explicit profile checkpoint is optional local recovery.
- A per-window native-dialog capability remembers authorized paths. Open adopts a one-use token only after renderer validation, so rejected files cannot poison Save. Same-directory exclusive temporary file + rename protects the previous saved file. A report bundle is a new unique directory published by one rename; previous groups cannot be overwritten.
- Retain/expand the existing image button and share its `capturePage` dependency. Report groups pause/wait/freeze editing and recompute exclusively from an owned snapshot; capture precedes the folder dialog. Full application and centre scientific workspace images have explicit scopes, separate from reopenable JSON.
- Report raw double values and explanatory semantic text, explicit units/products/sites/times/validation, safe CSV text policy and common credential rejection. Node vs Electron transcendental roundoff has a separate 1e-12 scaled reproduction test; raw output is never rounded to enforce cross-runtime byte equality. No external knowledge ingestion, service, packaging or publication in this stage.

### A12 — P12: clean Windows candidate provenance (2026-10-04)

- Retain electron-builder Windows x64 NSIS+portable and existing scientific/UI architecture. Require a clean source checkout for packaging; an explicit SAL_DISTRIBUTION_VERSION sets both compiled renderer and package metadata without staging the owner's independent manifest/lockfile version changes. Record actual Git commit/branch, lockfile hash, tool versions and executable SHA-256. Reproducible inputs/steps do not imply byte-identical timestamped installers.
- Bundle actual installed third-party license texts and Persian user documentation as resources/distribution. Explicit publish never and unsigned status; CI uploads artifacts without creating a public GitHub Release. No auto-updater, certificate or new runtime dependency.
- Test the actual renamed packaged executable from a source-free Unicode distribution directory and separate Unicode profile, no dev server. The NSIS portable wrapper does not relay Playwright's inspector stderr pipe; its smoke harness attaches to the actual child through loopback-only ports and tests offline save/relaunch/open/export. Native dialog answers remain stubs; actual IPC/files/capture execute.
- Do not overwrite an existing owner's installation to achieve NSIS acceptance. Installer/uninstaller execution is pending on a separate Windows account/VM; configuration keeps app data and never treats projects outside installation as disposable. No existing owner profile/installation is used by regressions.


### A16 — Explicit product follow-up (2026-10-16, not stage P16)
User-authorized light/dark application surfaces, workspace layouts/aspects, six-quantity spherical triangle solver and classical orbit input extensions. Existing Electron/React/Zustand/direct Three.js architecture and scientific frame conventions stay. New inverse geometry stays in core; UI preference state never changes numerical data. Scientific canvases retain the light palette; PNG themes stay independent. No new dependencies. Existing satellite.js adapter (already in baseline3ae356f) remains distinct from Astronomy Engine and classical two-body propagation. See PRODUCT_IMPROVEMENTS_2026-10-16.md.
