import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Bundles scripts/geometry-report.ts (and the pure geometry core it imports) for plain Node — no extra runtime tools.
export default defineConfig({
  logLevel: 'warn',
  build: {
    ssr: resolve(__dirname, 'scripts/geometry-report.ts'),
    outDir: resolve(__dirname, '.tmp/geometry-report'),
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { format: 'es', entryFileNames: 'geometry-report.mjs' } },
  },
});
