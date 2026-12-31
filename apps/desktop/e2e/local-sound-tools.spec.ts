import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { allClips, bridge, callBridge, createProject, exportTimeline, ffmpeg, launchApp, makeVideo, newUserDataDir, openMicrophones, openProject, peakDb, seconds } from './support';

let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app.close();
});

test('a voiceover is saved as a file of the project, survives a restart and is in the export', async () => {
  test.setTimeout(180_000);
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const { projectId, assets } = await createProject(app, page, 'Talk over', [await makeVideo(join(dir, 'clip.mp4'), 4, null)]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Talk over');
  // A made-up microphone. The real one is never opened.
  await page.evaluate(() => {
    const scope = window as unknown as { tracks: MediaStreamTrack[] };
    scope.tracks = [];
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const out = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      tone.connect(out);
      tone.start();
      scope.tracks.push(...out.stream.getTracks());
      return out.stream;
    };
  });
  await page.keyboard.press('Shift+ArrowRight');
  const shelf = page.getByRole('region', { name: 'Media', exact: true });
  await shelf.getByRole('button', { name: 'Sounds', exact: true }).click();
  await shelf.getByRole('button', { name: 'Record voiceover' }).click();
  const bar = page.getByRole('region', { name: 'Voiceover', exact: true });
  await expect(bar.getByText('Recording', { exact: true })).toBeVisible();
  await page.waitForTimeout(1500);
  await bar.getByRole('button', { name: 'Stop and keep' }).click();
  await expect(page.getByText('Voiceover added to the timeline.')).toBeVisible();
  expect(await openMicrophones(page)).toBe(0);
  expect(await readdir(join(dir, 'recordings', projectId))).toEqual(['Voiceover 1.wav']);

  const refused = await callBridge(page, 'addLocalRecording', projectId, { name: '../../out', data: new Uint8Array(10) });
  expect(refused.error).toContain('no usable name');

  await app.close();
  ({ app, page } = await launchApp(dir));
  const clips = allClips(await bridge(page, 'getLocalProjectContent', projectId));
  expect(clips).toHaveLength(2);
  const voice = clips.find((clip) => clip.assetId !== assets[0]!.id)!;
  expect(seconds(voice.start)).toBeCloseTo(1, 2);
  expect(seconds(voice.duration)).toBeGreaterThan(1.2);
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  expect(await peakDb(out, 0, 0.8)).toBeLessThan(-60);
  expect(await peakDb(out, 1.3, 0.8)).toBeGreaterThan(-12);
});

test('the beat of music is found, and a file without sound has none', async () => {
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  await ffmpeg('-f', 'lavfi', '-i', "aevalsrc='if(gt(t,0.3),0.7*exp(-18*mod(t-0.3,0.5))*sin(2*PI*70*mod(t-0.3,0.5)),0)':s=48000:d=10", join(dir, 'music.m4a'));
  const { projectId, assets } = await createProject(app, page, 'Beat', [join(dir, 'music.m4a'), await makeVideo(join(dir, 'mute.mp4'), 2, null)]);
  const beats = (await bridge(page, 'findLocalBeats', projectId, assets.find((asset) => asset.kind === 'AUDIO')!.id))!;
  expect(beats.perMinute).toBeGreaterThan(117);
  expect(beats.perMinute).toBeLessThan(123);
  for (const time of beats.times.slice(1, -1)) expect(Math.abs(((time - 0.3 + 0.25) % 0.5) - 0.25)).toBeLessThan(0.03);
  expect(await bridge(page, 'findLocalBeats', projectId, assets.find((asset) => asset.kind === 'VIDEO')!.id)).toBeNull();
});

test('noise is taken out of a clip in the app, kept after a restart and gone from the export', async () => {
  test.setTimeout(240_000);
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const voice = "0.25*lt(mod(t,2),1.4)*(sin(2*PI*150*t+4*sin(6*t))+0.6*sin(2*PI*300*t+8*sin(6*t)))*abs(sin(9*t))";
  const source = join(dir, 'talk.wav');
  await ffmpeg('-f', 'lavfi', '-i', `aevalsrc='${voice}+0.03*(random(0)-0.5)':s=48000:d=6`, source);
  const { projectId, assets } = await createProject(app, page, 'Quiet', [source]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'AUDIO' });
  await openProject(page, 'Quiet');
  await page.locator('.timeline-clip').first().click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
  const box = page.getByRole('checkbox', { name: 'Reduce background noise' });
  await box.check();
  await expect(box).toBeEnabled({ timeout: 60_000 });
  await expect(box).toBeChecked();
  await app.close();
  ({ app, page } = await launchApp(dir));
  const [clip] = allClips(await bridge(page, 'getLocalProjectContent', projectId));
  expect(clip!.effects?.audio?.cleanAssetId).toBeTruthy();
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  expect((await peakDb(source, 3.5, 0.4)) - (await peakDb(out, 3.5, 0.4))).toBeGreaterThan(8);
  expect(Math.abs((await peakDb(source, 2, 1.3)) - (await peakDb(out, 2, 1.3)))).toBeLessThan(2);
});
