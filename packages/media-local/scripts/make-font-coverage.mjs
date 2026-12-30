// Writes the list of characters of every font that ships. Run it again after adding or changing a font:
// node packages/media-local/scripts/make-font-coverage.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { packCharacters, readFont } from '../src/font-file.ts';
import { EMOJI_FONT, TEXT_FONTS } from '../src/text-fonts.ts';

const here = (path) => new URL(path, import.meta.url);
const fonts = [...TEXT_FONTS, EMOJI_FONT];
const rows = fonts.map(({ id, file }) => `  ${id}: '${packCharacters(readFont(readFileSync(here(`../fonts/${file}`))).characters)}',`);
writeFileSync(
  here('../src/font-coverage.ts'),
  `/** Made by scripts/make-font-coverage.mjs. The characters of each font: how many to skip and how many follow, in base 36. */\nexport const FONT_CHARACTERS: Record<string, string> = {\n${rows.join('\n')}\n};\n`,
);

// The licences the browser editor shows. The desktop app makes its own list from the same files.
const name = (file) => file.split('-')[0].replace(/(?<=[a-z])(?=[A-Z])/g, ' ').replace('Tik Tok', 'TikTok').replace('EBGaramond', 'EB Garamond').replace('DMSerif', 'DM Serif').replace('Clip Aide', 'ClipAide');
const licence = (file) => ['OFL', 'Apache'].map((kind) => `${file.split('-')[0]}-${kind}.txt`).find((path) => {
  try {
    return readFileSync(here(`../fonts/${path}`));
  } catch {
    return false;
  }
});
// Two files of one family share a licence.
const files = [...new Map(fonts.map(({ file }) => [file.split('-')[0], file])).values()];
const texts = files.map((file) => `== ${name(file)} ==\n\n${readFileSync(here(`../fonts/${licence(file)}`), 'utf8').replace(/\r\n/g, '\n').trim()}\n`);
writeFileSync(here('../../../apps/web/public/font-licences.txt'), `The caption fonts in this folder are used under the licences below.\n\n${texts.join('\n')}`);
