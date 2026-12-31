import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines } from './engines';
import { addToTimeline, createProject, ffmpeg, importFiles, openEditor, timeline, workFolder } from './support';

const source = (picture: string, seconds: number) => ['-f', 'lavfi', '-i', `${picture}:size=1280x720:rate=30:duration=${seconds}`, '-vf', 'scale=out_color_matrix=bt709', ...BT709];

test('coming in, going out and keeping moving look the same in all three places', async ({ page }) => {
  const layout = { x: 0.4, y: 0.55, scale: 0.5 };
  const move = (id: string) => ({ id, seconds: 0.4 });
  const tops = [
    { layout, moves: { in: move('left'), out: move('drop') } },
    { layout: { ...layout, rotation: 15 }, moves: { in: move('pop'), out: move('grow') } },
    { layout, moves: { in: move('drift'), out: move('land'), loop: 'heartbeat' } },
    { layout: { ...layout, opacity: 0.8 }, moves: { loop: 'blink' } },
  ];
  await compareEngines(page, 'Moves', {
    files: { 'bars.mp4': source('smptebars=sar=1', 1), 'colours.mp4': source('gradients=speed=0.00001:n=2:c0=0x9a6a3c:c1=0x2f6f8f:x0=0:y0=0:x1=1279:y1=719', 4) },
    clips: [{ file: 'colours.mp4', startSeconds: 0, seconds: 4 }, ...tops.map((effects, i) => ({ file: 'bars.mp4', onTop: true, startSeconds: i, seconds: 1, effects }))],
    frames: tops.flatMap((_, i) => [3, 8, 20, 26].map((frame) => i * 30 + frame)),
    whole: true,
  });
});

test('one move goes on all selected clips together, and one undo takes it off', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg(...source('smptebars=sar=1', 1), join(dir, 'bars.mp4'));
  await openEditor(page);
  await createProject(page, 'Together');
  await importFiles(page, [join(dir, 'bars.mp4')]);
  await addToTimeline(page, 'bars.mp4');
  await addToTimeline(page, 'bars.mp4');
  const clips = timeline(page).getByRole('button', { name: /^bars\.mp4, starts at/ });
  await expect(clips).toHaveCount(2);
  await clips.first().click();
  await clips.last().click({ modifiers: ['Control'] });
  const effects = page.getByRole('region', { name: 'Inspector' }).getByRole('tab', { name: 'Effects' });
  await effects.click();
  const all = page.getByLabel('Change all 2 selected clips');
  await all.check();
  await page.getByLabel('Comes in', { exact: true }).selectOption({ label: 'Pop' });
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'moves-panel.png') });
  const shows = async (value: string) => {
    for (const clip of [clips.first(), clips.last()]) {
      await clip.click();
      await effects.click();
      await expect(page.getByLabel('Comes in', { exact: true })).toHaveValue(value);
    }
  };
  await shows('pop');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await shows('');
});
