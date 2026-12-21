import { defineConfig } from 'vitest/config';

// The web page lives in web/; it imports the simulator straight from src/ so the page and the
// reports always run the same engine. base './' makes the build work under any GitHub Pages path.
export default defineConfig({
  root: 'web',
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  worker: { format: 'es' },
  // Tests live in src/ and web/; run them from the repo root, not from web/.
  test: { root: '.' },
});
