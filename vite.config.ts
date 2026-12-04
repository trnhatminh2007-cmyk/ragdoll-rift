import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  base: './',
  esbuild: {
    drop: mode === 'production' ? ['console', 'debugger'] : [],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
  },
}));
