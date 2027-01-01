import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { compileComposition, type CompositionClipSnapshot } from '../../../packages/media-local/src/compile-composition';
import type { TextLook } from '../../../packages/media-local/src/frame-layout';
import type { Graphic } from '../../../packages/media-local/src/graphics';
import { addToTimeline, changeSaved, createProject, exportVideo, ffmpeg, importFiles, openEditor, readPixels, seek, workFolder } from './support';

export interface TestTitle {
  id: string;
  startSeconds: number;
  durationSeconds: number;
  text: string;
  style: TextLook;
  graphic?: Graphic;
  behind?: boolean;
}
export interface TestClip {
  file: string;
  /** Second picture track. */
  onTop?: boolean;
  startSeconds: number;
  /** Of the whole file, which every test clip shows. */
  seconds: number;
  effects?: Partial<CompositionClipSnapshot>;
}

export const testId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const BT709 = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv420p'];

/** Shows the same project in the preview, the browser export and the FFmpeg export, and compares frames of all three. */
export async function compareEngines(
  page: Page,
  name: string,
  { files, clips, titles = [], frames, most = 3, whole = false, prepare }: { files: Record<string, string[]>; clips: TestClip[]; titles?: TestTitle[]; frames: number[]; most?: number; whole?: boolean; prepare?: (dir: string) => Promise<void> },
): Promise<void> {
  test.setTimeout(process.env.CI ? 1_200_000 : 400_000);
  const dir = await workFolder();
  for (const [file, args] of Object.entries(files)) await ffmpeg(...args, join(dir, file));
  await openEditor(page);
  await createProject(page, name);
  await importFiles(page, Object.keys(files).map((file) => join(dir, file)));
  for (const clip of clips) await addToTimeline(page, clip.file);
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  // For what the user keeps outside the project, such as a font.
  await prepare?.(dir);
  await changeSaved(page, { titles, clips: clips.map(({ onTop, startSeconds, effects }) => ({ track: onTop ? 1 : 0, startSeconds, effects })) });
  await page.reload();
  await page.getByText(name, { exact: true }).first().click();
  // Fonts and pictures load when the project opens.
  await page.waitForTimeout(3000);
  for (const frame of frames) {
    await seek(page, frame);
    // A video that comes into view has to load first. On a busy computer that takes longer than the wait below.
    await page.waitForFunction(() => [...document.querySelectorAll<HTMLVideoElement>('.ed-layer video')].every((video) => video.readyState >= 2 && !video.seeking), undefined, { timeout: 20_000 });
    await page.waitForTimeout(700);
    const stage = page.getByTestId('program-stage');
    await stage.screenshot({ path: join(dir, `screen-${frame}.png`) });
    // A screenshot takes whole pixels, so it has a strip of the page around the stage. That strip would squash the picture.
    const { x, y, width, height } = (await stage.boundingBox())!;
    const crop = [width, height, x % 1, y % 1].map((side) => Math.round(side * 8)).join(':');
    await ffmpeg('-i', join(dir, `screen-${frame}.png`), '-vf', `scale=iw*8:ih*8:flags=neighbor,crop=${crop}:exact=1`, join(dir, `preview-${frame}.png`));
  }
  await exportVideo(page, join(dir, 'browser.mp4'));
  const snapshot = (list: TestClip[]): CompositionClipSnapshot[] =>
    list.map(({ file, startSeconds, seconds, effects }, i) => ({ id: `${file}-${i}`, assetId: file, sourceKind: /\.(png|gif)$/.test(file) ? 'IMAGE' : 'VIDEO', startSeconds, durationSeconds: seconds, inPointSeconds: 0, ...effects, ...(effects?.cutout ? { cutout: { ...effects.cutout, maskAssetId: effects.cutout.maskAssetId.slice(5) } } : {}), ...(effects?.hide ? { hide: { ...effects.hide, assetId: file } } : {}), ...(effects?.background && 'assetId' in effects.background ? { background: { assetId: clips[Number(effects.background.assetId.slice(5))]!.file } } : {}) }));
  await compileComposition({
    snapshot: {
      revision: 1,
      width: 1920,
      height: 1080,
      frameRate: 30,
      tracks: [
        { kind: 'VIDEO', role: 'PRIMARY_VIDEO', sortIndex: 0, clips: snapshot(clips.filter((clip) => !clip.onTop)) },
        { kind: 'VIDEO', role: 'BROLL', sortIndex: 1, clips: snapshot(clips.filter((clip) => clip.onTop)) },
      ],
      titles,
    },
    paths: Object.fromEntries(Object.keys(files).map((file) => [file, join(dir, file)])),
    outFile: join(dir, 'ffmpeg', 'desktop.mp4'),
  });
  const kept = process.env.PT_OUT ? join(process.env.PT_OUT, `engines-${name}`) : dir;
  await mkdir(kept, { recursive: true });
  const report: string[] = [];
  for (const frame of frames) {
    for (const [engine, path] of [['browser', join(dir, 'browser.mp4')], ['desktop', join(dir, 'ffmpeg', 'desktop.mp4')]] as const)
      await ffmpeg('-i', path, '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709`, '-frames:v', '1', join(dir, `${engine}-${frame}.png`));
    const inputs = ['preview', 'browser', 'desktop'].map((engine) => join(dir, `${engine}-${frame}.png`));
    await ffmpeg(...inputs.flatMap((path) => ['-i', path]), '-filter_complex', '[0]scale=960:540,setsar=1[a];[1]scale=960:540,setsar=1[b];[2]scale=960:540,setsar=1[c];[a][b][c]vstack=3', '-frames:v', '1', join(kept, `all-${frame}.png`));
    const [preview, browser, desktop] = await Promise.all(inputs.map((path) => readPixels(path, whole)));
    const off = (a: Buffer, b: Buffer) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;
    const [one, two] = [off(preview!, browser!), off(browser!, desktop!)];
    report.push(`${name} frame ${frame}: preview to browser ${one.toFixed(2)}, browser to desktop ${two.toFixed(2)}`);
    expect.soft(one, `preview and browser, frame ${frame}`).toBeLessThan(most);
    expect.soft(two, `browser and desktop, frame ${frame}`).toBeLessThan(most);
  }
  console.warn(report.join('\n'));
}
