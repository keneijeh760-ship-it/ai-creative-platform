import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { listenTo, measureSound, readSound } from '../../../packages/media-local/src/clean-sound';
import { matchSounds } from '../../../packages/media-local/src/sound-match';
import { allClips, at, bridge, callBridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject, seconds } from './support';

let app: ElectronApplication;
let page: Page;
test.afterEach(async () => {
  await app.close();
});

const talk = (level: number, when = 'lt(mod(t,2),1.5)') =>
  `aevalsrc='${level}*${when}*abs(sin(9*t))*(sin(2*PI*150*t+4*sin(6*t))+0.6*sin(2*PI*300*t+8*sin(6*t))+0.4*sin(2*PI*1200*t+32*sin(6*t)))':s=48000:d=8`;
const audioTab = async (index: number) => {
  await page.locator('.timeline-clip').nth(index).click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
};
/** The level of the 3 kHz tone alone. A filter around it would let some of the speech through. */
async function toneDb(file: string, from: number): Promise<number> {
  const all: number[] = [];
  await readSound(file, { channels: 2, part: { from, seconds: 0.5 } }, ([left]) => void all.push(...left!));
  let [re, im] = [0, 0];
  all.forEach((sample, i) => {
    const value = sample * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / all.length));
    re += value * Math.cos((2 * Math.PI * 3000 * i) / 48_000);
    im += value * Math.sin((2 * Math.PI * 3000 * i) / 48_000);
  });
  return 20 * Math.log10(Math.hypot(re, im) / (all.length / 4));
}
const content = (projectId: string) => bridge(page, 'getLocalProjectContent', projectId);

test('a clearer voice in one copy, one level for all speech, and music that makes room, all kept after a restart', async () => {
  test.setTimeout(300_000);
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  await ffmpeg('-f', 'lavfi', '-i', `${talk(0.03)},volume=1`, join(dir, 'quiet.wav'));
  await ffmpeg('-f', 'lavfi', '-i', talk(0.3, 'between(t,3,5)'), join(dir, 'loud.wav'));
  await ffmpeg('-f', 'lavfi', '-i', 'aevalsrc=0.1*sin(2*PI*3000*t):s=48000:d=16', join(dir, 'music.wav'));
  const { projectId, assets } = await createProject(app, page, 'Better', ['quiet.wav', 'loud.wav', 'music.wav'].map((name) => join(dir, name)));
  const id = (name: string) => assets.find((asset) => asset.fileName === name)!.id;
  await bridge(page, 'addLocalClip', projectId, { assetId: id('quiet.wav'), trackKind: 'AUDIO' });
  await bridge(page, 'addLocalClip', projectId, { assetId: id('loud.wav'), trackKind: 'AUDIO' });
  await openProject(page, 'Better');

  await audioTab(0);
  const clear = page.getByRole('checkbox', { name: 'Make the voice clearer' });
  await clear.check();
  await expect(clear).toBeEnabled({ timeout: 60_000 });
  const noise = page.getByRole('checkbox', { name: 'Reduce background noise' });
  await noise.check();
  await expect(noise).toBeEnabled({ timeout: 60_000 });
  await page.getByRole('button', { name: 'All clips with speech' }).click();
  await expect(page.getByText(/at the same normal volume now/)).toBeVisible({ timeout: 90_000 });

  const spoken = join(dir, 'spoken.mp4');
  await exportTimeline(app, page, projectId, spoken);
  const [one, two] = [await measureSound(spoken, { from: 0, seconds: 8 }), await measureSound(spoken, { from: 8, seconds: 8 })];
  console.warn(`speech levels ${one!.lufs} and ${two!.lufs} LUFS, peaks ${one!.peakDb} and ${two!.peakDb}`);
  expect(Math.abs(one!.lufs! + 16)).toBeLessThan(1);
  expect(Math.abs(one!.lufs! - two!.lufs!)).toBeLessThan(1);

  const added = await bridge(page, 'addLocalTrack', projectId, { kind: 'AUDIO', name: 'Music' });
  const track = added.composition.tracks.find((item) => item.name === 'Music')!;
  const { clipId } = await bridge(page, 'addLocalClip', projectId, { assetId: id('music.wav'), trackKind: 'AUDIO', trackId: track.id });
  await bridge(page, 'setLocalClipEffects', projectId, { clipId, effects: { audio: { duckUnderVoiceDb: -12, points: [{ at: 1, db: 0 }, { at: 2, db: -6 }] } } });
  const refused = await callBridge(page, 'setLocalClipEffects', projectId, { clipId, effects: { audio: { points: [{ at: 2, db: 0 }, { at: 1, db: 0 }] } } });
  expect(refused.error).toBeTruthy();
  const split = await bridge(page, 'splitLocalClip', projectId, { clipId, at: at(1.5) });
  const parts = allClips(split).filter((clip) => clip.assetId === id('music.wav')).sort((a, b) => seconds(a.start) - seconds(b.start));
  expect(parts.map((clip) => clip.effects?.audio?.points)).toEqual([[{ at: 1, db: 0 }, { at: 1.5, db: -3 }], [{ at: 0, db: -3 }, { at: 0.5, db: -6 }]]);

  await app.close();
  ({ app, page } = await launchApp(dir));
  expect(allClips(await content(projectId)).filter((clip) => clip.effects?.audio?.duckUnderVoiceDb === -12)).toHaveLength(2);
  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  // Between the two talks nobody speaks from second 7.5 to 11: -20 dB, minus 6 dB by the points, and 12 more under speech.
  const [free, under] = [await toneDb(out, 9.5), await toneDb(out, 12)];
  console.warn(`music alone ${free}, under speech ${under}`);
  expect(Math.abs(free + 26)).toBeLessThan(0.7);
  expect(Math.abs(under + 38)).toBeLessThan(0.7);
});

