import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { listenTo, readSound } from '../../../packages/media-local/src/clean-sound';
import { compileComposition } from '../../../packages/media-local/src/compile-composition';
import { MATCH_RATE, matchSounds } from '../../../packages/media-local/src/sound-match';
import { detectSilence } from '../../../packages/media-local/src/index-media';
import { quietLevel } from '../../../packages/media-local/src/volume-shape';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, openEditor, seek, timeline, workFolder } from './support';

const PICTURE = ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=20'];
const FILM = ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-shortest'];
const clipNamed = (page: Page, name: string) => timeline(page).locator(`.timeline-clip[aria-label^="${name}"]`);
const openAudioTab = (page: Page) => page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
const openAudio = async (page: Page, name: string) => {
  await clipNamed(page, name).click();
  await openAudioTab(page);
};

/** How loud the 3 kHz tone is every tenth of a second, in dB. */
async function toneLevels(file: string, seconds: number): Promise<number[]> {
  const blocks: Float32Array[] = [];
  await readSound(file, { channels: 2 }, ([left]) => void blocks.push(left!));
  const all = Float32Array.from(blocks.flatMap((block) => [...block]));
  const count = 2400;
  return Array.from({ length: Math.floor(seconds * 10) - 2 }, (_, n) => {
    const from = 4800 * (n + 1);
    let [re, im] = [0, 0];
    for (let i = 0; i < count; i++) {
      const value = (all[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / count));
      re += value * Math.cos((2 * Math.PI * 3000 * i) / 48_000);
      im += value * Math.sin((2 * Math.PI * 3000 * i) / 48_000);
    }
    return 20 * Math.log10(Math.hypot(re, im) / (count / 4) + 1e-9);
  });
}

test('music gets quieter while somebody speaks and follows its volume points, the same in both exports', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  // Speech from second 3 to 5.
  await ffmpeg(...PICTURE, '-f', 'lavfi', '-i', "aevalsrc='between(t,3,5)*0.3*(0.6+0.4*sin(20*t))*(sin(2*PI*180*t)+0.5*sin(2*PI*420*t))':s=48000:d=8", ...FILM, join(dir, 'talk.mp4'));
  await ffmpeg('-f', 'lavfi', '-i', 'aevalsrc=0.1*sin(2*PI*3000*t):s=48000:d=8', join(dir, 'music.wav'));
  await openEditor(page);
  await createProject(page, 'Over time');
  await importFiles(page, ['talk.mp4', 'music.wav'].map((name) => join(dir, name)));
  for (const name of ['talk.mp4', 'music.wav']) await addToTimeline(page, name);
  await openAudio(page, 'music.wav');
  await page.getByRole('checkbox', { name: 'Lower while someone speaks' }).check();
  await expect(page.getByLabel('Lower by value in dB')).toHaveValue('-12');

  // Two points, set with the keyboard: level until second 1, 6 dB louder from second 2.
  const add = page.getByRole('button', { name: 'Add a point at the playhead' });
  for (const frame of [30, 60]) {
    // The arrow keys move the playhead while the clip has the focus, not one of the tabs.
    await clipNamed(page, 'music.wav').click();
    await seek(page, frame);
    await openAudioTab(page);
    await add.click();
  }
  const second = page.getByLabel('At 2.00 s value in dB');
  await second.fill('6');
  await second.press('Enter');
  await expect(timeline(page).locator('.tl-volume-point')).toHaveCount(2);
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();

  const out = join(dir, 'browser.mp4');
  await (await exportVideo(page, out)).getByRole('button', { name: 'Close' }).first().click();
  const pauses = await detectSilence(join(dir, 'talk.mp4'), quietLevel(0.45), 0.4, { durationSeconds: 8 });
  const desktop = join(dir, 'ffmpeg', 'desktop.mp4');
  const whole = { startSeconds: 0, durationSeconds: 8, inPointSeconds: 0 };
  await compileComposition({
    snapshot: {
      ...{ revision: 1, width: 320, height: 180, frameRate: 30, pauses: { talk: pauses } },
      tracks: [
        { kind: 'VIDEO', role: 'PRIMARY_VIDEO', clips: [{ id: 'a', assetId: 'talk', sourceKind: 'VIDEO', ...whole }] },
        { kind: 'AUDIO', role: 'MUSIC', clips: [{ id: 'b', assetId: 'music', sourceKind: 'AUDIO', ...whole, audio: { duckUnderVoiceDb: -12, points: [{ at: 1, db: 0 }, { at: 2, db: 6 }] } }] },
      ],
    },
    paths: { talk: join(dir, 'talk.mp4'), music: join(dir, 'music.wav') },
    outFile: desktop,
  });
  const [browser, other] = [await toneLevels(out, 8), await toneLevels(desktop, 8)];
  const off = browser.map((level, i) => Math.abs(level - other[i]!));
  console.warn(`largest difference ${Math.max(...off).toFixed(2)} dB; browser ${browser.map((level) => level.toFixed(1)).join(' ')}`);
  expect(Math.max(...off)).toBeLessThan(0.8);
  // Entry n is at (n + 1) / 10 s: level, louder, down under the voice, and up again.
  for (const [at, wanted] of [[4, -20], [23, -14], [38, -26], [70, -14]] as const) expect(Math.abs(browser[at]! - wanted), `entry ${at}`).toBeLessThan(0.7);

  // A point can be dragged on the clip, and one undo puts it back.
  const point = timeline(page).locator('.tl-volume-point').nth(1);
  const box = (await point.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 10, { steps: 4 });
  await page.mouse.up();
  await expect(second).not.toHaveValue('6');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(second).toHaveValue('6');
});

