import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '127.0.0.1',
    port: 5199,
    strictPort: true,
  },
  build: {
    // Phaser is a single large runtime; the warning threshold is raised, not the size hidden.
    chunkSizeWarningLimit: 1600,
  },
});