test('a separate recording is lined up with the video, and undo puts it back', async () => {
  test.setTimeout(240_000);
  const dir = await newUserDataDir();
  ({ app, page } = await launchApp(dir));
  const scene = (seed: number) => `anoisesrc=d=30:c=pink:a=0.5:seed=${seed}:r=48000,volume='pow(abs(sin(3.1*t+${seed})*sin(0.13*t*t+t)),2)':eval=frame`;
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=20', '-f', 'lavfi', '-i', `${scene(4)},atrim=start=2:end=22,asetpts=PTS-STARTPTS,highpass=f=300,aecho=0.8:0.7:23|41|67:0.5|0.3|0.2,volume=0.3`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'camera.mp4'));
  await ffmpeg('-f', 'lavfi', '-i', `${scene(4)},atrim=start=5.3217:end=17,asetpts=PTS-STARTPTS`, '-ar', '44100', join(dir, 'recorder.wav'));
  const { projectId, assets } = await createProject(app, page, 'Line up', [join(dir, 'camera.mp4'), join(dir, 'recorder.wav')]);
  const id = (name: string) => assets.find((asset) => asset.fileName === name)!.id;
  await bridge(page, 'addLocalClip', projectId, { assetId: id('camera.mp4'), trackKind: 'VIDEO' });
  const { clipId } = await bridge(page, 'addLocalClip', projectId, { assetId: id('recorder.wav'), trackKind: 'AUDIO' });
  await openProject(page, 'Line up');
  await page.locator('.timeline-clip[aria-label^="recorder.wav"]').click();
  await page.getByRole('tab', { name: 'Audio', exact: true }).last().click();
  await page.getByRole('button', { name: 'Line up by sound' }).click();
  await expect(page.getByText(/It moved by 3\.32 seconds/)).toBeVisible({ timeout: 90_000 });
  const place = async () => {
    const clip = allClips(await content(projectId)).find((item) => item.id === clipId)!;
    return [seconds(clip.start), seconds(clip.inPoint)];
  };
  const [start, inPoint] = await place();
  expect(Math.abs(start! * 30 - Math.round(start! * 30))).toBeLessThan(1e-6);
  expect(Math.abs(start! - inPoint! - 3.3217)).toBeLessThan(0.003);
  const out = join(dir, 'out.mp4');
  await bridge(page, 'setLocalClipEffects', projectId, { clipId: allClips(await content(projectId)).find((clip) => clip.assetId === id('camera.mp4'))!.id, effects: { audio: { gainDb: -40 } } });
  await exportTimeline(app, page, projectId, out);
  const found = await matchSounds(await listenTo(out), await listenTo(join(dir, 'camera.mp4')), 9);
  expect(Math.abs(found!.offset)).toBeLessThan(0.003);
  await bridge(page, 'undoLocalEdit', projectId);
  await bridge(page, 'undoLocalEdit', projectId);
  expect(await place()).toEqual([0, 0]);

  const wrong = await callBridge(page, 'matchLocalSound', projectId, id('recorder.wav'), id('camera.mp4'), -1);
  expect(wrong.error).toBeTruthy();
});
