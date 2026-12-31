import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpSync } from 'node:fs';
import { build, context } from 'esbuild';

/** Bundles the Electron main process and preload script (both CommonJS, Electron provided at runtime). */
export const mainBuildOptions = {
  entryPoints: { 'main/main': 'src/main/main.ts', 'main/split-worker': 'src/main/split-worker.ts', 'preload/preload': 'src/preload/preload.ts' },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  // The public address of our AI server. Not a secret. Empty means this build has no AI service.
  define: { 'import.meta.dirname': '__dirname', 'process.env.ACP_BUILD_AI_SERVER_URL': JSON.stringify(process.env.ACP_AI_SERVER_URL ?? '') },
  sourcemap: true,
  logLevel: 'info',
};

/** Files the main process reads itself. The renderer gets its own copies from Vite. */
export function copyShared() {
  for (const folder of ['fonts', 'sounds', 'music', 'stickers'])
    cpSync(fileURLToPath(new URL(`../../../packages/media-local/${folder}`, import.meta.url)), fileURLToPath(new URL(`../dist/${folder}`, import.meta.url)), { recursive: true });
  // Only what runs the networks. The networks themselves are fetched when somebody wants them.
  for (const name of ['ort.wasm.bundle.min.mjs', 'ort-wasm-simd-threaded.wasm'])
    cpSync(fileURLToPath(new URL(`../../../packages/media-local/models/split/${name}`, import.meta.url)), fileURLToPath(new URL(`../dist/separate/${name}`, import.meta.url)));
}

export function watchMain(onRebuild) {
  copyShared();
  return context({
    ...mainBuildOptions,
    plugins: [{ name: 'notify', setup: (b) => b.onEnd((r) => r.errors.length === 0 && onRebuild()) }],
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  copyShared();
  await build(mainBuildOptions);
}
