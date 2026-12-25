import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, media, openEditor, readPixels, seek, timeline, workFolder } from './support';

const inspector = (page: Page) => page.getByRole('region', { name: 'Inspector', exact: true });

async function setValue(page: Page, name: string | RegExp, value: string): Promise<void> {
  const field = inspector(page).getByRole('textbox', { name });
  await field.fill(value);
  await field.press('Enter');
}

/** Nothing in the interface writes captions yet, so they are put in the saved project the way an edit would leave them. */
async function addCaptions(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((done, fail) => {
      const request = indexedDB.open('creative-studio');
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
    await new Promise<void>((done, fail) => {
      const transaction = database.transaction('files', 'readwrite');
      transaction.oncomplete = () => done();
      transaction.onerror = () => fail(transaction.error);
      const files = transaction.objectStore('files');
      files.getAllKeys().onsuccess = (event) => {
        for (const key of (event.target as IDBRequest<string[]>).result.filter((name) => name.endsWith('/content.json'))) {
          files.get(key).onsuccess = (read) => {
            const file = (read.target as IDBRequest<{ data: string; mtimeMs: number }>).result;
            const content = JSON.parse(file.data);
            const clip = content.composition.tracks[0].clips[0];
            clip.effects = { ...clip.effects, captions: { preset: 'hormozi_pop', cues: [{ startSeconds: 0, endSeconds: 2, text: 'Caption in the export' }] } };
            files.put({ ...file, data: JSON.stringify(content) }, key);
          };
        }
      };
    });
    database.close();
  });
}

/** Average difference per colour channel, 0 to 255, over the picture without the caption area. */
async function difference(a: string, b: string): Promise<number> {
  const [one, two] = await Promise.all([readPixels(a), readPixels(b)]);
  return one.reduce((sum, value, i) => sum + Math.abs(value - two[i]!), 0) / one.length;
}

const UNTAGGED = ['-bsf:v', 'h264_metadata=colour_primaries=2:transfer_characteristics=2:matrix_coefficients=2'];
/**
 * The last number is the allowed average difference. For a small unlabelled file the preview's video element also
 * converts the older standard's primaries, which a canvas does not, so fully saturated bars differ a little there.
 */
const SOURCES = {
  'HD, colours labelled': ['1280x720', 'bt709', ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'], 4],
  'HD, colours not labelled': ['1280x720', 'bt709', UNTAGGED, 4],
  'small, colours not labelled': ['640x360', 'smpte170m', UNTAGGED, 14],
} as const;

for (const [name, [size, matrix, tags, limit]] of Object.entries(SOURCES)) {
  test(`zoom, colour and an upper track look the same in the preview and the file (${name})`, async ({ page }) => {
    const dir = await workFolder();
    const bars = join(dir, 'bars.mp4');
    await ffmpeg('-f', 'lavfi', '-i', `smptebars=size=${size}:rate=30:duration=3`, '-vf', `scale=out_color_matrix=${matrix}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...tags, bars);
    await ffmpeg('-f', 'lavfi', '-i', 'testsrc=size=1000x1000', '-frames:v', '1', join(dir, 'square.png'));
    await openEditor(page);
    await createProject(page, 'Look');
    await importFiles(page, [bars, join(dir, 'square.png')]);
    await addToTimeline(page, 'bars.mp4');
    await timeline(page).getByRole('button', { name: /^bars\.mp4, starts at/ }).click();
    await setValue(page, /^Zoom value/, '140');
    await setValue(page, /^Saturation value/, '60');
    await setValue(page, /^Brightness value/, '10');
    // The still picture goes on the upper track, from two seconds.
    await seek(page, 60);
    const square = media(page).getByRole('button', { name: /^square\.png,/ });
    await square.dragTo(timeline(page).locator('.tl-lane').first(), { targetPosition: { x: 250, y: 30 } });
    await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
    await expect(page.getByText(/Saved in this browser/)).toBeVisible();
    await addCaptions(page);
    await page.reload();
    await page.getByText('Look', { exact: true }).first().click();
    await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();

    const times = [20, 85];
    for (const frame of times) {
      await seek(page, frame);
      await page.waitForTimeout(600);
      await page.getByTestId('program-stage').screenshot({ path: join(dir, `preview-${frame}.png`) });
    }
    const target = join(dir, 'export.mp4');
    await exportVideo(page, target);
    for (const frame of times) {
      const still = join(dir, `export-${frame}.png`);
      await ffmpeg('-i', target, '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1', still);
      const off = await difference(join(dir, `preview-${frame}.png`), still);
      expect(off).toBeLessThan(limit);
    }
  });
}
