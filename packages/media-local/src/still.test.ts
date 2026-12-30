import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileComposition, type CompositionClipSnapshot, type CompositionRenderSnapshot, stillSection } from './compile-composition';
import { runBinary, runFfmpeg, runFfprobeJson } from './ffmpeg';

let root = '';
const paths: Record<string, string> = {};
const [WIDTH, HEIGHT] = [640, 360];

const clip = (assetId: string, startSeconds: number, durationSeconds: number, extra: Partial<CompositionClipSnapshot> = {}): CompositionClipSnapshot => ({
  id: `${assetId}-${startSeconds}`,
  assetId,
  sourceKind: 'VIDEO',
  startSeconds,
  durationSeconds,
  inPointSeconds: 0,
  hasAudio: false,
  audioChannels: null,
  ...extra,
});

/** Most of what can change over time: another frame rate and speed, cuts, movement, effects, a moving picture on top and text. */
const snapshot = (): CompositionRenderSnapshot => ({
  revision: 1,
  width: WIDTH,
  height: HEIGHT,
  frameRate: 30,
  tracks: [
    {
      kind: 'VIDEO',
      role: 'PRIMARY_VIDEO',
      sortIndex: 0,
      clips: [
        clip('film', 0, 3, { motion: 'zoom_in', videoEffects: [{ id: 'grain', amount: 0.4 }, { id: 'vignette', amount: 0.6 }], fadeInSeconds: 0.5 }),
        clip('slow', 3, 3, { inPointSeconds: 0.5, speed: 1.5, look: { id: 'noir', strength: 0.6 }, transitionIn: { id: 'dissolve', seconds: 0.8 }, fadeOutSeconds: 0.7 }),
      ],
    },
    {
      kind: 'VIDEO',
      role: 'BROLL',
      sortIndex: 1,
      clips: [clip('film', 1, 4, { layout: { x: 0.3, y: 0.3, scale: 0.3 }, keyframes: [{ at: 0, x: 0.2, y: 0.3, scale: 0.2, opacity: 0.3 }, { at: 4, x: 0.8, y: 0.7, scale: 0.4, opacity: 1 }] })],
    },
  ],
  titles: [{ startSeconds: 0.5, durationSeconds: 4, text: 'One two three four', style: { size: 1.4, animation: 'rise', highlight: '#ffe14d' } }],
});

async function pixels(file: string, filter: string): Promise<Buffer> {
  return (await runBinary('ffmpeg', ['-v', 'error', '-i', file, '-vf', `${filter}format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', '-'])).stdout;
}
const off = (a: Buffer, b: Buffer) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]!), 0) / a.length;

describe('a picture of one moment', { timeout: 300_000 }, () => {
  beforeAll(async () => {
    root = await fs.mkdtemp(join(tmpdir(), 'acp-still-'));
    for (const [name, rate] of [['film', 24], ['slow', 30]] as const) {
      paths[name] = join(root, `${name}.mp4`);
      await runFfmpeg(['-y', '-f', 'lavfi', '-i', `testsrc2=s=640x360:r=${rate}:d=6`, '-pix_fmt', 'yuv420p', '-g', '48', paths[name]!]);
    }
  });
  afterAll(() => fs.rm(root, { recursive: true, force: true }));

  it('is the frame that the export has there', async () => {
    const video = join(root, 'video', 'out.mp4');
    await compileComposition({ snapshot: snapshot(), paths, outFile: video, quality: 'high' });
    // In a fade, text coming in, plain, in a transition, a changed speed, fading out, the last frame.
    // Small, because the video loses fine grain and keeps color in blocks. What is left is the picture itself.
    const small = 'scale=160:90:flags=area,';
    for (const frame of [4, 17, 60, 95, 130, 170, 179]) {
      const still = join(root, `still-${frame}`, 'out.png');
      await compileComposition({ snapshot: snapshot(), paths, outFile: still, still: { seconds: frame / 30, format: 'png' } });
      const exported = (n: number) => pixels(video, `select=eq(n\\,${n}),scale=in_color_matrix=bt601,format=rgb24,${small}`);
      const picture = await pixels(still, small);
      const same = off(picture, await exported(frame));
      expect(same, `frame ${frame}`).toBeLessThan(3);
      if (frame < 179) expect(same, `frame ${frame} and not the next one`).toBeLessThan(off(picture, await exported(frame + 1)));
    }
  });

  it('writes JPG at full size with the same colours, and stops at the last frame', async () => {
    const make = async (format: 'png' | 'jpg') => {
      const outFile = join(root, 'kinds', `out.${format}`);
      await compileComposition({ snapshot: snapshot(), paths, outFile, still: { seconds: 500, format } });
      return outFile;
    };
    const [png, jpg] = [await make('png'), await make('jpg')];
    const probe = (await runFfprobeJson(jpg)) as { streams: { codec_name: string; width: number }[] };
    expect(probe.streams[0]).toMatchObject({ codec_name: 'mjpeg', width: WIDTH });
    expect((await pixels(png, '')).length).toBe(WIDTH * HEIGHT * 3);
    expect(off(await pixels(png, ''), await pixels(jpg, ''))).toBeLessThan(3);
    expect((await fs.readdir(join(root, 'kinds'))).filter((name) => name.startsWith('.render'))).toEqual([]);
  });

  it('starts close to the moment, but never inside something that must be whole', () => {
    expect(stillSection(100, 6000, 30, [])).toEqual({ startFrame: 2970, endFrame: 3001 });
    expect(stillSection(100, 6000, 30, [{ startFrame: 2960, endFrame: 2975 }, { startFrame: 2950, endFrame: 2961 }])).toEqual({ startFrame: 2949, endFrame: 3001 });
    expect(stillSection(0.2, 6000, 30, [{ startFrame: 1, endFrame: 20 }])).toEqual({ startFrame: 0, endFrame: 7 });
  });
});
