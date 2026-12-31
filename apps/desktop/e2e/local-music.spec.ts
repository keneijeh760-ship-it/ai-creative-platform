import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { measureSound } from '../../../packages/media-local/src/clean-sound';
import { allClips, bridge, callBridge, createProject, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject, seconds } from './support';

test('a track of the music library is heard, added once as project media, and is in the export', async () => {
  test.setTimeout(240_000);
  const dir = await newUserDataDir();
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=5', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(dir, 'plain.mp4'));
  const { app, page } = await launchApp(dir);
  const { projectId, assets } = await createProject(app, page, 'Music', [join(dir, 'plain.mp4')]);
  await bridge(page, 'addLocalClip', projectId, { assetId: assets[0]!.id, trackKind: 'VIDEO' });
  await openProject(page, 'Music');
  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('button', { name: 'Music', exact: true }).click();
  await expect(media.getByRole('list', { name: 'Music' }).getByRole('listitem')).toHaveCount(20);
  await media.getByLabel('Search music').fill('rush');
  const play = media.getByRole('button', { name: /^Play The Rush by tebruno99/ });
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect(media.getByRole('alert')).toHaveCount(0);
  await play.click();
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'music.png') });

  const add = media.getByRole('button', { name: 'Add The Rush at the playhead' });
  const content = () => bridge(page, 'getLocalProjectContent', projectId);
  const music = async () => {
    const { assets: files } = await content();
    const own = files.filter((asset) => asset.fileName === 'The Rush.mp3');
    return { files: own.length, clips: allClips(await content()).filter((clip) => clip.assetId === own[0]?.id) };
  };
  await add.click();
  await expect.poll(async () => (await music()).clips.length, { timeout: 60_000 }).toBe(1);
  const [clip] = (await music()).clips;
  expect([seconds(clip!.start), seconds(clip!.duration)]).toEqual([0, 5]);
  // The same moment is taken, so it gets another track, but not a second file.
  await expect(add).toBeEnabled();
  await add.click();
  await expect.poll(music).toMatchObject({ files: 1, clips: [{}, {}] });
  await bridge(page, 'undoLocalEdit', projectId);

  const out = join(dir, 'out.mp4');
  await exportTimeline(app, page, projectId, out);
  expect((await measureSound(out, undefined))!.peakDb).toBeGreaterThan(-20);
  const refused = await callBridge(page, 'addLocalSound', projectId, 'music:../main/main.js');
  expect(refused.error).toBeTruthy();
  await app.close();
});
