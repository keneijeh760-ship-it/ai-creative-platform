import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { compileComposition, type CompositionClipSnapshot } from './compile-composition';
import { runBinary, runFfmpeg } from './ffmpeg';

let dir = '';
beforeAll(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'crop-'));
  // Red, green, blue and yellow quarters, a blue picture, and a red square that is see-through around it.
  const quarters = 'color=red:s=320x180,drawbox=160:0:160:90:lime:fill,drawbox=0:90:160:90:blue:fill,drawbox=160:90:160:90:yellow:fill,format=rgb24';
  await runFfmpeg(['-y', '-f', 'lavfi', '-i', quarters, '-frames:v', '1', join(dir, 'quarters.png')]);
  await runFfmpeg(['-y', '-f', 'lavfi', '-i', 'color=blue:s=300x300', '-frames:v', '1', join(dir, 'blue.png')]);
  await runFfmpeg(['-y', '-f', 'lavfi', '-i', 'color=black@0:s=200x200,format=rgba,drawbox=50:50:100:100:red:fill:replace=1', '-frames:v', '1', join(dir, 'logo.png')]);
});
afterAll(() => fs.rm(dir, { recursive: true, force: true }));

/** Colours of the exported frame at places given as shares, each as a word. */
async function look(clip: Partial<CompositionClipSnapshot>, places: [number, number][], below?: string): Promise<string[]> {
  const outFile = join(dir, 'out', `${Math.random()}.mp4`);
  const whole = (assetId: string): CompositionClipSnapshot => ({ id: assetId, assetId, sourceKind: 'IMAGE', startSeconds: 0, durationSeconds: 0.2, inPointSeconds: 0 });
  const name = clip.assetId ?? 'quarters';
  await compileComposition({
    snapshot: {
      revision: 1,
      width: 320,
      height: 180,
      frameRate: 30,
      tracks: [...(below ? [{ kind: 'VIDEO' as const, sortIndex: 0, clips: [whole(below)] }] : []), { kind: 'VIDEO', sortIndex: 1, clips: [{ ...whole(name), id: 'top', ...clip }] }],
    },
    paths: Object.fromEntries(['quarters', 'blue', 'logo'].map((id) => [id, join(dir, `${id}.png`)])),
    outFile,
  });
  const raw = join(dir, 'frame.rgb');
  await runBinary('ffmpeg', ['-y', '-i', outFile, '-vf', 'select=eq(n\\,2)', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', raw]);
  const pixels = await fs.readFile(raw);
  return places.map(([x, y]) => {
    const at = (Math.floor(y * 180) * 320 + Math.floor(x * 320)) * 3;
    const on = [0, 1, 2].map((i) => (pixels[at + i]! > 110 ? 1 : 0)).join('');
    return { '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow', '000': 'black', '111': 'white' }[on] ?? on;
  });
}

const CORNERS: [number, number][] = [[0.05, 0.1], [0.95, 0.1], [0.05, 0.9], [0.95, 0.9]];

test('only the kept part of a clip is exported, and it fills the frame', async () => {
  expect(await look({ crop: { left: 0.5, top: 0.5, right: 0, bottom: 0 } }, CORNERS)).toEqual(['yellow', 'yellow', 'yellow', 'yellow']);
}, 60_000);

test('a colour or a picture shows around a clip and through its see-through parts', async () => {
  const right = { left: 0.5, top: 0, right: 0.25, bottom: 0 };
  expect(await look({ crop: right, background: { color: '#ffffff' } }, [[0.05, 0.5], [0.95, 0.5], [0.5, 0.1], [0.5, 0.9]])).toEqual(['white', 'white', 'green', 'yellow']);
  expect(await look({ crop: right }, [[0.05, 0.5]])).toEqual(['black']);
  expect(await look({ assetId: 'logo', background: { assetId: 'blue' } }, [[0.02, 0.5], [0.3, 0.5], [0.5, 0.5]])).toEqual(['blue', 'blue', 'red']);
}, 60_000);

test('a picture on top is cropped, and the track below shows around it', async () => {
  const crop = { left: 0, top: 0, right: 0.5, bottom: 0.5 };
  expect(await look({ crop, layout: { x: 0.25, y: 0.25, scale: 0.4 } }, [[0.25, 0.25], [0.08, 0.1], [0.42, 0.4], [0.6, 0.6]], 'blue')).toEqual(['red', 'red', 'red', 'blue']);
}, 60_000);

test('a background that is missing stops the export', async () => {
  await expect(look({ background: { assetId: 'gone' } }, [])).rejects.toThrow(/offline/);
});
