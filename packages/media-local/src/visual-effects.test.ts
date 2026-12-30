import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileComposition, type CompositionClipSnapshot, type CompositionTitle, type CompositionTrackSnapshot, planRenderSections } from './compile-composition';
import { runBinary, runFfmpeg } from './ffmpeg';
import { softwareH264Args } from './native-engine';
import { cubeFile, ease, fadeAt, FILTERS, lookMatrix, MOTIONS, motionAt, placeAt, screenKey, TRANSITIONS, vignetteAt, vignetteStops } from './visual-effects';

const WIDTH = 160;
const HEIGHT = 90;
let root = '';
const paths: Record<string, string> = {};

const clip = (assetId: string, startSeconds: number, durationSeconds: number, extra: Partial<CompositionClipSnapshot> = {}): CompositionClipSnapshot => ({
  id: `${assetId}-${startSeconds}`,
  assetId,
  sourceKind: assetId === 'half' ? 'IMAGE' : 'VIDEO',
  startSeconds,
  durationSeconds,
  inPointSeconds: 0,
  ...extra,
});

async function render(name: string, tracks: CompositionTrackSnapshot[], titles: CompositionTitle[] = [], maxSourcesPerPass?: number) {
  const outFile = join(root, name, 'out.mp4');
  await compileComposition({
    snapshot: { revision: 1, width: WIDTH, height: HEIGHT, frameRate: 30, tracks, titles },
    paths,
    outFile,
    ...(maxSourcesPerPass ? { maxSourcesPerPass } : {}),
  });
  return outFile;
}

/** Colours at places in one frame, given as shares of the frame. */
async function pixels(file: string, frame: number, ...places: [number, number][]): Promise<number[][]> {
  const args = ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'];
  const { stdout } = await runBinary('ffmpeg', args);
  expect(stdout.length).toBe(WIDTH * HEIGHT * 3);
  return places.map(([x, y]) => {
    const at = (Math.floor(y * HEIGHT) * WIDTH + Math.floor(x * WIDTH)) * 3;
    return [...stdout.subarray(at, at + 3)];
  });
}
const near = (actual: number[], wanted: number[], by = 14) => {
  const off = Math.max(...actual.map((value, i) => Math.abs(value - wanted[i]!)));
  expect(off, `${actual} should be ${wanted}`).toBeLessThanOrEqual(by);
};
const RED = [200, 40, 40];
const BLUE = [40, 40, 200];
const BLACK = [0, 0, 0];

