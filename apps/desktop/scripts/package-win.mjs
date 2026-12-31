/**
 * Builds the Windows installer: node scripts/package-win.mjs [--dir | --store]
 * --dir stops after the unpacked app, which is faster for a check. --store makes the package for the Microsoft Store
 * and needs the three values that Partner Center shows for the app. See docs/ops/RELEASE_WINDOWS.md.
 */
import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build as buildInstaller } from 'electron-builder';
import { build as buildMain } from 'esbuild';
import { build as buildRenderer } from 'vite';
import { copyShared, mainBuildOptions } from './build-main.mjs';
import { noticesText } from './notices.mjs';
import { prepareFfmpeg } from './prepare-ffmpeg.mjs';

if (process.platform !== 'win32') throw new Error('Build the Windows installer on Windows.');

const forStore = process.argv.includes('--store');
const { STORE_IDENTITY_NAME: identityName, STORE_PUBLISHER: publisher, STORE_PUBLISHER_NAME: publisherDisplayName } = process.env;
if (forStore && !(identityName && publisher && publisherDisplayName))
  throw new Error('Set STORE_IDENTITY_NAME, STORE_PUBLISHER and STORE_PUBLISHER_NAME to the values under Product identity in Partner Center.');

const desktop = resolve(fileURLToPath(import.meta.url), '../..');
process.chdir(desktop);
const require = createRequire(import.meta.url);
const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const staging = join(desktop, 'dist-package');
const appFolder = join(staging, 'app');

const ffmpegVersion = await prepareFfmpeg(join(staging, 'ffmpeg'), join(desktop, '.cache'));
await copyFile('licenses/GPL-3.0.txt', join(staging, 'ffmpeg', 'GPL-3.0.txt'));

await rm('dist', { recursive: true, force: true });
copyShared();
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
    name: 'clipaide',
    productName: 'ClipAide',
    version: manifest.version,
    description: 'ClipAide video editor',
    author: 'ClipAide',
    main: 'dist/main/main.js',
  }),
);

const resources = join(desktop, 'dist-installer', 'win-unpacked', 'resources');
await rm(join(desktop, 'dist-installer', 'win-unpacked'), { recursive: true, force: true });
const artifacts = await buildInstaller({
  projectDir: desktop,
  win: [process.argv.includes('--dir') ? 'dir' : forStore ? 'appx' : 'nsis'],
  x64: true,
  publish: 'never',
  config: {
    extends: join(desktop, 'electron-builder.yml'),
    electronVersion: require('electron/package.json').version,
    // False means that there are no packages to collect. Without it electron-builder finds and copies our build tools.
    beforeBuild: async () => false,
    ...(forStore ? { appx: { identityName, publisher, publisherDisplayName, applicationId: 'ClipAide', displayName: 'ClipAide', backgroundColor: '#161617', languages: ['en-US'], artifactName: 'ClipAide-Store-${version}-x64.${ext}' } } : {}),
  },
});
const own = await readdir(join(appFolder, 'dist'), { recursive: true, withFileTypes: true });
const sizes = await Promise.all(own.filter((entry) => entry.isFile() && !entry.name.endsWith('.map')).map(async (entry) => (await stat(join(entry.parentPath, entry.name))).size));
if ((await stat(join(resources, 'app.asar'))).size > sizes.reduce((sum, size) => sum + size, 1_000_000)) throw new Error('app.asar is larger than our own code and media. Something else was packed.');
for (const file of artifacts.filter((path) => /\.(exe|appx)$/.test(path))) {
  const hash = createHash('sha256').update(await readFile(file)).digest('hex');
  await writeFile(`${file}.sha256`, `${hash}  ${file.split(/[\\/]/).at(-1)}\n`);
  console.log(`${file}\nSHA-256 ${hash}`);
}
