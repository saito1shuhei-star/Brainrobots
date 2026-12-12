import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: command === 'serve' ? '/' : '/Brainrobots/',
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          tiles3d: ['3d-tiles-renderer'],
        },
      },
    },
  },
}));
