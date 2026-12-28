import { defineConfig } from 'vitest/config';

// The web page lives in web/; it imports the simulator straight from src/ so the page and the
// reports always run the same engine. base './' makes the build work under any GitHub Pages path.
export default defineConfig({
  root: 'web',
  base: './',
  build: { outDir: '../dist', emptyOutDir: true },
  worker: { format: 'es' },
  // Tests live in src/ and web/; run them from the repo root, not from web/.
  // Some tests play whole eight-player games, which can pass the usual 5 seconds on a slow machine.
  test: { root: '.', testTimeout: 60_000 },
});
