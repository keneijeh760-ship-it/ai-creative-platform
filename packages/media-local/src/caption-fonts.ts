import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import { TEXT_FONTS } from './frame-layout';

/** FFmpeg cannot read inside the packed app, and a folder next to the export has no path to escape in a filter. */
export async function copyCaptionFonts(target: string, families: ReadonlySet<string>): Promise<void> {
  // The desktop build puts the fonts in the same place next to its bundle.
  const source = resolve(import.meta.dirname, '../fonts');
  await fs.mkdir(target, { recursive: true });
  await Promise.all(
    TEXT_FONTS.filter(({ family }) => families.has(family)).map(async ({ file }) => fs.writeFile(join(target, file), await fs.readFile(join(source, file)))),
  );
}
