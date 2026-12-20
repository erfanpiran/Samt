# ADR-0015: On-Screen Canvas Appearance & Print-Safe Export Themes

- **Status:** Accepted (Stage P16, 2026-12-19)
- **Supersedes:** Earlier chrome-only theming clauses in `CLAUDE.md` and `docs/PRODUCT_SPEC.md` §4 (2026-10-16 amendment).
- **Related:** `src/shared/appearance.ts`, `src/render/appearance.ts`, `src/render/SphereScene.ts`, `src/render/ObserverScene.ts`, `src/render/SceneExport.ts`, `src/ui/components/SceneExportPanel.tsx`.

## Context

The repository originally mandated a permanent `#ffffff` scientific canvas regardless of application theme, time of day, or eclipse state. The 2026-10-16 product pass added light/dark **chrome** surfaces while leaving Three.js viewports white.

The subsequent Nov 2 QoL pass introduced a unified `light` / `dark` / `red` (observing red, configurable intensity in `[0.6, 1.0]`) appearance model applied across both application chrome and on-screen Three.js viewports via `sceneInk()` and `applySceneAppearance()`, so night/planetarium users and dark-adapted observers do not get blinded by a white globe. However, that conflicted with the written contract in `CLAUDE.md` and `docs/PRODUCT_SPEC.md`, and `SceneExportPanel` previously defaulted to `transparent` rather than a print-safe light background.

## Decision

1. **On-screen 3D viewports (`SphereScene`, `ObserverScene`) follow the user's explicit appearance theme (`light` | `dark` | `red`):**
   - `light` remains the initial default for new profiles (`#ffffff` scientific sheet).
   - `dark` and `red` remap viewport backgrounds and line/annotation hues through `sceneInk()` in `src/shared/appearance.ts` for night/planetarium usability.
   - `red` tokens are strictly bounded (`R ≥ 2·G` and `R ≥ 2·B` across intensities `0.6–1.0`) to preserve dark adaptation.
   - Simulated astronomy conditions (nighttime, eclipses, below-horizon bodies) **never** trigger automatic theme changes.
   - Theme remapping is strictly presentational: it never mutates geometry, vectors, coordinate bases, epochs, or scientific readouts.

2. **Exported scientific figures (`SceneExport`) default to print-safe `light`:**
   - `SceneExportPanel` opens with `Scientific light` (`#ffffff`) selected by default.
   - Users retain explicit opt-in choices for `dark`, `transparent`, `color` (custom hex), and `current` (captures the active on-screen appearance including observing red).
   - Full-window screenshot (`Save app image`) captures the active window exactly as displayed.

3. **No scientific or schema coupling:**
   - Appearance preferences live solely in `sal.ui.v1` and are never embedded in `sal.preset`, `sal.project`, or CSV/Markdown scientific outputs.

## Consequences

- `CLAUDE.md` and `docs/PRODUCT_SPEC.md` now reference ADR-0015 instead of contradicting `src/render/appearance.ts`.
- Automated tests enforce both red-channel discipline (`tests/unit/appearance.test.ts`), scene-reuse invariance across theme switches (`tests/e2e/qol.spec.ts`), and independent export-theme fidelity (`tests/e2e/scene-export.spec.ts`, `tests/e2e/electron-scene-export.spec.ts`, `tests/e2e/product-workspace.spec.ts`).
- `SceneExport` tests explicitly select `transparent` when verifying alpha channels.