describe('effects in the FFmpeg export', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'acp-effects-'));
    const encode = [...(await softwareH264Args()), '-pix_fmt', 'yuv420p'];
    const make = async (name: string, args: string[]) => {
      paths[name.split('.')[0]!] = join(root, name);
      await runFfmpeg(['-y', ...args, join(root, name)]);
    };
    const colour = (rgb: number[]) => `color=c=0x${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}:s=160x90:r=30:d=2`;
    const tone = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2:sample_rate=48000,volume=4'];
    await make('red.mp4', ['-f', 'lavfi', '-i', colour(RED), ...tone, ...encode, '-c:a', 'aac', '-shortest']);
    await make('blue.mp4', ['-f', 'lavfi', '-i', colour(BLUE), ...encode]);
    await make('narrow.mp4', ['-f', 'lavfi', '-i', colour(BLUE).replace('160x90', '40x90'), ...encode]);
    await make('screen.mp4', ['-f', 'lavfi', '-i', `${colour([30, 180, 60])},drawbox=48:0:64:90:0x969696:fill,drawbox=112:0:48:90:0xc89678:fill`, ...encode]);
    // Left half white, right half see-through.
    await make('half.png', ['-f', 'lavfi', '-i', "color=c=white:s=80x80,format=rgba,geq=r=255:g=255:b=255:a='if(lt(X,40),255,0)'", '-frames:v', '1']);
  }, 60_000);
  afterAll(() => fs.rm(root, { recursive: true, force: true }));

  it('gives every filter the colour the preview calculates', async () => {
    const chosen = FILTERS.filter((_, i) => i % 4 === 0);
    const file = await render('filters', [
      { kind: 'VIDEO', clips: chosen.map((item, i) => clip('red', i * 0.2, 0.2, { look: { id: item.id, strength: 0.8, temperature: 0.2 } })) },
    ]);
    const plain = (await pixels(await render('plain', [{ kind: 'VIDEO', clips: [clip('red', 0, 0.2)] }]), 2, [0.5, 0.5]))[0]!.map((v) => v / 255);
    for (const [i, item] of chosen.entries()) {
      const m = lookMatrix({ id: item.id, strength: 0.8, temperature: 0.2 })!;
      const wanted = [0, 4, 8].map((at) => 255 * Math.min(1, Math.max(0, m[at]! * plain[0]! + m[at + 1]! * plain[1]! + m[at + 2]! * plain[2]! + m[at + 3]!)));
      near((await pixels(file, i * 6 + 3, [0.5, 0.5]))[0]!, wanted, 8);
    }
  });

  it('moves, uncovers and mixes the two clips of every transition as the preview does', async () => {
    const seconds = 0.4;
    await Promise.all([0, 1, 2].map(async (lane) => {
      for (const [index, transition] of TRANSITIONS.entries()) {
        if (index % 3 !== lane) continue;
        const file = await render(`t-${transition.id}`, [
          { kind: 'VIDEO', clips: [clip('red', 0, 0.5), clip('blue', 0.5, 0.6, { transitionIn: { id: transition.id, seconds } })] },
        ]);
        const places: [number, number][] = [[0.1, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9], [0.5, 0.5]];
        const [before, after] = [await pixels(file, 10, ...places), await pixels(file, 30, ...places)];
        before.forEach((value) => near(value, RED));
        after.forEach((value) => near(value, BLUE));
        const p = 4 / 12;
        const during = await pixels(file, 19, ...places);
        places.forEach(([x, y], i) => {
          if (transition.dip) {
            const level = transition.dip === '#ffffff' ? 255 : 0;
            near(during[i]!, RED.map((v) => v + (level - v) * 2 * p), 30);
            return;
          }
          const inside = (move: ReturnType<typeof placeAt>) => {
            const [u, v] = [(x - 0.5 - move.x) / move.scale + 0.5, (y - 0.5 - move.y) / move.scale + 0.5];
            const h = move.hidden;
            return u >= 0 && u < 1 && v >= 0 && v < 1 && (!h || (x >= h.left && x < 1 - h.right && y >= h.top && y < 1 - h.bottom));
          };
          const old = inside(placeAt(transition.outgoing ?? {}, p)) ? RED : BLACK;
          const now = placeAt(transition.incoming, p);
          near(during[i]!, inside(now) ? old.map((v, c) => v + (BLUE[c]! - v) * now.opacity) : old, 24);
        });
      }
    }));
  });

  it('draws a picture on top with its place, size and see-through parts', async () => {
    const file = await render('layers', [
      { kind: 'VIDEO', sortIndex: 0, clips: [clip('red', 0, 1)] },
      { kind: 'VIDEO', sortIndex: 1, clips: [clip('half', 0, 0.5, { layout: { x: 0.25, y: 0.5, scale: 0.5 } }), clip('half', 0.5, 0.5, { layout: { x: 0.25, y: 0.5, scale: 0.5, flipX: true, opacity: 0.5 } })] },
    ]);
    // The picture is 45 pixels wide, so it goes from 17 to 62 of 160.
    const [shown, clear, outside] = await pixels(file, 5, [0.18, 0.5], [0.33, 0.5], [0.7, 0.5]);
    near(shown!, [255, 255, 255]);
    near(clear!, RED);
    near(outside!, RED);
    const [mirrored, mixed] = await pixels(file, 25, [0.18, 0.5], [0.33, 0.5]);
    near(mirrored!, RED);
    near(mixed!, RED.map((v) => (v + 255) / 2), 20);
  });

  it('fades picture and sound, darkens edges and adds bars', async () => {
    const file = await render('fades', [
      { kind: 'VIDEO', clips: [clip('red', 0, 2, { fadeInSeconds: 0.5, fadeOutSeconds: 0.5, audio: { fadeInSeconds: 1 }, videoEffects: [{ id: 'vignette', amount: 1 }, { id: 'bars', amount: 0.5 }, { id: 'from-the-future', amount: 1 }] })] },
    ]);
    const [start] = await pixels(file, 0, [0.5, 0.5]);
    near(start!, BLACK);
    const [middle, bar, edge] = await pixels(file, 30, [0.5, 0.5], [0.5, 0.05], [0.02, 0.5]);
    near(middle!, RED);
    near(bar!, BLACK);
    near(edge!, RED.map((v) => v * (1 - vignetteAt(1, 0.96 / Math.SQRT2))), 20);
    near((await pixels(file, 59, [0.5, 0.5]))[0]!, BLACK, 24);
    const loud = async (at: number) => {
      const { stderr } = await runFfmpeg(['-ss', String(at), '-t', '0.1', '-i', file, '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-']);
      return Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1]);
    };
    expect((await loud(1.4)) - (await loud(0.2))).toBeGreaterThan(8);
  });

  it('draws titles and styled captions in their colours, also when the video is made in sections', async () => {
    const captions = { preset: 'hormozi_pop' as const, cues: [{ startSeconds: 0, endSeconds: 1, text: 'one two' }], style: { box: { color: '#00ff00', opacity: 1 }, position: { x: 0.5, y: 0.85 } } };
    const clips = [clip('red', 0, 0.5, { captions }), clip('red', 0.5, 0.5), clip('blue', 1, 0.5, { transitionIn: { id: 'dissolve', seconds: 0.3 } })];
    const file = await render('text', [{ kind: 'VIDEO', clips }], [{ startSeconds: 0.2, durationSeconds: 1.2, text: 'IIIII IIIII', style: { color: '#ffff00', size: 4, animation: 'fade' } }], 2);
    const around = async (frame: number, y: number) => pixels(file, frame, ...Array.from({ length: 60 }, (_, i): [number, number] => [0.2 + i / 100, y]));
    const has = (row: number[][], test: (rgb: number[]) => boolean) => row.some(test);
    const yellow = ([r, g, b]: number[]) => r! > 170 && g! > 170 && b! < 110;
    expect(has(await around(2, 0.5), yellow)).toBe(false);
    expect(has(await around(20, 0.5), yellow)).toBe(true);
    expect(has(await around(33, 0.5), yellow)).toBe(true);
    expect(has(await around(8, 0.85), ([r, g]) => g! > 180 && r! < 90)).toBe(true);
    near((await pixels(file, 31, [0.02, 0.05]))[0]!, RED.map((v, i) => v + (BLUE[i]! - v) / 9), 24);
  });

  it('takes a green screen out and leaves other colours alone', async () => {
    const layout = { x: 0.5, y: 0.5, scale: 1 };
    const file = await render('key', [
      { kind: 'VIDEO', sortIndex: 0, clips: [clip('red', 0, 0.5)] },
      { kind: 'VIDEO', sortIndex: 1, clips: [clip('screen', 0, 0.5, { layout, videoEffects: [{ id: 'key_green', amount: 0.5 }] })] },
    ]);
    const [green, grey, skin] = await pixels(file, 5, [0.15, 0.5], [0.5, 0.5], [0.85, 0.5]);
    near(green!, RED);
    near(grey!, [150, 150, 150]);
    near(skin!, [200, 150, 120]);
  });

  it('fills the space beside a narrow clip with a blurred copy', async () => {
    const file = await render('backdrop', [
      { kind: 'VIDEO', clips: [clip('narrow', 0, 0.3), clip('narrow', 0.3, 0.3, { videoEffects: [{ id: 'backdrop', amount: 0.5 }] })] },
    ]);
    near((await pixels(file, 4, [0.05, 0.5]))[0]!, BLACK);
    const [side, middle] = await pixels(file, 13, [0.05, 0.5], [0.5, 0.5]);
    near(side!, BLUE);
    near(middle!, BLUE);
  });

  it('calculates the screen key in step with the FFmpeg filter', () => {
    for (const id of ['key_green', 'key_blue']) {
      const key = screenKey([{ id, amount: 0.5 }])!;
      const opacity = (rgb: number[]) => Math.min(1, Math.max(0, rgb.reduce((sum, value, i) => sum + value * key.alpha[i]!, key.alpha[3])));
      expect(opacity([0.5, 0.5, 0.5])).toBe(1);
      expect(opacity(id === 'key_green' ? [0.1, 0.7, 0.2] : [0.1, 0.2, 0.7])).toBe(0);
      expect(opacity(id === 'key_green' ? [0.1, 0.2, 0.7] : [0.1, 0.7, 0.2])).toBe(1);
    }
    expect(screenKey([{ id: 'blur', amount: 1 }])).toBeNull();
  });

  it('renders every movement', async () => {
    const file = await render('motions', [{ kind: 'VIDEO', clips: MOTIONS.map((motion, i) => clip('red', i * 0.2, 0.2, { motion: motion.id })) }]);
    for (let i = 0; i < MOTIONS.length; i++) for (const value of await pixels(file, i * 6 + 3, [0.01, 0.01], [0.99, 0.99], [0.5, 0.5])) near(value, RED);
  });
});

