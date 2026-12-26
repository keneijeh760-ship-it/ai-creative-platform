import { promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';

const CAPTION_FONT_FILES = ['Montserrat-Black.ttf', 'Inter-Regular.ttf'] as const;

/** FFmpeg cannot read inside the packed app, and a folder next to the export has no path to escape in a filter. */
export async function copyCaptionFonts(target: string): Promise<void> {
  // The desktop build puts the fonts in the same place next to its bundle.
  const source = resolve(import.meta.dirname, '../fonts');
  await fs.mkdir(target, { recursive: true });
  await Promise.all(CAPTION_FONT_FILES.map(async (file) => fs.writeFile(join(target, file), await fs.readFile(join(source, file)))));
}
