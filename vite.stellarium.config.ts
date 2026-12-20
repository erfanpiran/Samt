import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'node24', outDir: '.tmp/stellarium-live-tool', emptyOutDir: true,
    lib: { entry: 'scripts/stellarium-live.ts', formats: ['es'], fileName: () => 'stellarium-live.mjs' },
    minify: false, rollupOptions: { external: [/^node:/] } },
});
