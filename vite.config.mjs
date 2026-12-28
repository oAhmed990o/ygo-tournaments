// Build: bundles src/ into one self-contained dist/index.html (works offline and from a file),
// and copies public/ (offline worker, manifest, icons) next to it.
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  base: './',
  plugins: [viteSingleFile()],
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2020', minify: true },
});
