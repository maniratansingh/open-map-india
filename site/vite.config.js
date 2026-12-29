import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Builds into ../ui (assets) and ../index.html (entry) so GitHub Pages can keep
// serving from the repository root while the source stays in site/.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8000',
    },
  },
  build: {
    outDir: '../ui',
    assetsDir: 'assets',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 950,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('maplibre-gl')) return 'maplibre';
          if (id.includes('@adit_firdaus') || id.includes('react-icons') || id.includes('motion')) return 'may-ui';
          if (id.includes('/react') || id.includes('/scheduler')) return 'react';
          return 'vendor';
        },
      },
    },
  },
});
