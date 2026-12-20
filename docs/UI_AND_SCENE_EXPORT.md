# UI input layout and independent sphere PNG export

Follow-up requested by the owner, 2026-10-08. Branch: `claude/brave-davinci-y85apz`, starting HEAD `705d2618ab3e977270406fda72e54f82bf274b4e`. This is source work after P15, not a release. Existing Stellarium follow-up edits and the owner's package version 0.1.4 edits are retained. No scientific core/provider changes.

## Using the controls

1. **Save app image** in the header still captures the full application content, including panels (not the OS title bar). Its dropdown can still capture a screenshot of the centre workspace. These remain Electron `capturePage` screenshots at the window's resolution.
2. **Export sphere…** is a separate header action. It snapshots the external celestial sphere, including when that sphere is an inset in another view. It does not export the map, first-person sky, gnomon diagram, or whole UI.
3. Choose 16:9 (slide), 4:3 (classroom), 1:1, 4:5 or 9:16 (post/presentation), or custom pixel dimensions. Resolution presets specify the long edge: 1280, 1920, 2560, 3840. Width/height follow the selected ratio; custom allows both independently.
4. Choose scientific light, dark, transparent/presentation, or a custom background colour. These affect the file only. Transparent PNG has zero alpha in empty space, an opaque sphere surface, and antialiased geometry/glyph edges. It is not a white background converted after capture. No logo/watermark is added.
5. Set composition scale and horizontal/vertical offsets. **Reset composition · fit sphere** centres and fits the sphere while keeping its captured viewing angle. These controls never write to the live camera.
6. Generate a preview, inspect it, then save scene PNG. Changing settings invalidates the preview and disables save until regenerated. Preview is a smaller render of the same snapshot; save renders at the requested resolution. Reopen the panel to capture changes made since opening. Time playback is not silently paused or modified.
7. In Observer view, **Observer information** toggles the panel. The reserved panel area is retained so neither viewport dimensions/aspect nor cameras move. The button remains accessible outside the panel.
8. In Inspector → Display, **Coordinate labels: decimal places** offers automatic (previous per-field precision) or 0–8 decimal places. It applies to point/pole coordinates, Sun/Moon RA/Dec and altitude, map location/hover including DMS seconds, observer pointing, camera centre, gnomon bearings and experiment/eclipse coordinate readouts. Scientific constants, SVG axis ticks and non-coordinate measurements keep their existing formatting. Inputs, provider values, project data, CSV/report precision and geometry remain independent.

## Architecture

`HeaderBar → SceneExportPanel → sphereSceneRegistry → SphereScene.createExportSnapshot → SceneExportSnapshot.render → PNG → labBridge.saveSceneImage → validated IPC → native save dialog → atomic write`.

The live scene uses an opaque WebGL canvas and several HTML overlays. Capturing only that canvas would lose construction points, Sun/Moon symbols, FOV centre and text. Export therefore clones the scene geometry/materials and orthographic camera, and collects **model data** from LabelLayer, ConstructionLayer, BodyLayer and FovLayer. It never reads/rasterizes overlay DOM. Text and markers become CanvasTexture sprites rendered through Three.js in a second pass; the 2D canvas is only a glyph/marker texture source. All geometry, clipping planes, selected-object highlights, back-side visibility and evaluated directions come from the existing scene/models.

Rendering uses a detached RGBA WebGLRenderer (`alpha: true`, antialiasing requested, explicit clear alpha, pixel ratio 1), a proportional orthographic frustum, and PNG encoding from that framebuffer. The sphere remains circular for different aspect ratios. Export materials/sprites are independent of the live materials and UI theme. Text uses the bundled fonts after `document.fonts.ready`. Renderer, context, textures and temporary materials are released after each render; frozen geometry/materials are released on close/unmount.

Limits are 64–4096 px per side and 8,388,608 total pixels. The rendering context's texture/renderbuffer/viewport limits are also checked. Drawing-buffer size, shader failures, GL errors and context loss produce a recoverable error. Allocation failure is device-dependent: this conservative cap is not a guarantee of available VRAM. PNG transport is limited to 40 MiB, with signature/IHDR/dimension checks before native decode, trusted-renderer checks, no renderer-supplied paths, a per-window busy lock and atomic writes. The original window-capture IPC remains separate.

