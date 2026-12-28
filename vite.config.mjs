// Build: bundles src/ into one self-contained dist/index.html (works offline and from a file)
// and copies public/ (offline worker, manifest, icons) next to it. scripts/stamp-sw.mjs runs afterwards.
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { pkg, BUILD } from './scripts/version.mjs';

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __APP_BUILD__: JSON.stringify(BUILD) },
  plugins: [viteSingleFile()],
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2020', minify: true },
});