test('a separate recording is lined up with the video by its sound, and an unrelated one is left alone', async ({ page }) => {
  test.setTimeout(400_000);
  const dir = await workFolder();
  const scene = (seed: number) => `anoisesrc=d=30:c=pink:a=0.5:seed=${seed}:r=48000,volume='pow(abs(sin(3.1*t+${seed})*sin(0.13*t*t+t)),2)':eval=frame`;
  // The camera starts at 2 s of the scene, further away and with noise (no amix here: it would shift the sound by itself). The recorder starts 3.3217 s later.
  await ffmpeg(...PICTURE, '-f', 'lavfi', '-i', `${scene(4)},atrim=start=2:end=22,asetpts=PTS-STARTPTS,highpass=f=300,aecho=0.8:0.7:23|41|67:0.5|0.3|0.2,volume=0.3,aeval='val(0)+0.01*(random(0)-0.5)'`, ...FILM, join(dir, 'camera.mp4'));
  await ffmpeg('-f', 'lavfi', '-i', `${scene(4)},atrim=start=5.3217:end=17,asetpts=PTS-STARTPTS`, '-ar', '44100', join(dir, 'recorder.wav'));
  await ffmpeg('-f', 'lavfi', '-i', `${scene(21)},atrim=end=12`, join(dir, 'other.wav'));
  await openEditor(page);
  await createProject(page, 'Line up');
  await importFiles(page, ['camera.mp4', 'recorder.wav', 'other.wav'].map((name) => join(dir, name)));
  await addToTimeline(page, 'camera.mp4');
  await addToTimeline(page, 'other.wav');
  await openAudio(page, 'other.wav');
  const button = page.getByRole('button', { name: 'Line up by sound' });
  const before = await clipNamed(page, 'other.wav').getAttribute('aria-label');
  await button.click();
  await expect(page.getByText(/No good match was found/)).toBeVisible({ timeout: 120_000 });
  expect(await clipNamed(page, 'other.wav').getAttribute('aria-label')).toBe(before);
  await clipNamed(page, 'other.wav').click();
  await page.keyboard.press('Delete');
  await addToTimeline(page, 'recorder.wav');
  await openAudio(page, 'recorder.wav');
  await button.click();
  await expect(page.getByText(/It moved by 3\.32 seconds/)).toBeVisible({ timeout: 120_000 });

  // Only the recorder is heard now, so its place in the export is where the camera heard it.
  await clipNamed(page, 'camera.mp4').click();
  await page.keyboard.press('Home');
  await openAudio(page, 'camera.mp4');
  await page.getByLabel('Volume value in dB').fill('-40');
  await page.getByLabel('Volume value in dB').press('Enter');
  const out = join(dir, 'browser.mp4');
  await (await exportVideo(page, out)).getByRole('button', { name: 'Close' }).first().click();
  const found = await matchSounds(await listenTo(out), await listenTo(join(dir, 'camera.mp4')), 9);
  console.warn(`export against camera: ${((found?.offset ?? NaN) * 1000).toFixed(2)} ms, one step is ${1000 / MATCH_RATE} ms`);
  expect(Math.abs(found!.offset)).toBeLessThan(0.003);
});
