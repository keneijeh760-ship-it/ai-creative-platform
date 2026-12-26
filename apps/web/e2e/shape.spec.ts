import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CompositionView } from '@acp/contracts';
import { expect, type Page, test } from '@playwright/test';
import { compileComposition } from '../../../packages/media-local/src/compile-composition';
import { FRAME_SHAPES } from '../../../packages/media-local/src/frame-layout';
import { addToTimeline, exportVideo, ffmpeg, importFiles, openEditor, probe, seek, timeline, workFolder } from './support';

const TEXT = 'How to sell more shoes this week without paying for adverts';

/** Reads the open project from browser storage, after optionally putting captions on its first clip. */
const storedComposition = (page: Page, preset: string | null) =>
  page.evaluate(
    async ([style, text]) => {
      const database = await new Promise<IDBDatabase>((done, fail) => {
        const request = indexedDB.open('clipaide');
        request.onsuccess = () => done(request.result);
        request.onerror = () => fail(request.error);
      });
      const files = database.transaction('files', 'readwrite').objectStore('files');
      const result = <T>(request: IDBRequest<T>) =>
        new Promise<T>((done, fail) => {
          request.onsuccess = () => done(request.result);
          request.onerror = () => fail(request.error);
        });
      const key = ((await result(files.getAllKeys())) as string[]).find((name) => name.endsWith('/content.json'))!;
      const file = (await result(files.get(key))) as { data: string };
      const content = JSON.parse(file.data) as { composition: CompositionView };
      if (style) {
        const clip = content.composition.tracks[0]!.clips[0]!;
        clip.effects = { ...clip.effects, captions: { preset: style as 'clean_lower', cues: [{ startSeconds: 0, endSeconds: 2, text: text! }] } };
        await result(files.put({ ...file, data: JSON.stringify(content) }, key));
      }
      database.close();
      return content.composition;
    },
    [preset, TEXT] as const,
  );

/** Grey pixels of a still, brought to one size. */
async function grey(path: string, width: number, height: number): Promise<Buffer> {
  const raw = `${path}.raw`;
  await ffmpeg('-i', path, '-vf', `scale=${width}:${height}:flags=area,format=gray`, '-frames:v', '1', '-f', 'rawvideo', raw);
  return readFile(raw);
}

/** The box around the white caption text. The source is made dark so nothing else is this bright. */
function textBox(pixels: Buffer, width: number): { left: number; right: number; top: number; bottom: number } {
  const box = { left: width, right: 0, top: Number.POSITIVE_INFINITY, bottom: 0 };
  pixels.forEach((value, i) => {
    if (value < 190) return;
    const [x, y] = [i % width, Math.floor(i / width)];
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  });
  return box;
}

// The preview is small, so its letters are a few pixels high. Twice the pixels make the edges of the text measurable.
test.use({ deviceScaleFactor: 2 });