Reference: the installed Three.js 0.186.1 source/types and official [WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer.html) / [CanvasTexture](https://threejs.org/docs/pages/CanvasTexture.html) contracts.

## Input inventory and overflow findings

| Input/readout owner | Values audited |
|---|---|
| FrameFields / NumericInput / ConstructionInspector | Four coordinate frames, RA hours/degrees, declination, angular radius, physical radius and unit, point/pole/length/area value boxes |
| TimeObserverBar / PlaybackControls | UTC/local placeholders, observer latitude/longitude (including DMS), height and datum, timeline range, speed/step/window selects |
| LocationCard / MapView | Geoid undulation in metres, terrestrial coordinates, geocentric radius (a readout, not an editable Earth model), geographic DMS hover |
| ObserverPanel / FirstPersonView / InspectorPanel / BodiesPanel | Azimuth/altitude drafts, FOV/cone ranges, inclusion angles, camera and body readouts |
| GnomonView | Height/radius with unit, date/time range, bearing/altitude and length readouts |
| ExperimentsView / EclipseView | Years, date/time inputs, coordinate readouts, eclipse zoom and table values |
| StellariumPanel / SceneExportPanel | Port spinbutton; export dimensions, scale, offsets, colour and ratio settings |

The original CSS combined fixed input widths with implicit grid/flex minimum sizes and globally non-wrapping `.num` readouts. Unit fields also used inline text/input/unit flows. Container-specific exceptions (84/88/96/120 px) did not provide a common contract. The absolute stage toolbar could cover card headings/fields at narrow widths.

Baseline measurement did **not** reproduce input overflow with the default data at supported 1000×640 and 1360×860 sizes; it did reproduce the first-person value box and eclipse range extending beyond their containers at an 800 px stress width, below the native window minimum. Toolbar overlap was visible at 1000 px. We do not claim every reported field was broken under the defaults.

Shared fixes establish zero minimum inline sizes and bounded controls, one flexible grid column for fields, wrapping readouts/errors/labels (inputs themselves keep one horizontally editable line), explicit LTR numeric/date/time editing with RTL labels, and a flex input/unit row for gnomon lengths. Native spinbuttons are retained. Invalid physical radius drafts now have an accessible error and retain the last valid model value. Stage controls wrap in reserved rows instead of covering map/observer controls. A compact header caption prevents the export action from shrinking the English 1000 px gnomon diagram below its existing usable minimum.

## Validation record

See the dated entry in PROGRESS.md for final executed commands and counts. Machine evidence is under `.tmp/ui-export-*.log`; images/real PNG files are under `.tmp-screenshots/ui-export-2026-10-08/` and `.tmp/scene-export-electron/` (ignored local artifacts).

Final results: 600 unit tests in 53 files, 91 renderer tests, 41 native Electron tests passed; no skips/retries in the final e2e suites. Typecheck, ESLint, dependency boundaries and build passed. Export PNGs include 1920×1080, 3840×2160 and 720×1280, including browser deviceScaleFactor 2. Native runs used software WebGL; they verify real Electron IPC/dialog orchestration/PNG writes, not a physical GPU.

Automatic checks cover bounded form/readout rectangles in fa/en at 1000×640 and 1360×860 across all six views, long negative coordinates, invalid drafts, native numeric keyboard increments, empty datetime placeholders, precision's scientific-state invariance, and panel-toggle camera/aspect invariance. PNG tests decode actual bytes, check dimensions and alpha, dark/custom-colour corners, label-dependent image differences after HTML overlays are removed, size-error recovery, ratio/reset behaviour, and no live camera/model/resource changes. Native tests exercise saving, cancellation, failed writes, malformed IPC input and the retained full-window screenshot path.

## Manual review and limits

For your installed app, rebuild/start this checkout first (`npm.cmd run build`, then `npm.cmd run start` in PowerShell); the existing packaged/installed executable is not updated by source edits. Choose a non-default sphere angle, enable a few reference guides, add a labelled point/arc, and open Export sphere. Save transparent PNG and place it over both a coloured slide and white background in your presentation editor. Confirm the outline, fine lines, Persian shaping and your particular label placement at final presentation scale. Try dark/light and portrait ratios; reset composition, close, and verify the live viewpoint is unchanged. Full-app image should still include all panels.

Hardware GPU exhaustion, driver-specific antialiasing quality, non-100% Windows display scaling and every possible dense/long-label overlap remain device/visual checks. Existing label placements are preserved; export does not introduce an automatic collision-avoidance layout. Browser/automated Electron runs and visual inspection of their files are not a claim that every installed build or physical GPU has been tested.

## Files changed for these two UI requests

- Shared layout/preferences: `src/ui/styles.css`, `src/state/labStore.ts`, `src/ui/format.ts`, `src/ui/i18n/messages.ts`.
- Readout/control consumers: `src/ui/components/{BodiesPanel,ConstructionInspector,EclipseView,ExperimentsView,FirstPersonView,GnomonView,HeaderBar,InspectorPanel,LocationCard,MapView,ObserverPanel,SaveImageButton,SceneView}.tsx`.
- Export UI/model/rendering: `src/ui/components/SceneExportPanel.tsx`, `src/ui/sceneRegistry.ts`, `src/render/SceneExport.ts`, `src/render/{SphereScene,LabelLayer,ConstructionLayer,BodyLayer,FovLayer}.ts`, `src/shared/sceneExport.ts`.
- Native transport: `src/shared/bridge.ts`, `electron/preload/index.ts`, `electron/main/{ipc,saveImageDeps,sceneImage}.ts`.
- Tests/config: `playwright.config.ts`, `tests/unit/sceneExport.test.ts`, `tests/e2e/{input-layout,scene-export,electron-scene-export,electron-save-image,electron}.spec.ts`.
- Documentation: this file, `README.md`, `docs/PROGRESS.md`.

Pre-existing Stellarium/report/version edits are intentionally excluded from this change list.
