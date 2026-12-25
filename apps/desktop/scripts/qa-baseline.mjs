/**
 * Builds the committed (HEAD) desktop app into a scratch folder so "before" screenshots can be compared with the
 * working tree. Usage: node scripts/qa-baseline.mjs <scratch-dir>. Never writes inside the repository.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const target = process.argv[2] ? resolve(process.argv[2]) : null;
if (!target) throw new Error('Pass a scratch directory');
const src = join(target, 'src');
const out = join(target, 'app');
mkdirSync(src, { recursive: true });

const tar = join(target, 'head.tar');
const paths = ['apps/desktop/src', 'packages/ui/src', 'packages/contracts/src', 'packages/media-local/src'];
execFileSync('git', ['-C', repo, 'archive', '--format=tar', '-o', tar, 'HEAD', ...paths]);
execFileSync('tar', ['-xf', 'head.tar', '-C', 'src'], { cwd: target });

const modules = (pkg) => join(repo, pkg, 'node_modules');
const nodePaths = ['apps/desktop', 'packages/ui', 'packages/media-local', 'packages/contracts'].map(modules);
const alias = {
  '@acp/contracts': join(src, 'packages/contracts/src/index.ts'),
  '@acp/media-local': join(src, 'packages/media-local/src/index.ts'),
};

await esbuild({
  entryPoints: {
    'main/main': join(src, 'apps/desktop/src/main/main.ts'),
    'preload/preload': join(src, 'apps/desktop/src/preload/preload.ts'),
  },
  outdir: join(out, 'dist'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron'],
  alias,
  nodePaths,
});

const dep = (pkg, name) => join(modules(pkg), name);
await vite({
  configFile: false,
  root: join(src, 'apps/desktop/src/renderer'),
  base: './',
  logLevel: 'warn',
  plugins: [react()],
  resolve: {
    alias: [
      { find: '@acp/ui/styles.css', replacement: join(src, 'packages/ui/src/styles.css') },
      { find: /^@acp\/ui$/, replacement: join(src, 'packages/ui/src/index.ts') },
      { find: /^@acp\/contracts$/, replacement: alias['@acp/contracts'] },
      { find: /^react$/, replacement: dep('apps/desktop', 'react') },
      { find: /^react\/(.*)$/, replacement: `${dep('apps/desktop', 'react')}/$1` },
      { find: /^react-dom$/, replacement: dep('apps/desktop', 'react-dom') },
      { find: /^react-dom\/(.*)$/, replacement: `${dep('apps/desktop', 'react-dom')}/$1` },
      { find: '@tanstack/react-query', replacement: dep('apps/desktop', '@tanstack/react-query') },
      { find: /^zod$/, replacement: dep('packages/contracts', 'zod') },
    ],
  },
  build: { outDir: join(out, 'dist/renderer'), emptyOutDir: true, target: 'chrome140' },
});

writeFileSync(
  join(out, 'package.json'),
  JSON.stringify({ name: 'acp-baseline', version: '0.1.0', main: 'dist/main/main.js' }, null, 2),
);
console.log(JSON.stringify({ ok: true, app: out }));
