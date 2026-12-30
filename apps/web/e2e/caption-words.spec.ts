import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines, type TestClip } from './engines';
import { addToTimeline, changeSaved, createProject, importFiles, makeCountedVideo, openEditor, timeline, workFolder } from './support';

const cues = [{ startSeconds: 0, endSeconds: 2, text: 'We made ṣé this today', wordStarts: [0, 0.2, 0.9, 1.1, 1.6], marks: [{ from: 1, to: 1, color: '#ff4d4d' }, { from: 3, to: 3, color: '#4dd2ff', font: 'anton', size: 1.6 }] }];
const box = { color: '#111111', opacity: 0.8 };

test('words of a caption look the same and change at the same time in all three places', async ({ page }) => {
  const looks = [
    { style: { wordsShown: 1 } },
    { style: { wordsShown: 2, highlight: '#ffe14d' } },
    { style: { animation: 'words' } },
    { style: { highlightBox: '#7c3aed' } },
    { style: { highlightBox: '#7c3aed', highlight: '#ffe14d', box } },
    { style: { box, animation: 'words' }, cues: cues.map(({ wordStarts: _, ...cue }) => cue) },
  ];
  const files = Object.fromEntries(looks.map((_, i) => [`grey${i}.mp4`, ['-f', 'lavfi', '-i', 'color=c=0x5a5a5a:size=1280x720:rate=30:duration=2', ...BT709]]));
  const clips = looks.map((look, i): TestClip => ({ file: `grey${i}.mp4`, startSeconds: i * 2, seconds: 2, effects: { captions: { preset: 'clean_lower', cues, ...look, style: { ...look.style, size: 2 } } } }));
  // Just before and after a word is said, and near the end.
  const frames = looks.flatMap((_, i) => [26, 28, 55].map((frame) => i * 60 + frame));
  await compareEngines(page, 'Words', { files, clips, frames, whole: true });
});

test('single words get their own look by selecting them, and splitting keeps it', async ({ page }) => {
  const dir = await workFolder();
  await openEditor(page);
  await createProject(page, 'Styled');
  await importFiles(page, [await makeCountedVideo(join(dir, 'talk.mp4'), 4)]);
  await addToTimeline(page, 'talk.mp4');
  await expect(timeline(page).getByText('1 clip', { exact: true })).toBeVisible();
  await expect(page.getByText(/Saved in this browser/)).toBeVisible();
  await changeSaved(page, { cues: [{ startSeconds: 0, endSeconds: 2, text: 'Save mobile data today', wordStarts: [0, 0.3, 1.2, 1.5] }] });
  await page.reload();
  await page.getByText('Styled', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Captions', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Captions', exact: true });
  await panel.getByRole('button', { name: 'Style words of caption 1' }).click();
  await panel.getByRole('button', { name: 'data', exact: true }).click();
  await panel.getByRole('button', { name: 'Huge', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Huge', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByText('Font, colors and animation').click();
  await panel.getByLabel('Words at a time').selectOption({ index: 2 });
  if (process.env.PT_OUT) await page.screenshot({ path: join(process.env.PT_OUT, 'words-panel.png') });
  const text = panel.getByRole('textbox', { name: 'Text of caption 1', exact: true });
  await text.focus();
  await text.press('Home');
  for (let i = 0; i < 12; i++) await text.press('ArrowRight');
  await text.press('Control+Enter');
  await expect(text).toHaveValue('Save mobile');
  // The second caption starts when its first word is said.
  await expect(panel.getByRole('group', { name: 'Times of caption 2', exact: true }).getByLabel('Start')).toHaveValue('00:00:01:06');
  await panel.getByRole('button', { name: 'Style words of caption 2' }).click();
  await panel.getByRole('button', { name: 'data', exact: true }).last().click();
  await expect(panel.getByRole('button', { name: 'Huge', exact: true }).last()).toHaveAttribute('aria-pressed', 'true');
});
