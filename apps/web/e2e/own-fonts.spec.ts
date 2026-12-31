import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { setOwnFonts } from '../../../packages/media-local/src/frame-layout';
import { cleanFont } from '../../../packages/media-local/src/own-font';
import { BT709, compareEngines, testId, type TestTitle } from './engines';
import { workFolder } from './support';

/** Not the font that stands in for an unknown one, so a font that is not used would be seen. */
const FILE = process.env.OWN_FONT ?? join(import.meta.dirname, '../../../packages/media-local/fonts/Pacifico-Regular.ttf');

test('a font file of the user looks the same in all three places', async ({ page }) => {
  const titles: TestTitle[] = [
    { style: { size: 2 }, text: 'My own letters' },
    { style: { size: 2, curve: 60, spacing: 0.05 }, text: 'Bent Ж and ₦' },
    { style: { size: 2.4, cutout: true }, text: 'See through' },
  ].map((title, i) => ({ id: testId(i + 1), startSeconds: i * 2, durationSeconds: 2, ...title }));
  await compareEngines(page, 'Own font', {
    files: { 'grey.mp4': ['-f', 'lavfi', '-i', 'color=c=0x5a5a5a:size=1280x720:rate=30:duration=6', ...BT709] },
    clips: [{ file: 'grey.mp4', startSeconds: 0, seconds: 6 }],
    titles,
    frames: [30, 90, 150],
    whole: true,
    async prepare() {
      await page.getByRole('button', { name: 'My style', exact: true }).or(page.getByRole('tab', { name: 'My style', exact: true })).first().click();
      const fonts = page.getByRole('region', { name: 'Your fonts' });
      await fonts.getByLabel('Font file').setInputFiles({ name: 'mine.ttf', mimeType: 'font/ttf', buffer: Buffer.from('not a font') });
      await expect(page.getByRole('alert').filter({ hasText: 'TTF or OTF' })).toBeVisible();
      await fonts.getByLabel('Font file').setInputFiles(FILE);
      const id = (await fonts.locator('[data-family]').getAttribute('data-family'))!;
      for (const title of titles) title.style = { ...title.style, font: id };
      // The desktop export reads the same checked file.
      const { data, ...font } = cleanFont(new Uint8Array(await readFile(FILE)), id);
      const file = join(await workFolder(), 'font.ttf');
      await writeFile(file, data);
      setOwnFonts([{ ...font, id, family: id, file, weight: 400, like: 'montserrat' }]);
    },
  });
});
