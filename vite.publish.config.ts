import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'node24', outDir: '.tmp/publish-report-tool', emptyOutDir: true,
    lib: { entry: 'scripts/publish-report.ts', formats: ['es'], fileName: () => 'publish-report.mjs' },
    minify: false, rollupOptions: { external: [/^node:/] } },
});
