/**
 * Dependency-direction rules (docs/adr/0001-stack-and-architecture.md, Decision 6).
 *   core/geometry <- core/coordinates <- adapters <- state <- features/render <- ui
 * The core never imports render, UI, Electron, React, Three.js or an astronomy provider.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'core-is-pure',
      comment: 'src/core must not import rendering, UI, state, adapters, Electron, React or Three.js.',
      severity: 'error',
      from: { path: '^src/core' },
      to: { path: ['^src/(render|ui|state|adapters|features)', '^electron', 'node_modules/(react|react-dom|three|electron|zustand|astronomy-engine|satellite\\.js)'] },
    },
    {
      name: 'geometry-is-standalone',
      comment: 'src/core/geometry may import only itself.',
      severity: 'error',
      from: { path: '^src/core/geometry' },
      to: { path: '^src/(?!core/geometry)' },
    },
    {
      name: 'render-only-core-and-shared',
      comment: 'src/render depends on core and shared types, never on UI, state, adapters or Electron.',
      severity: 'error',
      from: { path: '^src/render' },
      to: { path: ['^src/(ui|state|adapters|features)', '^electron'] },
    },
    {
      name: 'adapters-no-ui-or-render',
      comment: 'Adapters (astronomy providers) never import UI, rendering, state or React/Three.js.',
      severity: 'error',
      from: { path: '^src/adapters' },
      to: { path: ['^src/(ui|render|state)', 'node_modules/(react|react-dom|three)'] },
    },
    {
      name: 'state-no-ui-or-render',
      comment: 'State imports core/shared (and adapter interfaces), never UI components or rendering.',
      severity: 'error',
      from: { path: '^src/state' },
      to: { path: ['^src/render', '^src/ui/components', '^electron'] },
    },
    {
      name: 'nothing-imports-ui-entry',
      comment: 'Only the renderer entry (src/main.tsx) imports the UI root.',
      severity: 'error',
      from: { path: '^src', pathNot: ['^src/main\\.tsx$', '^src/ui'] },
      to: { path: '^src/ui/App' },
    },
    {
      name: 'renderer-has-no-electron-or-node',
      comment: 'The renderer never imports Electron or Node built-ins; it talks to the main process through the preload bridge.',
      severity: 'error',
      from: { path: '^src' },
      to: { dependencyTypes: ['core'], path: '^(node:)?(fs|path|os|child_process|net|http|https|crypto|url)$' },
    },
    {
      name: 'renderer-no-electron-package',
      severity: 'error',
      from: { path: '^src' },
      to: { path: 'node_modules/electron/' },
    },
    {
      name: 'electron-main-no-renderer',
      comment: 'Main/preload code may import only src/shared.',
      severity: 'error',
      from: { path: '^electron' },
      to: { path: '^src/(?!shared)' },
    },
    {
      name: 'shared-is-leaf',
      comment: 'src/shared contains pure contracts and imports nothing from the project.',
      severity: 'error',
      from: { path: '^src/shared' },
      to: { path: '^(src/(?!shared)|electron)' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.test.json' },
    exclude: { path: '\\.d\\.ts$' },
  },
};
