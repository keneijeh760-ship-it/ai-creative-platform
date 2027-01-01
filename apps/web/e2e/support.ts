import { execFile } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Locator, type Page } from '@playwright/test';

const run = promisify(execFile);

export const workFolder = () => mkdtemp(join(tmpdir(), 'acp-web-'));

export async function ffmpeg(...args: string[]): Promise<string> {
  return (await run('ffmpeg', ['-y', '-hide_banner', ...args], { maxBuffer: 1 << 28 })).stderr;
}

const WIDTH = 640;
const HEIGHT = 360;
const BITS = 10;
const BLOCK = WIDTH / BITS;

/** A clip whose top strip spells its frame number in ten black or white blocks, with a short beep on every second. */
export async function makeCountedVideo(path: string, duration: number): Promise<string> {
  await ffmpeg(
    ...['-f', 'lavfi', '-i', `testsrc2=size=${WIDTH}x${HEIGHT}:rate=30:duration=${duration}`],
    ...['-f', 'lavfi', '-i', `aevalsrc='if(lt(mod(t,1),0.05),0.5*sin(2*PI*1000*t),0)':s=44100:d=${duration}`],
    ...['-vf', `geq=lum='if(lt(Y,80),if(mod(floor(N/pow(2,floor(X/${BLOCK}))),2),235,16),lum(X,Y))':cb='if(lt(Y,40),128,cb(X,Y))':cr='if(lt(Y,40),128,cr(X,Y))'`],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '60', '-c:a', 'aac', '-b:a', '160k', '-shortest', path],
  );
  return path;
}

/** The source frame number shown in every frame of a video, whatever its size. */
export async function readCounters(path: string): Promise<number[]> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vf', `scale=${BITS * 8}:36,format=gray`, '-f', 'rawvideo', '-'], {
    encoding: 'buffer',
    maxBuffer: 1 << 28,
  });
  const width = BITS * 8;
  const size = width * 36;
  return Array.from({ length: stdout.length / size }, (_, frame) => {
    let value = 0;
    for (let bit = 0; bit < BITS; bit++) if (stdout[frame * size + 3 * width + bit * 8 + 4]! > 128) value += 2 ** bit;
    return value;
  });
}

/** A still as small RGB pixels, without the bottom part where captions go unless `whole` is set. */
export async function readPixels(path: string, whole = false): Promise<Buffer> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vf', `scale=320:180:flags=area,crop=320:${whole ? 180 : 130}:0:0,format=rgb24`, '-f', 'rawvideo', '-'], {
    encoding: 'buffer',
    maxBuffer: 1 << 26,
  });
  return stdout;
}

/** When each beep starts, in seconds. */
export async function readBeeps(path: string): Promise<number[]> {
  const rate = 48_000;
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], {
    encoding: 'buffer',
    maxBuffer: 1 << 28,
  });
  const beeps: number[] = [];
  let quiet = rate;
  for (let i = 0; i < stdout.length / 2; i++) {
    if (Math.abs(stdout.readInt16LE(i * 2)) < 3000) quiet++;
    else {
      if (quiet > rate / 10) beeps.push(i / rate);
      quiet = 0;
    }
  }
  return beeps;
}

export interface Probe {
  duration: number;
  video: { codec: string; width: number; height: number; rate: string; frames: number } | null;
  audio: { codec: string; rate: string; channels: number } | null;
}

export async function probe(path: string): Promise<Probe> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', path], { maxBuffer: 1 << 26 });
  const { streams, format } = JSON.parse(stdout) as { streams: Record<string, string & number>[]; format: { duration: string } };
  const video = streams.find((stream) => stream.codec_type === 'video');
  const audio = streams.find((stream) => stream.codec_type === 'audio');
  return {
    duration: Number(format.duration),
    video: video ? { codec: video.codec_name!, width: video.width!, height: video.height!, rate: video.r_frame_rate!, frames: Number(video.nb_read_frames) } : null,
    audio: audio ? { codec: audio.codec_name!, rate: audio.sample_rate!, channels: audio.channels! } : null,
  };
}

export const timeline = (page: Page) => page.getByRole('region', { name: 'Timeline', exact: true });
export const media = (page: Page) => page.getByRole('region', { name: 'Media', exact: true });

