import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page, test } from '@playwright/test';
import { bridge, chooseFiles, exportTimeline, ffmpeg, launchApp, newUserDataDir, openProject } from './support';

const execFileAsync = promisify(execFile);

async function videoSize(path: string): Promise<string> {
  const { stdout } = await execFileAsync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path]);
  return stdout.trim();
}

test('a vertical project is created, filled, changed to square and exported in each shape', async () => {
  const userDataDir = await newUserDataDir();
  const out = process.env.SHAPE_OUTPUT ?? userDataDir;
  const source = join(userDataDir, 'wide.mp4');
  await ffmpeg('-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source);
  const { app, page } = await launchApp(userDataDir);
  await page.getByRole('button', { name: /local project$/i }).first().click();
  await page.getByLabel('Name').fill('Tall');
  await page.getByRole('radio', { name: /9:16/ }).check();
  await page.getByRole('button', { name: 'Create local project' }).click();
  const size = (text: string) => expect(page.getByText(`${text}, 30 fps`)).toBeVisible();
  await size('1080 x 1920');

  const projectId = (await bridge(page, 'listLocalProjects')).projects[0]!.projectId;
  await chooseFiles(app, [source]);
  const [asset] = await bridge(page, 'importLocalProjectMedia', projectId);
  const { clipId } = await bridge(page, 'addLocalClip', projectId, { assetId: asset!.id });
  const captions = { preset: 'hormozi_pop' as const, cues: [{ startSeconds: 0, endSeconds: 2, text: 'Clear of the TikTok buttons' }] };
  await bridge(page, 'setLocalClipEffects', projectId, { clipId, effects: { captions } });
  await openProject(page, 'Tall');

  const choose = async (page: Page, item: string) => {
    await page.getByRole('button', { name: 'Video shape' }).click();
    await page.getByRole('menu', { name: 'Video shape' }).getByText(item).click();
  };
  await choose(page, 'Fill frame with all clips');
  await expect.poll(async () => (await bridge(page, 'getLocalProjectContent', projectId)).composition.tracks[0]!.clips[0]!.effects?.transform?.scale).toBe(3.17);
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, 'desktop-9x16.png') });
  await exportTimeline(app, page, projectId, join(out, 'desktop-9x16.mp4'));
  expect(await videoSize(join(out, 'desktop-9x16.mp4'))).toBe('1080,1920');

  await choose(page, 'Square 1:1');
  await size('1080 x 1080');
  await exportTimeline(app, page, projectId, join(out, 'desktop-1x1.mp4'));
  expect(await videoSize(join(out, 'desktop-1x1.mp4'))).toBe('1080,1080');
  await choose(page, 'Wide 16:9');
  await size('1920 x 1080');
  await exportTimeline(app, page, projectId, join(out, 'desktop-16x9.mp4'));
  expect(await videoSize(join(out, 'desktop-16x9.mp4'))).toBe('1920,1080');

  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  await undo.click();
  await size('1080 x 1080');
  await undo.click();
  await size('1080 x 1920');
  await app.close();
});
