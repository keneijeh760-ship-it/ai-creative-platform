import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const at = (path: string) => resolve(import.meta.dirname, path);

/**
 * The page may only talk to its own origin, so a bug or a bad dependency cannot send footage anywhere.
 * Added to production builds only: the dev server needs inline scripts and a socket.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' },
    ],
  };
}

/**
 * The project store and the timeline rules are the desktop ones, imported from source. They only touch Node through
 * three modules, which are replaced here. Every file operation goes through the injected file system, never these.
 */
const alias = {
  '@acp/contracts': at('../../packages/contracts/src/index.ts'),
  '@acp/media-local': at('src/shims/media-local.ts'),
  'node:crypto': at('src/shims/node-crypto.ts'),
  'node:fs': at('src/shims/node-fs.ts'),
  'node:path': at('src/shims/node-path.ts'),
};

export default defineConfig({
  base: './',
  plugins: [react(), contentSecurityPolicy()],
  resolve: { alias, dedupe: ['react', 'react-dom'] },
  worker: { format: 'es' },
  server: { port: 4310, strictPort: true },
  preview: { port: 4311, strictPort: true },
  build: {
    target: ['chrome120', 'firefox130', 'safari17'],
    sourcemap: false,
    // Download managers take over requests for an .mp3 and leave the page with nothing.
    rollupOptions: { output: { assetFileNames: (asset) => `assets/[name]-[hash]${asset.names.some((name) => name.endsWith('.mp3')) ? '.music' : '[extname]'}` } },
  },
});