describe('effect rules', () => {
  it('shows nothing for a name it does not know, and keeps a neutral look out of the way', () => {
    expect(lookMatrix({ id: 'from-the-future' })).toBeNull();
    expect(lookMatrix({ id: 'neon', strength: 0 })).toBeNull();
    expect(lookMatrix({ temperature: 0.5 })![0]).toBeGreaterThan(1);
    expect(cubeFile(lookMatrix({ id: 'neon' })!).trim().split('\n')).toHaveLength(9);
  });
  it('has different names, and every transition starts at the old clip and ends at the new one', () => {
    for (const list of [FILTERS, TRANSITIONS, MOTIONS]) expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
    for (const { incoming } of TRANSITIONS) expect(placeAt(incoming, 1)).toMatchObject({ x: 0, y: 0, scale: 1, opacity: 1 });
  });
  it('never uncovers an edge of the frame while a clip moves', () => {
    for (const motion of MOTIONS)
      for (let t = 0; t <= 4; t += 0.01) {
        const { x, y, scale } = motionAt(motion, t, 4);
        expect((scale - 1) / 2 - Math.max(Math.abs(x), Math.abs(y)), motion.id).toBeGreaterThanOrEqual(-1e-9);
      }
  });
  it('fades, eases and darkens within bounds', () => {
    expect([ease(0), ease(0.5), ease(1)]).toEqual([0, 0.5, 1]);
    expect([fadeAt(0, 4, 1, 1), fadeAt(2, 4, 1, 1), fadeAt(3.5, 4, 1, 1), fadeAt(9, 4)]).toEqual([0, 1, 0.5, 1]);
    expect(vignetteStops(1)[13]).toEqual({ at: 1, opacity: 1 });
  });
  it('does not cut a long video inside a transition', () => {
    const clips = Array.from({ length: 6 }, (_, i) => ({ startFrame: i * 10, endFrame: i * 10 + 10 }));
    const cuts = (whole: { startFrame: number; endFrame: number }[]) => planRenderSections(clips, 60, 2, whole).map((item) => item.endFrame);
    expect(cuts([])).toEqual([20, 40, 60]);
    expect(cuts([{ startFrame: 20, endFrame: 25 }])).not.toContain(20);
  });
});
