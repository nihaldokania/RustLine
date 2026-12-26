import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    minify: false, // keep the published code readable
    chunkSizeWarningLimit: 3000,
    rollupOptions: {
      output: {
        // fixed names, so a new build replaces the old files instead of piling up beside them
        entryFileNames: 'assets/rustline.js',
        assetFileNames: 'assets/rustline[extname]',
      },
    },
  },
});
