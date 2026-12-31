import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileComposition, type CompositionClipSnapshot, type CompositionTitle, type CompositionTrackSnapshot, planRenderSections } from './compile-composition';
import { runBinary, runFfmpeg } from './ffmpeg';
import { softwareH264Args } from './native-engine';
import { toneAt, toneTables } from './tone';
import { BLENDS, cubeFile, ease, fadeAt, FILTERS, flashesAt, layoutAt, lookMatrix, maskPicture, MASKS, MOTIONS, motionAt, placeAt, screenKey, TRANSITIONS, vignetteAt, vignetteStops } from './visual-effects';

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

/** Every frame of a file. It is read once, because starting FFmpeg for each frame takes minutes on a busy computer. */
const frames = new Map<string, Promise<Buffer>>();
function framesOf(file: string): Promise<Buffer> {
  const known = frames.get(file) ?? runBinary('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2 ** 28 }).then(({ stdout }) => stdout);
  frames.set(file, known);
  return known;
}

/** Colours at places in one frame, given as shares of the frame. */
async function pixels(file: string, frame: number, ...places: [number, number][]): Promise<number[][]> {
  const size = WIDTH * HEIGHT * 3;
  const picture = (await framesOf(file)).subarray(frame * size, (frame + 1) * size);
  expect(picture.length).toBe(size);
  return places.map(([x, y]) => {
    const at = (Math.floor(y * HEIGHT) * WIDTH + Math.floor(x * WIDTH)) * 3;
    return [...picture.subarray(at, at + 3)];
  });
}
const near = (actual: number[], wanted: number[], by = 14) => {
  const off = Math.max(...actual.map((value, i) => Math.abs(value - wanted[i]!)));
  expect(off, `${actual} should be ${wanted}`).toBeLessThanOrEqual(by);
};
const RED = [200, 40, 40];
const BLUE = [40, 40, 200];
const BLACK = [0, 0, 0];

describe('effects in the FFmpeg export', { timeout: 180_000 }, () => {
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

  it('gives light, curves and a filter together the color the preview calculates', async () => {
    const look = { id: 'golden', exposure: 0.4, highlights: -0.5, shadows: 0.6, curves: { all: [0, 0.35, 0.6, 0.8, 1], blue: [0.2, 0.3, 0.5, 0.7, 0.9] } };
    const file = await render('tones', [{ kind: 'VIDEO', clips: [clip('red', 0, 0.2, { look }), clip('blue', 0.2, 0.2, { look, videoEffects: [{ id: 'sharpen', amount: 1 }] })] }]);
    const plain = await render('tones-plain', [{ kind: 'VIDEO', clips: [clip('red', 0, 0.2), clip('blue', 0.2, 0.2)] }]);
    const [tables, m] = [toneTables(look)!, lookMatrix(look)!];
    for (const frame of [2, 8]) {
      const rgb = (await pixels(plain, frame, [0.5, 0.5]))[0]!.map((v, i) => toneAt(tables[i]!, v / 255));
      const wanted = [0, 4, 8].map((at) => 255 * Math.min(1, Math.max(0, m[at]! * rgb[0]! + m[at + 1]! * rgb[1]! + m[at + 2]! * rgb[2]! + m[at + 3]!)));
      near((await pixels(file, frame, [0.5, 0.5]))[0]!, wanted, 8);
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
        const places: [number, number][] = [[0.1, 0.5], [0.9, 0.5], [0.5, 0.14], [0.5, 0.86], [0.5, 0.5]];
        const [before, after] = [await pixels(file, 10, ...places), await pixels(file, 30, ...places)];
        before.forEach((value) => near(value, RED));
        after.forEach((value) => near(value, BLUE));
        const p = 4 / 12;
        const during = await pixels(file, 19, ...places);
        places.forEach(([x, y], i) => {
          if (transition.dip) {
            const level = [1, 3, 5].map((at) => Number.parseInt(transition.dip!.slice(at, at + 2), 16));
            near(during[i]!, RED.map((v, c) => v + (level[c]! - v) * 2 * p), 30);
            return;
          }
          const inside = (move: ReturnType<typeof placeAt>) => {
            const angle = (-(move.turn ?? 0) * Math.PI) / 180;
            const [dx, dy] = [((x - 0.5 - move.x) * 16) / move.scale, ((y - 0.5 - move.y) * 9) / move.scale];
            const [u, v] = [(dx * Math.cos(angle) - dy * Math.sin(angle)) / 16 + 0.5, (dx * Math.sin(angle) + dy * Math.cos(angle)) / 9 + 0.5];
            const h = move.hidden;
            if (move.circle !== undefined && Math.hypot((x - 0.5) * 16, (y - 0.5) * 9) > (move.circle * Math.hypot(16, 9)) / 2) return false;
            return u >= 0 && u < 1 && v >= 0 && v < 1 && (!h || (x >= h.left && x < 1 - h.right && y >= h.top && y < 1 - h.bottom));
          };
          const old = inside(placeAt(transition.outgoing ?? {}, p)) ? RED : BLACK;
          const now = placeAt(transition.incoming, p);
          near(during[i]!, inside(now) ? old.map((v, c) => v + (BLUE[c]! - v) * now.opacity) : old, 32);
        });
      }
    }));
  });

  it('moves on exactly the frame the preview does', async () => {
    const file = await render('exact', [
      { kind: 'VIDEO', clips: [clip('red', 0, 0.5), clip('blue', 0.5, 0.6, { transitionIn: { id: 'slide_left', seconds: 0.4 } })] },
    ]);
    const row = Array.from({ length: WIDTH }, (_, i): [number, number] => [(i + 0.5) / WIDTH, 0.5]);
    for (const step of [2, 4, 6, 9]) {
      const edge = (await pixels(file, 15 + step, ...row)).findIndex(([r, , b]) => b! > r!);
      expect(Math.abs(edge - WIDTH * placeAt({ x: [1, 0] }, step / 12).x), `frame ${step}`).toBeLessThan(2);
    }
  });

  it('flashes and punches in at the same moments as the preview', async () => {
    const flashes = [{ id: 'flash_beat', amount: 0.8 }, { id: 'flash_black', amount: 0.5 }];
    const file = await render('flash', [
      { kind: 'VIDEO', clips: [clip('red', 0, 1.6, { videoEffects: flashes }), clip('narrow', 1.6, 1.4, { motion: 'zoom_beat' })] },
    ], [], 1);
    for (const frame of [0, 1, 3, 8, 20, 30, 31, 35, 44]) {
      const wanted = flashesAt(flashes, frame / 30).reduce((under, { color, opacity }) => under.map((v) => v + ((color === '#ffffff' ? 255 : 0) - v) * opacity), RED);
      near((await pixels(file, frame, [0.5, 0.5]))[0]!, wanted, 12);
    }
    const row = Array.from({ length: WIDTH }, (_, i): [number, number] => [(i + 0.5) / WIDTH, 0.5]);
    for (const step of [0, 1, 2, 5, 20, 31, 33]) {
      const wide = (await pixels(file, 48 + step, ...row)).filter(([, , b]) => b! > 100).length;
      expect(Math.abs(wide - 40 * motionAt(MOTIONS.find(({ id }) => id === 'zoom_beat')!, step / 30, 1.4).scale), `frame ${step}`).toBeLessThan(2.1);
    }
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

  it('mixes a picture with what is below as a browser does', async () => {
    const formula: Record<string, (under: number, over: number) => number> = {
      multiply: (b, s) => b * s,
      screen: (b, s) => b + s - b * s,
      add: (b, s) => Math.min(1, b + s),
      overlay: (b, s) => (b <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
      hard_light: (b, s) => (s <= 0.5 ? 2 * b * s : 1 - 2 * (1 - b) * (1 - s)),
    };
    const opacity = 0.6;
    const layout = { x: 0.5, y: 0.5, scale: 0.5, opacity };
    const file = await render('blend', [
      { kind: 'VIDEO', sortIndex: 0, clips: [clip('red', 0, 1.2)] },
      { kind: 'VIDEO', sortIndex: 1, clips: BLENDS.map(({ id }, i) => clip('blue', i * 0.2, 0.2, { layout, blend: id })) },
    ]);
    for (const [i, { id }] of BLENDS.entries()) {
      const [mixed, outside] = await pixels(file, i * 6 + 3, [0.5, 0.5], [0.1, 0.5]);
      near(outside!, RED);
      // Adding lays the see-through picture on black first, as canvas and CSS do.
      const wanted = RED.map((b, c) => (id === 'add' ? Math.min(255, b + BLUE[c]! * opacity) : b + (255 * formula[id]!(b / 255, BLUE[c]! / 255) - b) * opacity));
      // So small a video loses up to 10 levels to compression, also without mixing.
      near(mixed!, wanted, 20);
    }
    near((await pixels(file, 33, [0.5, 0.5]))[0]!, RED);
  });

  it('shows only what is inside the shape of a mask', async () => {
    const layout = { x: 0.5, y: 0.5, scale: 1, flipX: true };
    const masks = [...MASKS.map(({ id }) => ({ id, x: 0.4, y: 0.5, size: 0.8 })), { id: 'circle', x: 0.4, y: 0.5, size: 0.8, invert: true, feather: 0.6 }];
    const file = await render('masks', [
      { kind: 'VIDEO', sortIndex: 0, clips: [clip('red', 0, 1.6)] },
      { kind: 'VIDEO', sortIndex: 1, clips: masks.map((mask, i) => clip('blue', i * 0.2, 0.2, { layout, mask })) },
    ]);
    const places = Array.from({ length: 160 }, (_, i): [number, number] => [((i % 16) + 0.5) / 16, (Math.floor(i / 16) + 0.5) / 10]);
    for (const [i, mask] of masks.entries()) {
      const shape = maskPicture(mask, { width: 160, height: 90 }, layout)!;
      const shown = await pixels(file, i * 6 + 3, ...places);
      let [inside, outside, off] = [0, 0, 0];
      places.forEach(([x, y], n) => {
        const around = [-0.028, 0, 0.028].flatMap((dx) => [-0.045, 0, 0.045].map((dy) => shape.alpha[Math.floor((y + dy) * shape.height) * shape.width + Math.floor((x + dx) * shape.width)]! / 255));
        // Colours of a video are stored for two by two pixels, so the edge itself is not exact.
        if (Math.max(...around) - Math.min(...around) > 0.15) return;
        if (around[4]! > 0.5) inside += 1;
        else outside += 1;
        if (RED.some((v, c) => Math.abs(shown[n]![c]! - (v + (BLUE[c]! - v) * around[4]!)) > 24)) off += 1;
      });
      // The encoder of the app blurs a block here and there in so small a video.
      expect(off, mask.id).toBeLessThanOrEqual(2);
      expect(Math.min(inside, outside), mask.id).toBeGreaterThan(5);
    }
  });

  it('puts a border and shadow around a picture on top, and rounds its corners', async () => {
    const layout = { x: 0.5, y: 0.5, scale: 0.5 };
    const file = await render('frames', [
      { kind: 'VIDEO', sortIndex: 0, clips: [clip('red', 0, 0.6)] },
      {
        kind: 'VIDEO',
        sortIndex: 1,
        clips: [
          clip('blue', 0, 0.2, { layout, frame: { border: { color: '#ffffff', width: 0.2 } } }),
          clip('blue', 0.2, 0.2, { layout, frame: { corners: 1 } }),
          clip('blue', 0.4, 0.2, { layout, frame: { shadow: 1 } }),
        ],
      },
    ]);
    // Middle, just inside the left edge, just outside it, in the corner of the picture, far away.
    const places: [number, number][] = [[0.5, 0.5], [0.268, 0.5], [0.236, 0.5], [0.262, 0.28], [0.05, 0.1]];
    const [bordered, rounded, shaded] = await Promise.all([3, 9, 15].map((frame) => pixels(file, frame, ...places)));
    for (const shown of [bordered!, rounded!, shaded!]) {
      near(shown[0]!, BLUE, 12);
      near(shown[4]!, RED, 12);
    }
    near(bordered![1]!, [255, 255, 255], 24);
    near(rounded![3]!, RED, 24);
    expect(shaded![2]![0]!).toBeLessThan(RED[0]! * 0.75);
    near(rounded![2]!, RED, 24);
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

  it('keeps a picture moving through a long clip, and brings it in and out', async () => {
    const layout = { x: 0.5, y: 0.5, scale: 0.6 };
    const file = await render('long-loop', [
      { kind: 'VIDEO', clips: [clip('half', 0, 18, { layout, moves: { in: { id: 'left', seconds: 1 }, out: { id: 'fade', seconds: 1 }, loop: 'heartbeat' } })] },
    ]);
    const all = await framesOf(file);
    const size = WIDTH * HEIGHT * 3;
    const white = (frame: number) => all.subarray(frame * size, (frame + 1) * size).filter((value) => value > 128).length;
    expect(all.length).toBe(540 * size);
    // A beat is at 0.15 s of every round of 1.2 s.
    const rest = white(36 * 5 + 30);
    for (const round of [5, 13]) expect(white(36 * round + 4) / rest).toBeGreaterThan(1.12);
    expect(white(36 * 13 + 30)).toBe(rest);
    expect([white(0), white(539)]).toEqual([0, 0]);
  });

  it('moves, resizes and fades a picture between its keyframes', async () => {
    const keys = [
      { at: 0.1, x: 0.2, y: 0.3, scale: 0.2, opacity: 0.2 },
      { at: 0.6, x: 0.7, y: 0.5, scale: 0.6, opacity: 1 },
      { at: 0.9, x: 0.4, y: 0.6, scale: 0.6, opacity: 0.5 },
    ];
    const layout = { x: 0.5, y: 0.5, scale: 1, opacity: 1, flipX: true };
    for (const limit of [undefined, 1]) {
      const file = await render(`keys-${limit ?? 'whole'}`, [
        { kind: 'VIDEO', clips: [clip('red', 0.2, 1, { layout, keyframes: keys })] },
        { kind: 'VIDEO', role: 'BROLL', sortIndex: 1, clips: [clip('narrow', 0, 0.1), clip('narrow', 0.8, 0.1, { layout: { x: 0, y: 0, scale: 0.02 } })] },
      ], [], limit);
      for (const frame of [6, 9, 12, 16, 24, 29, 35]) {
        const at = layoutAt(layout, keys, (frame - 6) / 30);
        const wanted = [at.x, at.y, at.scale, at.scale];
        const row = await pixels(file, frame, ...Array.from({ length: WIDTH }, (_, i): [number, number] => [(i + 0.5) / WIDTH, at.y]));
        const column = await pixels(file, frame, ...Array.from({ length: HEIGHT }, (_, i): [number, number] => [at.x, (i + 0.5) / HEIGHT]));
        const level = RED[0]! * at.opacity;
        const box = [row, column].map((line) => {
          const inside = line.flatMap(([r], i) => (r! > level / 2 ? [i] : []));
          return { middle: (inside[0]! + inside.at(-1)! + 1) / 2 / line.length, size: inside.length / line.length };
        });
        [box[0]!.middle, box[1]!.middle, box[0]!.size, box[1]!.size].forEach((value, i) => expect(Math.abs(value - wanted[i]!), `frame ${frame}, value ${i}`).toBeLessThan(0.025));
        near((await pixels(file, frame, [at.x, at.y]))[0]!, RED.map((value) => value * at.opacity), 10);
      }
    }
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

  it('plays a clip faster and slower, holds a frame, and keeps the pitch and length of its sound', async () => {
    // A bar moves one tenth of the width every 6 frames, so its place tells which source frame is shown.
    paths.ramp = join(root, 'ramp.mp4');
    const bar = "color=c=black:s=160x90:r=30:d=4,format=gbrp,geq=r='if(lt(abs(X-floor(N/6)*8-4),4),255,0)':g=0:b=0";
    await runFfmpeg(['-y', '-f', 'lavfi', '-i', bar, '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4:sample_rate=44100,volume=4', ...(await softwareH264Args()), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', paths.ramp]);
    const step = async (file: string, frame: number) => {
      const row = await pixels(file, frame, ...Array.from({ length: 20 }, (_, i): [number, number] => [(i * 8 + 4) / 160, 0.5]));
      return row.findIndex(([r]) => r! > 120);
    };
    const pitch = async (file: string, from: number, seconds: number) => {
      const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-ss', String(from), '-t', String(seconds), '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 's16le', '-']);
      const samples = new Int16Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.byteLength - (stdout.byteLength % 2)));
      let turns = 0;
      for (let i = 1; i < samples.length; i++) if (samples[i - 1]! < 0 && samples[i]! >= 0) turns += 1;
      return { hertz: turns / (samples.length / 48_000), peak: samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0) };
    };
    const shown = (inPoint: number, speed: number, frame: number) => Math.floor(Math.floor(inPoint * 30 + frame * speed + 1e-6) / 6);
    const parts = [
      { start: 0, length: 1, inPoint: 0, speed: 2 },
      { start: 1, length: 2, inPoint: 1, speed: 0.5 },
      { start: 3, length: 0.5, inPoint: 1.5, speed: 0 },
      { start: 3.5, length: 0.9, inPoint: 0.2, speed: 4 },
      { start: 4.4, length: 1, inPoint: 0.4, speed: 0.25 },
    ];
    for (const limit of [undefined, 2]) {
      const file = await render(`speed-${limit ?? 'whole'}`, [{ kind: 'VIDEO', clips: parts.map((part) => clip('ramp', part.start, part.length, { inPointSeconds: part.inPoint, speed: part.speed })) }], [], limit);
      for (const { start, length, inPoint, speed } of parts) {
        const count = Math.round(length * 30);
        for (const frame of [0, Math.floor(count / 3), count - 1]) expect(await step(file, Math.round(start * 30) + frame), `${speed}x, frame ${frame}`).toBe(shown(inPoint, speed, frame));
        const { hertz, peak } = await pitch(file, start + 0.1, length - 0.2);
        if (speed === 0) expect(peak).toBeLessThan(400);
        else {
          expect(Math.abs(hertz - 440), `pitch at ${speed}x`).toBeLessThan(6);
          expect(peak).toBeGreaterThan(8000);
        }
      }
    }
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
