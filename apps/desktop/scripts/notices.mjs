import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ffmpegBuild } from './prepare-ffmpeg.mjs';

const desktop = resolve(fileURLToPath(import.meta.url), '../..');
const LICENSE_FILE = /^(licen[cs]e|copying|notice)/i;
const RULE = '='.repeat(78);

/** The npm package that a bundled source file belongs to, or null for our own code. */
function packageOf(file) {
  const clean = file.split('?')[0].replace(/^\0/, '').split('/').join(sep);
  const at = clean.lastIndexOf(`node_modules${sep}`);
  if (at < 0) return null;
  let folder = dirname(clean);
  while (folder.length > at + 'node_modules'.length) {
    const manifest = join(folder, 'package.json');
    if (existsSync(manifest)) {
      const { name, version, license, author, homepage, repository } = JSON.parse(readFileSync(manifest, 'utf8'));
      // Some packages have inner package.json files that only set the module type.
      if (name && version) return { name, version, license, author, folder, site: homepage ?? repository?.url ?? repository };
    }
    folder = dirname(folder);
  }
  return null;
}

/** Text of the notices file. Only packages whose code ended up in the bundles are listed. */
export function noticesText(files, ffmpegVersion) {
  const packages = new Map();
  for (const file of files) {
    const found = packageOf(file);
    if (found) packages.set(`${found.name}@${found.version}`, found);
  }
  const missing = [];
  const npm = [...packages.keys()].sort().map((key) => {
    const { license, author, folder, site } = packages.get(key);
    if (typeof license !== 'string' || /^(UNLICENSED|UNKNOWN|SEE LICENSE)/i.test(license) || /\bA?GPL/.test(license.replace(/LGPL/g, '')))
      throw new Error(`${key} has the licence "${license}". Check it before shipping.`);
    const texts = readdirSync(folder).filter((name) => LICENSE_FILE.test(name));
    if (texts.length === 0) missing.push(key);
    const body = texts.length
      ? texts.map((name) => readFileSync(join(folder, name), 'utf8').trim()).join('\n\n')
      : `The package names the licence ${license} and has no licence file.\nAuthor: ${typeof author === 'string' ? author : (author?.name ?? 'not stated')}`;
    return `${RULE}\n${key}\nLicence: ${license}${site ? `\n${site}` : ''}\n${RULE}\n\n${body}\n`;
  });
  if (missing.length) console.warn(`No licence file in: ${missing.join(', ')}`);

  const parts = join(desktop, 'licenses', 'ffmpeg');
  const libraries = readdirSync(parts, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const texts = readdirSync(join(parts, entry.name)).map((name) => `--- ${name} ---\n${readFileSync(join(parts, entry.name, name), 'utf8').trim()}`);
      return `${RULE}\n${entry.name} (inside the FFmpeg files)\n${RULE}\n\n${texts.join('\n\n')}\n`;
    });

  const fontFolder = resolve(desktop, '../../packages/media-local/fonts');
  const fonts = readdirSync(fontFolder)
    .filter((name) => /-(OFL|Apache)\.txt$/.test(name))
    .map((name) => `${RULE}\n${name.replace(/-(OFL|Apache)\.txt$/, '')}, a caption font\nLicence: ${name.endsWith('-OFL.txt') ? 'SIL Open Font License 1.1' : 'Apache License 2.0'}\n${RULE}\n\n${readFileSync(join(fontFolder, name), 'utf8').trim()}\n`);

  fonts.push(`${RULE}\nBlazeFace short range, the model that finds faces\nLicence: Apache License 2.0\n${RULE}\n\n${readFileSync(resolve(desktop, '../../packages/media-local/models/BlazeFace-Apache.txt'), 'utf8').trim()}\n`);
  const person = resolve(desktop, '../../packages/media-local/models/person');
  fonts.push(`${RULE}\nMediaPipe Tasks Vision 1.5.0 and the selfie multiclass model, which cut people out\nLicence: Apache License 2.0. Changed for ClipAide: the code that sent usage records was removed.\n${RULE}\n\n${['LICENSE.txt', 'NOTICE.txt'].map((name) => readFileSync(join(person, name), 'utf8').trim()).join('\n\n')}\n`);

  const split = resolve(desktop, '../../packages/media-local/models/split');
  fonts.push(`${RULE}\nONNX Runtime Web and Spleeter, which separate voice and music\nLicence: MIT\n${RULE}\n\n${['LICENSE.txt', 'NOTICE.txt'].map((name) => readFileSync(join(split, name), 'utf8').trim()).join('\n\n')}\n`);

  // The same list that the browser version shows.
  fonts.push(`${RULE}\nMusic\nLicence: CC0 1.0, public domain\n${RULE}\n\n${readFileSync(resolve(desktop, '../web/public/music-licences.txt'), 'utf8').trim()}\n`);

  return [
    'THIRD PARTY NOTICES FOR CLIPAIDE',
    '',
    'ClipAide contains the software below. Each part keeps its own licence.',
    'Electron and Chromium: see LICENSE.electron.txt and LICENSES.chromium.html in the folder of the app.',
    '',
    RULE,
    'FFmpeg',
    'Licence: GNU Lesser General Public License, version 3 or later',
    RULE,
    '',
    'This software uses libraries from the FFmpeg project under the LGPLv3.',
    'ClipAide runs ffmpeg.exe and ffprobe.exe as separate programs. You may replace the files in',
    'resources\\ffmpeg\\bin with your own build of FFmpeg, or set FFMPEG_PATH and FFPROBE_PATH to other files.',
    '',
    `Build: ${ffmpegBuild.name}`,
    `From: ${ffmpegBuild.url}`,
    `SHA-256 of that zip: ${ffmpegBuild.sha256}`,
    `Source code of FFmpeg: ${ffmpegBuild.sourceUrl}`,
    `Build scripts, with the address and exact version of every library: ${ffmpegBuild.buildScriptsUrl}`,
    'FFmpeg is a trademark of Fabrice Bellard, originator of the FFmpeg project.',
    '',
    ffmpegVersion.trim(),
    '',
    `The licence text is in resources\\ffmpeg\\LICENSE.txt and below. The GNU General Public License version 3, which it`,
    'refers to, is in resources\\ffmpeg\\GPL-3.0.txt.',
    '',
    ...libraries,
    RULE,
    'Speech recognition, only if you download it from inside the app',
    RULE,
    '',
    'whisper.cpp b5130, MIT licence, Copyright (c) 2023-2026 The ggml authors, https://github.com/ggml-org/whisper.cpp',
    'Whisper small model for English, MIT licence, Copyright (c) 2022 OpenAI, https://github.com/openai/whisper',
    '',
    ...fonts,
    ...npm,
  ].join('\r\n').replace(/\r?\n/g, '\r\n');
}
