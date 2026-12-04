import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  base: './',
  plugins: [react()],
  resolve: {
    // Use contract sources directly so the renderer never depends on a stale CommonJS build.
    alias: { '@acp/contracts': resolve(__dirname, '../../packages/contracts/src/index.ts') },
    dedupe: ['react', 'react-dom', '@tanstack/react-query'],
  },
  server: { port: 5173, strictPort: true },
  build: {
    outDir: resolve(__dirname, 'dist/renderer'),
    emptyOutDir: true,
    target: 'chrome140',
    sourcemap: true,
  },
});
