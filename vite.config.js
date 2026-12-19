import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
    watch: {
      ignored: ['**/public/textures/**', '**/src/data/**'],
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-three': ['three'],
          'vendor-gis': ['leaflet', '@geoman-io/leaflet-geoman-free'],
          'vendor-icons': ['lucide'],
        },
      },
    },
  },
});
