import { defineConfig } from 'vite';
// Relative base so the build runs from any folder or static host.
// HMR is off: a reload mid-stage would throw away the run in progress.
export default defineConfig({
  base: './',
  server: { port: 5173, strictPort: true, hmr: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, assetsInlineLimit: 8192 },
});
