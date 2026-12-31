import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { BT709, compareEngines, testId } from './engines';
import { createProject, ffmpeg, importFiles, openEditor, workFolder } from './support';

const COLOURS = ['red', 'lime', 'blue', 'yellow'];
/** One frame for each length in seconds. With `clear`, a square on a see-through picture. */
const gif = (lengths: number[], clear = false) => [
  ...lengths.flatMap((_, i) => ['-f', 'lavfi', '-i', `color=${COLOURS[i]}:size=${clear ? '160x160' : '640x360'}:rate=100:duration=0.01`]),
  '-filter_complex',
  `${lengths.map((_, i) => `[${i}]settb=1/100,setpts=${Math.round(lengths.slice(0, i).reduce((a, b) => a + b, 0) * 100)}${clear ? `,format=rgba,pad=640:360:${i * 160}:100:color=black@0` : ''}[v${i}]`).join(';')};${lengths.map((_, i) => `[v${i}]`).join('')}interleave=n=${lengths.length},split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=dither=none`,
  '-fps_mode', 'passthrough', '-final_delay', String(Math.round(lengths[lengths.length - 1]! * 100)), '-loop', '0',
];

test('moving GIFs look the same in all three places', async ({ page }) => {
  await compareEngines(page, 'Gifs', {
    files: {
      'uneven.gif': gif([0.1, 0.5, 0.25]),
      'one.gif': gif([0.1]),
      'clear.gif': gif([0.2, 0.4, 0.2], true),
      'grey.mp4': ['-f', 'lavfi', '-i', 'color=0x808080:size=1280x720:rate=30:duration=2', '-vf', 'scale=out_color_matrix=bt709', ...BT709],
    },
    clips: [
      // The cover stays, whatever moves below it.
      { file: 'uneven.gif', startSeconds: 0, seconds: 2, effects: { hide: { style: 'solid', assetId: '', covers: [{ id: testId(1), kind: 'area', keys: [[0, 0.1, 0.2, 0.3, 0.6]] }] } } },
      { file: 'one.gif', startSeconds: 2, seconds: 1 },
      { file: 'grey.mp4', startSeconds: 3, seconds: 2 },
      { file: 'clear.gif', onTop: true, startSeconds: 3, seconds: 2, effects: { layout: { x: 0.5, y: 0.5, scale: 0.8 } } },
    ],
    frames: [1, 4, 16, 19, 24, 27, 40, 75, 92, 100, 112, 116, 130],
    whole: true,
  });
});

test('a damaged GIF is refused with a reason', async ({ page }) => {
  const dir = await workFolder();
  await ffmpeg('-f', 'lavfi', '-i', 'color=red:size=8x8:rate=1:duration=1', '-f', 'rawvideo', join(dir, 'broken.gif'));
  await openEditor(page);
  await createProject(page, 'Broken');
  await importFiles(page, [join(dir, 'broken.gif')]);
  await expect(page.getByText(/could not be read/).first()).toBeVisible();
});
