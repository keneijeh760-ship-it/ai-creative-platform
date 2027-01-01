import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jpegSize } from '@acp/agent-runtime';
import { expect, it } from 'vitest';
import { runBinary } from './ffmpeg';
import { pictureSheet, sheetMoments } from './picture-sheet';

it('spreads the pictures over few or many files', () => {
  const files = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `f${i}`, seconds: 12 }));
  expect(sheetMoments(files(1)).map(({ at }) => at)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5]);
  expect(sheetMoments(files(40))).toHaveLength(12);
  expect(new Set(sheetMoments(files(40)).map(({ file }) => file.id)).size).toBe(12);
  expect(sheetMoments([{ id: 'p', seconds: null }, { id: 'v', seconds: 6 }]).map(({ at }) => at)).toEqual([null, 0.5, 1.5, 2.5, 3.5, 4.5, 5.5]);
});

it('makes one picture out of several videos and a still', async () => {
  const folder = await fs.mkdtemp(join(tmpdir(), 'sheet-'));
  const [video, still] = [join(folder, 'a.mp4'), join(folder, 'b.png')];
  await runBinary('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=180x320:rate=30:duration=2', '-pix_fmt', 'yuv420p', video]);
  await runBinary('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:size=300x200', '-frames:v', '1', still]);
  const sheet = await pictureSheet([{ path: video, at: 0.5 }, { path: still, at: null }, { path: video, at: 1.5 }, { path: video, at: 1 }, { path: video, at: 0 }], true);
  expect(jpegSize(sheet.bytes)).toEqual({ width: 864, height: 768 });
  expect(sheet).toMatchObject({ width: 864, height: 768 });
  await fs.rm(folder, { recursive: true });
});
