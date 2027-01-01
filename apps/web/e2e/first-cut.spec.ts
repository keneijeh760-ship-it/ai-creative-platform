import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createProject, exportVideo, ffmpeg, importFiles, openEditor, probe, timeline, workFolder } from './support';

const shot = async (page: Page, name: string) => {
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, `${name}.png`) });
};

test('one button makes a first cut without speech recognition, one undo takes it back, and plain requests are understood', async ({ page }) => {
  test.setTimeout(process.env.CI ? 1_200_000 : 400_000);
  const dir = await workFolder();
  // Sound from 1 to 4, 5 to 9 and 10.5 to 14 s.
  await ffmpeg(
    ...['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=14'],
    ...['-f', 'lavfi', '-i', "aevalsrc='if(between(t,1,4)+between(t,5,9)+gte(t,10.5),0.3*sin(2*PI*300*t),0)':s=48000:d=14"],
    ...['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'talk.mp4')],
  );
  await openEditor(page);
  await createProject(page, 'Talk');
  await expect(page.getByRole('region', { name: 'First cut' })).toHaveCount(0);
  await importFiles(page, [join(dir, 'talk.mp4')]);
  const bar = page.getByRole('region', { name: 'First cut' });
  await expect(bar).toBeVisible({ timeout: 60_000 });
  await shot(page, 'fc-bar');
  await bar.getByRole('button', { name: 'Make my first cut' }).click();
  const choose = page.getByRole('dialog', { name: 'Make my first cut' });
  await expect(choose.getByRole('checkbox', { name: 'Captions' })).toBeDisabled();
  await expect(choose.getByText(/Not available in the browser yet/)).toBeVisible();
  for (const name of ['Remove pauses', 'Zooms', 'Quiet music']) await expect(choose.getByRole('checkbox', { name })).toBeChecked();
  await shot(page, 'fc-choose');
  await choose.getByRole('button', { name: 'Make the cut' }).click();

  const done = page.getByRole('dialog', { name: 'Your first cut is ready' });
  await expect(done).toBeVisible({ timeout: 120_000 });
  const lines = await done.getByRole('listitem').allTextContents();
  console.warn(lines.join(' | '));
  expect(lines.slice(0, 3)).toEqual(['Put talk.mp4 on the timeline', 'Removed 3 pauses, 3 s', 'Zoomed in a little on 1 piece']);
  expect(lines[3]).toMatch(/^Added ".+" quietly under the voice$/);
  await shot(page, 'fc-done');
  await done.getByRole('button', { name: 'Keep it' }).click();
  await expect(timeline(page).locator('.timeline-clip.is-video')).toHaveCount(3);
  await expect(timeline(page).locator('.timeline-clip.is-audio')).toHaveCount(1);
  await expect(bar).toHaveCount(0);
  await shot(page, 'fc-timeline');
  const out = join(dir, 'out.mp4');
  const saved = await exportVideo(page, out);
  await saved.getByRole('button', { name: /Close|Done/ }).first().click();
  const { duration } = await probe(out);
  console.warn('exported', duration);
  expect(Math.abs(duration - 11)).toBeLessThan(0.15);

  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(timeline(page).locator('.timeline-clip')).toHaveCount(0);

  // The same from the assistant, and its own way back.
  const assistant = page.getByRole('region', { name: 'Assistant', exact: true });
  if (!(await assistant.isVisible())) await page.getByRole('button', { name: 'Assistant panel', exact: true }).click();
  const ask = async (text: string) => {
    await assistant.getByRole('textbox', { name: 'Ask the assistant to edit' }).fill(text);
    await assistant.getByRole('button', { name: 'Send', exact: true }).click();
  };
  await ask('add captions');
  await expect(assistant.getByText('Put a video on the timeline first. Then ask again.')).toBeVisible();
  await ask('make this good');
  await choose.getByRole('checkbox', { name: 'Quiet music' }).uncheck();
  await choose.getByRole('button', { name: 'Make the cut' }).click();
  await expect(done.getByRole('listitem')).toHaveCount(3);
  // What is typed behind an open window is lost, and a slow computer needs a moment to close it.
  await done.getByRole('button', { name: 'Undo all' }).click();
  await expect(done).toHaveCount(0);
  await expect(timeline(page).locator('.timeline-clip')).toHaveCount(0);
  await ask('edit this for me');
  await choose.getByRole('button', { name: 'Make the cut' }).click();
  await done.getByRole('button', { name: 'Keep it' }).click();
  await expect(done).toHaveCount(0);
  await ask('caption this');
  await expect(assistant.getByText(/Captions cannot be made from speech in the browser yet/)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Captions', exact: true }).getByRole('button', { name: 'Open SRT file' })).toBeVisible();
  await expect(assistant.getByRole('alert')).toHaveCount(0);
  await shot(page, 'fc-captions');
});
