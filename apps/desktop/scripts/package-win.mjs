/**
 * Builds the Windows installer: node scripts/package-win.mjs [--dir]
 * --dir stops after the unpacked app, which is faster for a check. See docs/ops/RELEASE_WINDOWS.md.
 */
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as buildInstaller } from 'electron-builder';
import { build as buildMain } from 'esbuild';
import { build as buildRenderer } from 'vite';
import { mainBuildOptions } from './build-main.mjs';
import { noticesText } from './notices.mjs';
import { prepareFfmpeg } from './prepare-ffmpeg.mjs';

if (process.platform !== 'win32') throw new Error('Build the Windows installer on Windows.');

const desktop = resolve(fileURLToPath(import.meta.url), '../..');
process.chdir(desktop);
const require = createRequire(import.meta.url);
const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const staging = join(desktop, 'dist-package');
const appFolder = join(staging, 'app');

const ffmpegVersion = await prepareFfmpeg(join(staging, 'ffmpeg'), join(desktop, '.cache'));
await copyFile('licenses/GPL-3.0.txt', join(staging, 'ffmpeg', 'GPL-3.0.txt'));

await rm('dist', { recursive: true, force: true });
const main = await buildMain({ ...mainBuildOptions, metafile: true });
const files = Object.keys(main.metafile.inputs).map((file) => resolve(file));
await buildRenderer({
  configFile: join(desktop, 'vite.config.ts'),
  plugins: [
    {
      name: 'list-modules',
      generateBundle(_options, bundle) {
        for (const chunk of Object.values(bundle)) if (chunk.type === 'chunk') files.push(...Object.keys(chunk.modules));
      },
    },
  ],
});
await writeFile(join(staging, 'THIRD_PARTY_NOTICES.txt'), noticesText(files, ffmpegVersion), 'utf8');

// Everything is bundled, so the installed app gets its own small package.json and no node_modules.
await rm(appFolder, { recursive: true, force: true });
await mkdir(appFolder, { recursive: true });
await cp('dist', join(appFolder, 'dist'), { recursive: true });
await writeFile(
  join(appFolder, 'package.json'),
  JSON.stringify({
    name: 'creative-studio',
    productName: 'Creative Studio',
    version: manifest.version,
    description: 'Creative Studio video editor',
    author: 'Creative Studio',
    main: 'dist/main/main.js',
  }),
);

const resources = join(desktop, 'dist-installer', 'win-unpacked', 'resources');
await rm(join(desktop, 'dist-installer', 'win-unpacked'), { recursive: true, force: true });
const artifacts = await buildInstaller({
  projectDir: desktop,
  win: process.argv.includes('--dir') ? ['dir'] : ['nsis'],
  x64: true,
  publish: 'never',
  config: {
    extends: join(desktop, 'electron-builder.yml'),
    electronVersion: require('electron/package.json').version,
    // False means that there are no packages to collect. Without it electron-builder finds and copies our build tools.
    beforeBuild: async () => false,
  },
});
if ((await stat(join(resources, 'app.asar'))).size > 10_000_000) throw new Error('app.asar is larger than our own code. Something else was packed.');
for (const file of artifacts.filter((path) => path.endsWith('.exe'))) {
  const hash = createHash('sha256').update(await readFile(file)).digest('hex');
  await writeFile(`${file}.sha256`, `${hash}  ${file.split(/[\\/]/).at(-1)}\n`);
  console.log(`${file}\nSHA-256 ${hash}`);
}
