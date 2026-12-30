import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { addToTimeline, createProject, exportVideo, ffmpeg, importFiles, makeCountedVideo, media, openEditor, probe, seek, timeline, workFolder } from './support';

/** A made-up microphone: a steady tone, or silence, or a refusal. The real one is never opened. */
async function fakeMicrophone(page: Page, kind: 'tone' | 'silence' | 'NotAllowedError' | 'NotFoundError'): Promise<void> {
  await page.evaluate((what) => {
    const scope = window as unknown as { tracks: MediaStreamTrack[]; asked: number };
    scope.tracks = [];
    scope.asked = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      scope.asked++;
      if (what.endsWith('Error')) throw new DOMException('no', what);
      const context = new AudioContext();
      const out = context.createMediaStreamDestination();
      const gain = context.createGain();
      gain.gain.value = what === 'tone' ? 0.3 : 0;
      const tone = context.createOscillator();
      tone.frequency.value = 700;
      tone.connect(gain).connect(out);
      tone.start();
      scope.tracks.push(...out.stream.getTracks());
      return out.stream;
    };
  }, kind);
}
const open = (page: Page) => page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.filter((track) => track.readyState === 'live').length);
const bar = (page: Page) => page.getByRole('region', { name: 'Voiceover', exact: true });

async function start(page: Page): Promise<string> {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Talk over');
  await importFiles(page, [await makeCountedVideo(join(dir, 'clip.mp4'), 6)]);
  await addToTimeline(page, 'clip.mp4');
  await media(page).getByRole('button', { name: 'Sounds', exact: true }).click();
  return dir;
}

test('a voiceover is recorded at the playhead, kept after a reload and heard in the export', async ({ page }) => {
  const dir = await start(page);
  await fakeMicrophone(page, 'tone');
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(0);
  await seek(page, 30);
  await media(page).getByRole('button', { name: 'Record voiceover' }).click();
  await expect(bar(page).getByText('Recording', { exact: true })).toBeVisible();
  expect(await open(page)).toBe(1);
  await page.waitForTimeout(2200);
  await bar(page).getByRole('button', { name: 'Stop and keep' }).click();
  await expect(page.getByText('Voiceover added to the timeline.')).toBeVisible();
  expect(await open(page)).toBe(0);
  await expect(bar(page)).toHaveCount(0);
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();

  await page.reload();
  await page.getByText('Talk over', { exact: true }).first().click();
  await expect(timeline(page).getByText('2 clips', { exact: true })).toBeVisible();
  await media(page).getByRole('button', { name: /^Voiceover 1\.wav,/ }).waitFor();

  const file = join(dir, 'out.mp4');
  await exportVideo(page, file);
  expect((await probe(file)).duration).toBeCloseTo(6, 0);
  // The tone of the microphone, without the beeps of the video.
  const level = async (from: number, seconds: number) => {
    const log = await ffmpeg('-ss', String(from), '-t', String(seconds), '-i', file, '-af', 'highpass=f=600,lowpass=f=800,volumedetect', '-f', 'null', '-');
    return Number(/mean_volume: (-?[\d.]+)/.exec(log)![1]);
  };
  const during = await level(1.6, 1);
  const after = await level(4.3, 0.6);
  expect(during).toBeGreaterThan(-25);
  expect(after).toBeLessThan(during - 25);
});

test('discarding, silence and a refused microphone leave the project as it was and say why', async ({ page }) => {
  await start(page);
  const record = media(page).getByRole('button', { name: 'Record voiceover' });
  await fakeMicrophone(page, 'tone');
  await record.click();
  await expect(bar(page).getByText('Recording', { exact: true })).toBeVisible();
  // Another panel does not hide that the microphone is on.
  await media(page).getByRole('button', { name: 'Files', exact: true }).click();
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: 'Discard' }).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await open(page)).toBe(0);
  await media(page).getByRole('button', { name: 'Sounds', exact: true }).click();

  await fakeMicrophone(page, 'silence');
  await record.click();
  await expect(bar(page).getByText('Recording', { exact: true })).toBeVisible();
  await page.waitForTimeout(600);
  await bar(page).getByRole('button', { name: 'Stop and keep' }).click();
  await expect(media(page).getByRole('alert')).toContainText('Nothing was heard.');

  await fakeMicrophone(page, 'NotAllowedError');
  await record.click();
  await expect(media(page).getByRole('alert')).toContainText('does not let this page use the microphone');
  await fakeMicrophone(page, 'NotFoundError');
  await record.click();
  await expect(media(page).getByRole('alert')).toContainText('No microphone was found');
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(record).toBeEnabled();
});