/** The file and save dialogs cannot be driven from a test, so the page is made to use its input and download paths. */
export async function openEditor(page: Page, view: 'full' | 'simple' = 'full'): Promise<void> {
  // The tests press every tool, so they use the full view with all settings open and the unfinished features shown.
  if (view === 'full')
    await page.addInitScript(() => {
      for (const [key, value] of [['clipaide.editor-view', 'full'], ['clipaide.sections-open', 'yes'], ['clipaide.show-unfinished', 'yes']] as const)
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
    });
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'showOpenFilePicker');
    Reflect.deleteProperty(window, 'showSaveFilePicker');
  });
  // Says at which step an export stopped, in the log of a test that still passes at the second try.
  page.on('console', (message) => void (message.text().includes('stopped moving') && console.warn(message.text())));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Local projects', exact: true })).toBeVisible();
}

export async function createProject(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(timeline(page)).toBeVisible();
}

export async function importFiles(page: Page, files: string[]): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Import/ }).first().click();
  await (await chooser).setFiles(files);
}

export async function addToTimeline(page: Page, file: string): Promise<void> {
  await media(page).getByRole('button', { name: new RegExp(`^${file.replaceAll('.', '\\.')},`) }).hover();
  await media(page).getByRole('button', { name: `Add ${file} to timeline` }).click();
}

export async function seek(page: Page, frames: number): Promise<void> {
  await page.keyboard.press('Home');
  for (let i = 0; i < frames; i++) await page.keyboard.press('ArrowRight');
}

export async function exportVideo(page: Page, path: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Export video' });
  await dialog.getByRole('button', { name: /Start export|Export again/ }).click();
  await expect(dialog.getByText('Rendering finished')).toBeVisible({ timeout: process.env.CI ? 600_000 : 150_000 });
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Save MP4' }).click();
  await (await download).saveAs(path);
  return dialog;
}

/** The browser version cannot make captions, so they are put in the saved project the way an edit would leave them. */
export async function addCaptions(
  page: Page,
  cues = [{ startSeconds: 0, endSeconds: 2, text: 'Caption in the export' }],
): Promise<void> {
  await changeSaved(page, { cues });
}

/** Many texts are quicker to put in the saved project than to make by hand. */
export async function changeSaved(
  page: Page,
  /** `clips` are in the order they were added. `track` moves one to another picture track, counted from the first. */
  change: { cues?: unknown[]; titles?: unknown[]; clips?: { track?: number; startSeconds: number; effects?: unknown }[] },
): Promise<void> {
  await page.evaluate(async (stored) => {
    const database = await new Promise<IDBDatabase>((done, fail) => {
      const request = indexedDB.open('clipaide');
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
            if (stored.cues) clip.effects = { ...clip.effects, captions: { preset: 'hormozi_pop', cues: stored.cues } };
            if (stored.titles) content.composition.titles = stored.titles;
            if (stored.clips) {
              const pictures = content.composition.tracks.filter((track: { kind: string }) => track.kind === 'VIDEO').sort((a: { role: string; sortIndex: number }, b: { role: string; sortIndex: number }) => (a.role === 'BROLL' ? 1 : 0) - (b.role === 'BROLL' ? 1 : 0) || a.sortIndex - b.sortIndex);
              const added = pictures.flatMap((track: { clips: unknown[] }) => track.clips.splice(0));
              const sources = added.map((clip: { assetId: string }) => clip.assetId);
              stored.clips.forEach((wanted, i) => {
                const moved = added[i];
                moved.start = { numerator: Math.round(wanted.startSeconds * 30), denominator: 30 };
                moved.effects = wanted.effects ?? null;
                // Covers say which file they are of.
                if (moved.effects?.hide) moved.effects.hide.assetId = moved.assetId;
                // `clip:2` is the file of the third clip.
                const around = /^clip:(\d+)$/.exec(moved.effects?.background?.assetId ?? '');
                if (around) moved.effects.background.assetId = sources[Number(around[1])];
                // `file:mask.mp4` is media of the project that is on no track.
                const mask = /^file:(.+)$/.exec(moved.effects?.cutout?.maskAssetId ?? '')?.[1];
                if (mask) moved.effects.cutout.maskAssetId = content.assets.find((asset: { fileName: string }) => asset.fileName === mask).id;
                pictures[wanted.track ?? 0].clips.push(moved);
              });
            }
            files.put({ ...file, data: JSON.stringify(content) }, key);
          };
        }
      };
    });
    database.close();
  }, change);
}
