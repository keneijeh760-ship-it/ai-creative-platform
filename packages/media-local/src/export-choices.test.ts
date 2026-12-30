import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileComposition, type CompileCompositionInput, type CompositionClipSnapshot, type CompositionTrackSnapshot } from './compile-composition';
import { DEFAULT_EXPORT, exportSize } from './export-options';
import { runBinary, runFfmpeg, runFfprobeJson } from './ffmpeg';

let root = '';
const paths: Record<string, string> = {};
const LOOKS: Partial<CompositionClipSnapshot> = { videoEffects: [{ id: 'vignette', amount: 0.6 }], fadeInSeconds: 0.2 };

const clip = (startSeconds: number, extra: Partial<CompositionClipSnapshot> = {}): CompositionClipSnapshot => ({
  id: `clip-${startSeconds}`, assetId: 'film', sourceKind: 'VIDEO', startSeconds, durationSeconds: 1, inPointSeconds: 0, ...extra,
});
const track = (clips: CompositionClipSnapshot[]): CompositionTrackSnapshot => ({ kind: 'VIDEO', role: 'PRIMARY_VIDEO', sortIndex: 0, clips });

async function render(name: string, clips: CompositionClipSnapshot[], size: { width: number; height: number }, extra: Partial<CompileCompositionInput> = {}, frameRate = 30) {
  const outFile = join(root, name, extra.soundOnly ? 'out.m4a' : 'out.mp4');
  const titles = [{ id: '00000000-0000-4000-8000-000000000001', text: 'Same at every size', startSeconds: 0, durationSeconds: 3 }] as never;
  await compileComposition({ snapshot: { revision: 1, ...size, frameRate, tracks: [track(clips)], titles }, paths, outFile, ...extra });
  const info = (await runFfprobeJson(['-count_frames', '-show_streams', '-show_format', '-of', 'json', outFile])) as {
    streams: { codec_type: string; width?: number; height?: number; r_frame_rate: string; nb_read_frames: string }[];
    format: { duration: string };
  };
  return { outFile, video: info.streams.find((s) => s.codec_type === 'video'), audio: info.streams.find((s) => s.codec_type === 'audio'), seconds: Number(info.format.duration) };
}

async function pixels(file: string): Promise<Buffer> {
  const raw = `${file}.raw`;
  await runFfmpeg(['-y', '-ss', '0.7', '-i', file, '-frames:v', '1', '-vf', 'scale=320:180:flags=area,format=gray', '-f', 'rawvideo', raw]);
  return fs.readFile(raw);
}

beforeAll(async () => {
  root = await fs.mkdtemp(join(tmpdir(), 'acp-choices-'));
  paths.film = join(root, 'film.mp4');
  await runFfmpeg(['-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-pix_fmt', 'yuv420p', '-shortest', paths.film]);
}, 60_000);
afterAll(() => fs.rm(root, { recursive: true, force: true }));

describe('export choices', () => {
  it('draws the same picture, text and effects at every size', async () => {
    const project = { width: 1920, height: 1080 };
    const full = await pixels((await render('full', [clip(0, LOOKS)], project)).outFile);
    for (const size of [720, 2160] as const) {
      const made = await render(`p${size}`, [clip(0, LOOKS)], exportSize(project, size));
      expect([made.video!.width, made.video!.height]).toEqual([(size * 16) / 9, size]);
      const other = await pixels(made.outFile);
      expect(full.reduce((sum, value, i) => sum + Math.abs(value - other[i]!), 0) / full.length).toBeLessThan(2);
    }
  }, 180_000);

  it.each([24, 25, 50, 60])('keeps the length at %i frames a second', async (rate) => {
    const made = await render(`r${rate}`, [clip(0), clip(1), clip(2)], { width: 320, height: 180 }, {}, rate);
    expect(made.video!.r_frame_rate).toBe(`${rate}/1`);
    expect(Number(made.video!.nb_read_frames)).toBe(rate * 3);
    expect(made.seconds).toBeCloseTo(3, 1);
  }, 60_000);

  it('makes larger files for better quality, and leaves the default as it was', async () => {
    const bytes: number[] = [];
    for (const quality of ['small', DEFAULT_EXPORT.quality, 'high'] as const) bytes.push((await fs.stat((await render(quality, [clip(0)], { width: 1280, height: 720 }, { quality })).outFile)).size);
    expect(bytes[0]).toBeLessThan(bytes[1]!);
    expect(bytes[1]).toBeLessThan(bytes[2]!);
  }, 90_000);

  it.each([['in one pass', undefined], ['in several passes', 1]])('writes sound without a picture %s', async (name, maxSourcesPerPass) => {
    const made = await render(`sound-${String(name)}`, [clip(0), clip(1, { speed: 2 }), clip(2)], { width: 320, height: 180 }, { soundOnly: true, maxSourcesPerPass });
    expect(made.video).toBeUndefined();
    expect(made.audio).toBeDefined();
    expect(made.seconds).toBeCloseTo(3, 1);
    const { stderr } = await runFfmpeg(['-i', made.outFile, '-af', 'volumedetect', '-f', 'null', '-']);
    expect(Number(/mean_volume: (-?[\d.]+) dB/.exec(stderr)?.[1])).toBeGreaterThan(-40);
  }, 60_000);

  it('says so when there is no sound to export', async () => {
    const still = join(root, 'still.png');
    await runBinary(process.env.FFMPEG_PATH ?? 'ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=red:size=64x64', '-frames:v', '1', still]);
    paths.still = still;
    await expect(render('silent', [clip(0, { assetId: 'still', sourceKind: 'IMAGE' })], { width: 320, height: 180 }, { soundOnly: true })).rejects.toThrow('no sound');
  });
});
