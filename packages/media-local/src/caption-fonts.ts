import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import type { MeasureText } from './captions-ass';
import { type FontFile, readFont } from './font-file';
import { EMOJI_FONT, TEXT_FONTS, type TextFont } from './text-fonts';

const ALL = [...TEXT_FONTS, EMOJI_FONT];
const fontFolder = () => resolve(import.meta.dirname, '../fonts');

/** Measures text with the files of these fonts. The preview measures with the same files, without kerning too. */
export async function captionMeasure(families: ReadonlySet<string>): Promise<MeasureText> {
  const files = new Map<TextFont, FontFile>();
  for (const font of ALL) if (families.has(font.family)) files.set(font, readFont(await fs.readFile(join(fontFolder(), font.file))));
  const width = (text: string, font: TextFont): number =>
    font.id === 'emoji'
      ? (files.get(font)?.emoji(text) ?? []).reduce((sum, { advance }) => sum + advance, 0)
      : [...text].reduce((sum, letter) => sum + (files.get(font)?.advance(letter.codePointAt(0)!) ?? 0.5), 0);
  return Object.assign(width, { file: (font: TextFont) => files.get(font) });
}

/** FFmpeg cannot read inside the packed app, and a folder next to the export has no path to escape in a filter. */
export async function copyCaptionFonts(target: string, families: ReadonlySet<string>): Promise<void> {
  // The desktop build puts the fonts in the same place next to its bundle.
  const source = fontFolder();
  await fs.mkdir(target, { recursive: true });
  await Promise.all(
    // Emoji are drawn as shapes, so FFmpeg does not need their font.
    TEXT_FONTS.filter(({ family }) => families.has(family)).map(async ({ file }) => fs.writeFile(join(target, file), await fs.readFile(join(source, file)))),
  );
}
