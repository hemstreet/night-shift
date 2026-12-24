import { defineConfig } from 'vite';

export default defineConfig({
  // The page also works in a folder of a site.
  base: './',
  // With source maps, breakpoints work in the real code, on the public page too.
  build: { target: 'es2022', chunkSizeWarningLimit: 900, sourcemap: true },
});