for (const shape of FRAME_SHAPES) {
  for (const preset of ['hormozi_pop', 'clean_lower'] as const) {
    test(`${shape.id} with ${preset} captions looks the same in the preview, the browser export and the FFmpeg export`, async ({ page }) => {
      const dir = process.env.SHAPE_OUTPUT ?? (await workFolder());
      const name = `${shape.id.replace(':', 'x')}-${preset}`;
      const source = join(dir, 'source.mp4');
      const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
      const dark = 'eq=brightness=-0.25:contrast=0.5,scale=out_color_matrix=bt709';
      await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=2', '-vf', dark, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...tags, source);

      await openEditor(page);
      await page.getByRole('button', { name: /local project$/i }).first().click();
      await page.getByLabel('Name').fill('Shape');
      await page.getByRole('radio', { name: new RegExp(shape.id) }).check();
      if (preset === 'hormozi_pop') await page.screenshot({ path: join(dir, `${name}-create.png`) });
      await page.getByRole('button', { name: 'Create local project' }).click();
      await expect(page.getByText(`${shape.width} x ${shape.height}, 30 fps`)).toBeVisible();
      await importFiles(page, [source]);
      await addToTimeline(page, 'source.mp4');
      await timeline(page).getByRole('button', { name: /^source\.mp4, starts at/ }).click();
      if (shape.id !== '16:9') {
        await page.getByRole('button', { name: 'Fill', exact: true }).click();
        // Off centre, so a wrong crop shows.
        const position = page.getByRole('textbox', { name: /^Position X value/ });
        await position.fill('-40');
        await position.press('Enter');
      }
      await expect(page.getByText(/Saved in this browser/)).toBeVisible();
      const composition = await storedComposition(page, preset);
      await page.reload();
      await page.getByText('Shape', { exact: true }).first().click();
      await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
      await seek(page, 30);
      await page.waitForTimeout(800);
      await page.screenshot({ path: join(dir, `${name}-editor.png`) });
      await page.getByTestId('program-stage').screenshot({ path: join(dir, `${name}-preview.png`) });

      const files = { browser: join(dir, `${name}-browser.mp4`), ffmpeg: join(dir, `${name}-ffmpeg.mp4`) };
      await exportVideo(page, files.browser);
      const clip = composition.tracks[0]!.clips[0]!;
      await compileComposition({
        paths: { [clip.assetId]: source },
        outFile: files.ffmpeg,
        snapshot: {
          revision: 1,
          width: composition.width,
          height: composition.height,
          frameRate: 30,
          tracks: [
            {
              kind: 'VIDEO',
              clips: [{ id: clip.id, assetId: clip.assetId, sourceKind: 'VIDEO', startSeconds: 0, durationSeconds: 2, inPointSeconds: 0, ...clip.effects }],
            },
          ],
        },
      });

      const [width, height] = [shape.width / 3, shape.height / 3];
      const preview = await grey(join(dir, `${name}-preview.png`), width, height);
      const expected = textBox(preview, width);
      for (const [kind, file] of Object.entries(files)) {
        expect((await probe(file)).video).toMatchObject({ codec: 'h264', width: shape.width, height: shape.height, rate: '30/1', frames: 60 });
        const still = join(dir, `${name}-${kind}.png`);
        await ffmpeg('-i', file, '-vf', 'select=eq(n\\,30),scale=in_color_matrix=bt709', '-frames:v', '1', still);
        const pixels = await grey(still, width, height);
        const off = pixels.reduce((sum, value, i) => sum + Math.abs(value - preview[i]!), 0) / pixels.length;
        const box = textBox(pixels, width);
        console.warn(name, kind, 'average difference', off.toFixed(2), JSON.stringify(box), 'preview', JSON.stringify(expected));
        // Four bold lines from a small vertical preview, enlarged, are blurred at every edge. The box below is exact.
        expect(off, `${kind} picture`).toBeLessThan(7);
        // Within 1 percent of the frame width on every side: same size, same place, same line breaks.
        for (const side of ['left', 'right', 'top', 'bottom'] as const)
          expect(Math.abs(box[side] - expected[side]), `${kind} caption ${side}`).toBeLessThanOrEqual(width / 100);
        if (shape.id === '9:16') expect(box.bottom).toBeLessThan(height * 0.65);
      }
    });
  }
}

test('the shape is changed later in the editor and undone in one step', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'wide.mp4'));
  await openEditor(page);
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByLabel('Name').fill('Change');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await importFiles(page, [join(dir, 'wide.mp4')]);
  await addToTimeline(page, 'wide.mp4');
  const choose = async (item: RegExp) => {
    await page.getByRole('button', { name: 'Video shape' }).click();
    await page.getByRole('menu', { name: 'Video shape' }).getByText(item).click();
  };
  const size = (text: string) => expect(page.getByText(`${text}, 30 fps`)).toBeVisible();
  await size('1920 x 1080');
  await choose(/Vertical/);
  await size('1080 x 1920');
  await choose(/Fill frame/);
  await timeline(page).getByRole('button', { name: /^wide\.mp4, starts at/ }).click();
  await expect(page.getByRole('textbox', { name: /^Zoom value/ })).toHaveValue('317');
  await choose(/Square/);
  await size('1080 x 1080');
  await expect(page.getByRole('textbox', { name: /^Zoom value/ })).toHaveValue('178');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await size('1080 x 1920');
  await expect(page.getByRole('textbox', { name: /^Zoom value/ })).toHaveValue('317');
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await size('1080 x 1080');
  await page.reload();
  await page.getByText('Change', { exact: true }).first().click();
  await size('1080 x 1080');
});
