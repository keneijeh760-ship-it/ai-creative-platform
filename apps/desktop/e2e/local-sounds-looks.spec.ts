import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { bridge, chooseFiles, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

test('a sound is added at the playhead on its own track, and a look is one tap', async () => {
  const userDataDir = await newUserDataDir();
  const source = join(userDataDir, 'talk.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=300:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', source);
  const { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByLabel('Name').fill('Sounds');
  await page.getByRole('button', { name: 'Create local project' }).click();
  await expect(page.getByRole('region', { name: 'Media' })).toBeVisible();
  const projectId = (await bridge(page, 'listLocalProjects')).projects[0]!.projectId;
  await chooseFiles(app, [source]);
  const [asset] = await bridge(page, 'importLocalProjectMedia', projectId);
  await bridge(page, 'addLocalClip', projectId, { assetId: asset!.id });
  await openProject(page, 'Sounds');
  const tracks = async () => (await bridge(page, 'getLocalProjectContent', projectId)).composition.tracks;
  const clip = async () => (await tracks()).find((track) => track.kind === 'VIDEO' && track.clips.length > 0)!.clips[0]!;

  const media = page.getByRole('region', { name: 'Media' });
  await media.getByRole('button', { name: 'Sounds' }).click();
  await media.getByRole('button', { name: 'Play Riser', exact: true }).click();
  await expect(media.getByRole('button', { name: 'Play Riser', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(media.getByRole('button', { name: 'Play Riser', exact: true })).toHaveAttribute('aria-pressed', 'false', { timeout: 10_000 });

  await media.getByRole('button', { name: 'Add Whoosh at the playhead' }).click();
  const effects = async () => (await tracks()).filter((track) => track.role === 'SFX').map((track) => track.clips.length);
  await expect.poll(effects).toEqual([1]);
  // The same moment is taken now, so the next sound gets another track instead of moving away.
  await media.getByRole('button', { name: 'Add Whoosh at the playhead' }).click();
  await expect.poll(effects).toEqual([1, 1]);
  expect((await bridge(page, 'getLocalProjectContent', projectId)).assets.filter((item) => item.fileName === 'Whoosh.wav')).toHaveLength(1);

  await page.locator('.timeline-clip.is-video').first().click();
  const looks = page.getByRole('group', { name: 'Looks' });
  await looks.getByRole('button', { name: 'Noir' }).click();
  await expect.poll(async () => (await clip()).effects?.color).toEqual({ brightness: -0.05, contrast: 1.5, saturation: 0 });
  await expect(looks.getByRole('button', { name: 'Noir' })).toHaveAttribute('aria-pressed', 'true');
  if (process.env.ACP_E2E_SHOTS) await page.screenshot({ path: join(process.env.ACP_E2E_SHOTS, 'sounds-looks.png') });
  await looks.getByRole('button', { name: 'Original' }).click();
  await expect.poll(async () => (await clip()).effects ?? null).toBeNull();

  await exportTimeline(app, page, projectId, join(userDataDir, 'sounds.mp4'));
  await app.close();
});
