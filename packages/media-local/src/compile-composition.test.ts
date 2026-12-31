import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  colorFilter,
  compileComposition,
  planRenderSections,
  type CompileCompositionInput,
  type CompositionClipSnapshot,
  type CompositionTrackSnapshot,
} from './compile-composition';
import { FRAME_SHAPES, fillScale } from './frame-layout';
import { runBinary, runFfmpeg, runFfprobeJson } from './ffmpeg';
import { softwareH264Args } from './native-engine';

let root = '';
const paths: Record<string, string> = {};

async function lavfi(name: string, args: string[]): Promise<void> {
  paths[name.split('.')[0]!] = join(root, name);
  await runFfmpeg(['-y', ...args, join(root, name)]);
}

function clip(
  assetId: string,
  startSeconds: number,
  durationSeconds: number,
  extra: Partial<CompositionClipSnapshot> = {},
): CompositionClipSnapshot {
  return {
    id: `${assetId}-${startSeconds}`,
    assetId,
    sourceKind: 'VIDEO',
    startSeconds,
    durationSeconds,
    inPointSeconds: 0,
    ...extra,
  };
}

async function render(
  name: string,
  tracks: CompositionTrackSnapshot[],
  extra: Partial<CompileCompositionInput> = {},
) {
  const outFile = join(root, name, 'out.mp4');
  const result = await compileComposition({
    snapshot: { revision: 1, width: 160, height: 90, frameRate: 30, tracks },
    paths,
    outFile,
    ...extra,
  });
  return { outFile, result };
}

async function peakDb(file: string, start = 0, duration = 100): Promise<number> {
  const measure = ['-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'];
  const { stderr } = await runFfmpeg(['-ss', String(start), '-t', String(duration), '-i', file, ...measure]);
  return Number(/max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1] ?? '-1000');
}

async function centrePixel(file: string, at: number): Promise<number[]> {
  const args = [
    '-v',
    'error',
    '-ss',
    String(at),
    '-i',
    file,
    '-frames:v',
    '1',
    '-vf',
    'crop=2:2,scale=1:1',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgb24',
    '-',
  ];
  return [...(await runBinary('ffmpeg', args)).stdout];
}

async function frameCount(file: string): Promise<number> {
  const entries = ['-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0'];
  const { stdout } = await runBinary('ffprobe', [
    '-v',
    'error',
    '-count_frames',
    '-select_streams',
    'v',
    ...entries,
    file,
  ]);
  return Number(/\d+/.exec(stdout.toString())?.[0]);
}

describe('compileComposition with real FFmpeg', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    root = await fs.mkdtemp(join(tmpdir(), "acp compile's "));
    const tone = (frequency: number) => [
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=${frequency}:duration=2:sample_rate=48000,volume=4`,
    ];
    const colour = (name: string) => ['-f', 'lavfi', '-i', `color=c=${name}:s=160x90:r=30:d=2`];
    const encode = [...(await softwareH264Args()), '-pix_fmt', 'yuv420p'];
    await lavfi('red.mp4', [...colour('red'), ...tone(440), ...encode, '-c:a', 'aac', '-shortest']);
    await lavfi('blue.mp4', [...colour('blue'), ...tone(660), ...encode, '-c:a', 'aac', '-shortest']);
    await lavfi('mute.mp4', [...colour('green'), ...encode]);
    await lavfi('odd.png', ['-f', 'lavfi', '-i', 'color=c=white:s=101x77', '-frames:v', '1']);
    await lavfi('photo.jpg', ['-f', 'lavfi', '-i', 'color=c=white:s=77x101', '-frames:v', '1']);
    await lavfi('clear.png', [
      '-f',
      'lavfi',
      '-i',
      'color=c=white@0.0:s=64x64,format=rgba',
      '-frames:v',
      '1',
    ]);
  }, 60_000);
  afterAll(() => fs.rm(root, { recursive: true, force: true }));

  it("exports a video clip's own sound at its original level, whatever else is in the mix", async () => {
    const source = await peakDb(paths.red!);
    const single = await render('sound', [{ kind: 'VIDEO', clips: [clip('red', 0, 2)] }]);
    expect(Math.abs((await peakDb(single.outFile)) - source)).toBeLessThan(1);
    const several = await render('sound-many', [
      { kind: 'VIDEO', clips: [clip('red', 0, 1), clip('mute', 1, 1)] },
      { kind: 'VIDEO', clips: [clip('mute', 0, 1), clip('blue', 1, 1)] },
    ]);
    expect(Math.abs((await peakDb(several.outFile, 0.2, 0.6)) - source)).toBeLessThan(1);
  });

  it('honours gain and duck, and does not double a linked pair', async () => {
    const source = await peakDb(paths.red!);
    const gain = await render('gain', [
      { kind: 'VIDEO', clips: [clip('red', 0, 2, { audio: { gainDb: -12 } })] },
    ]);
    expect(Math.abs((await peakDb(gain.outFile)) - (source - 12))).toBeLessThan(1);
    const linked = await render('linked', [
      { kind: 'VIDEO', clips: [clip('red', 0, 2)] },
      { kind: 'AUDIO', clips: [clip('red', 0, 2, { audio: { duckUnderBrollDb: -20 } })] },
      { kind: 'VIDEO', role: 'BROLL', clips: [clip('mute', 1, 1)] },
    ]);
    expect(Math.abs((await peakDb(linked.outFile, 0.1, 0.7)) - source)).toBeLessThan(1);
    expect(Math.abs((await peakDb(linked.outFile, 1.2, 0.6)) - (source - 20))).toBeLessThan(1.5);
    const muted = await render('linked-muted', [
      { kind: 'VIDEO', clips: [clip('red', 0, 2)] },
      { kind: 'AUDIO', muted: true, clips: [clip('red', 0, 2)] },
    ]);
    expect(await peakDb(muted.outFile)).toBeLessThan(-80);
  });

  it('plays only the linked sound of a J-cut or L-cut, whatever its offset', async () => {
    const source = await peakDb(paths.red!);
    // Picture from 1 s to 2 s; its sound starts half a second earlier.
    const cut = await render('j-cut', [
      { kind: 'VIDEO', clips: [clip('red', 1, 1, { id: 'v', inPointSeconds: 0.5, linkedClipId: 'a' })] },
      { kind: 'AUDIO', clips: [clip('red', 0.5, 1.5, { id: 'a', linkedClipId: 'v' })] },
    ]);
    expect(Math.abs((await peakDb(cut.outFile, 0.6, 0.3)) - source)).toBeLessThan(1);
    expect(Math.abs((await peakDb(cut.outFile, 1.2, 0.6)) - source)).toBeLessThan(1);
    // Out of sync and not overlapping: only the link says whose sound this is.
    const slipped = await render('slipped', [
      { kind: 'VIDEO', clips: [clip('red', 0, 1, { id: 'v', linkedClipId: 'a' })] },
      { kind: 'AUDIO', clips: [clip('red', 1, 0.5, { id: 'a', linkedClipId: 'v' })] },
    ]);
    expect(await peakDb(slipped.outFile, 0.1, 0.7)).toBeLessThan(-60);
    expect(Math.abs((await peakDb(slipped.outFile, 1.1, 0.3)) - source)).toBeLessThan(1);
  });

  it('hides and silences muted tracks but keeps an audio stream', async () => {
    const { outFile } = await render('muted', [
      { kind: 'VIDEO', clips: [clip('mute', 0, 1)] },
      { kind: 'VIDEO', muted: true, clips: [clip('red', 0, 2)] },
    ]);
    const [red, green] = await centrePixel(outFile, 0.5);
    expect(green).toBeGreaterThan(80);
    expect(red).toBeLessThan(40);
    const probe = (await runFfprobeJson(outFile)) as { streams: { codec_type: string }[] };
    expect(probe.streams.map((stream) => stream.codec_type).sort()).toEqual(['audio', 'video']);
    expect(await peakDb(outFile)).toBeLessThan(-80);
    expect(await frameCount(outFile)).toBe(60);
  });

  it('stacks by sortIndex and is exact to the frame', async () => {
    const { outFile, result } = await render('stack', [
      { kind: 'VIDEO', sortIndex: 5, clips: [clip('blue', 0.5, 0.5)] },
      { kind: 'VIDEO', sortIndex: 1, clips: [clip('red', 0, 1.5)] },
    ]);
    expect(result.durationSeconds).toBe(1.5);
    expect(await frameCount(outFile)).toBe(45);
    const isBlue = async (frame: number) => (await centrePixel(outFile, (frame - 0.5) / 30))[2]! > 128;
    expect(await isBlue(14)).toBe(false);
    expect(await isBlue(15)).toBe(true);
    expect(await isBlue(29)).toBe(true);
    expect(await isBlue(30)).toBe(false);
  });

  it('renders stills, odd sizes, transparency, captions, colour and zoom', async () => {
    const odd = clip('odd', 0, 1, {
      sourceKind: 'IMAGE',
      transform: { scale: 1.33, x: 0.4, y: 0.6 },
      color: { brightness: 0, contrast: 1.1, saturation: 0 },
      captions: { preset: 'clean_lower', cues: [{ startSeconds: 0, endSeconds: 5, text: "It's: fine" }] },
    });
    const { outFile } = await render('stills', [
      {
        kind: 'VIDEO',
        clips: [
          odd,
          clip('photo', 1, 1, { sourceKind: 'IMAGE' }),
          clip('clear', 2, 1, { sourceKind: 'IMAGE' }),
        ],
      },
    ]);
    expect(await frameCount(outFile)).toBe(90);
    expect((await centrePixel(outFile, 0.9))[0]).toBeGreaterThan(200);
    expect((await centrePixel(outFile, 1.9))[0]).toBeGreaterThan(200);
    expect((await centrePixel(outFile, 2.5))[0]).toBeLessThan(20);
  });

  it('renders every frame shape, and fit, fill and position place the picture where the preview does', async () => {
    // A wide source: red on the left half, blue on the right half.
    await lavfi('halves.mp4', [
      ...['-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=30:d=1,drawbox=x=80:w=80:h=90:c=blue:t=fill'],
      ...(await softwareH264Args()),
      ...['-pix_fmt', 'yuv420p'],
    ]);
    for (const shape of FRAME_SHAPES) {
      const width = shape.width / 5;
      const height = shape.height / 5;
      const fill = fillScale({ width: 160, height: 90 }, shape);
      const at = async (name: string, transform: CompositionClipSnapshot['transform'], x: number, y: number) => {
        const outFile = join(root, `shape-${width}-${height}-${name}`, 'out.mp4');
        const tracks: CompositionTrackSnapshot[] = [{ kind: 'VIDEO', clips: [clip('halves', 0, 0.5, { transform })] }];
        await compileComposition({ snapshot: { revision: 1, width, height, frameRate: 30, tracks }, paths, outFile });
        const probe = (await runFfprobeJson(outFile)) as { streams: { width?: number; height?: number }[] };
        expect(probe.streams[0]).toMatchObject({ width, height });
        expect(await frameCount(outFile)).toBe(15);
        const crop = `crop=2:2:${Math.round(x * (width - 2))}:${Math.round(y * (height - 2))},scale=1:1`;
        const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-i', outFile, '-frames:v', '1', '-vf', crop, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
        const [r, , b] = [...stdout];
        return r! > 150 ? 'red' : b! > 150 ? 'blue' : 'black';
      };
      const wide = shape.id === '16:9';
      expect(await at('fit', null, 0.1, 0.02)).toBe(wide ? 'red' : 'black');
      expect(await at('fill', { scale: fill, x: 0.5, y: 0.5 }, 0.1, 0)).toBe('red');
      expect(await at('fill-low', { scale: fill, x: 0.5, y: 0.5 }, 0.9, 1)).toBe('blue');
      if (wide) continue;
      // Between the middle of the frame and the place where the colours meet once the picture is moved to one side.
      const inside = { '4:3': 0.6, '1:1': 0.8 }[shape.id as string] ?? 1;
      expect(await at('left', { scale: fill, x: 0, y: 0.5 }, inside, 0.5)).toBe('red');
      expect(await at('right', { scale: fill, x: 1, y: 0.5 }, 1 - inside, 0.5)).toBe('blue');
      if (shape.id === '9:16') expect(await at('gone', { scale: 4, x: 0.5, y: 0 }, 0.5, 0.5)).toBe('black');
    }
  });

  it('plays the copy without noise instead of the sound of a clip, at any speed and only once', async () => {
    await lavfi('hiss.mp4', [
      ...['-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=30:d=4', '-f', 'lavfi', '-i', 'sine=f=300:d=4:r=48000'],
      ...(await softwareH264Args()),
      ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest'],
    ]);
    await lavfi('cleaned.wav', ['-f', 'lavfi', '-i', 'sine=f=2000:d=4:r=48000']);
    const audio = { cleanAssetId: 'cleaned' };
    const { outFile } = await render('clean-sound', [
      { kind: 'VIDEO', clips: [clip('hiss', 0, 2, { audio }), clip('hiss', 2, 1, { audio, speed: 2 }), clip('hiss', 3, 1)] },
    ]);
    const level = async (from: number, band: string) => {
      const { stderr } = await runBinary('ffmpeg', ['-ss', String(from), '-t', '0.6', '-i', outFile, '-af', `${band},volumedetect`, '-f', 'null', '-']);
      return Number(/mean_volume: (-?[\d.]+)/.exec(stderr)![1]);
    };
    const own = 'lowpass=f=600,lowpass=f=600';
    const copy = 'highpass=f=1500,highpass=f=1500';
    for (const at of [0.5, 2.2]) expect((await level(at, copy)) - (await level(at, own))).toBeGreaterThan(20);
    expect((await level(3.2, own)) - (await level(3.2, copy))).toBeGreaterThan(20);
    expect(await frameCount(outFile)).toBe(120);
  });

  it('renders long timelines in sections with the same length, picture and sound', async () => {
    const clips = Array.from({ length: 40 }, (_, i) =>
      clip(i % 2 ? 'blue' : 'red', i * 0.2, 0.2, { inPointSeconds: (i % 5) * 0.2 }),
    );
    const progress: number[] = [];
    const { outFile, result } = await render('long', [{ kind: 'VIDEO', clips }], {
      maxSourcesPerPass: 8,
      onProgress: (value) => progress.push(value),
    });
    expect(result.durationSeconds).toBe(8);
    expect(await frameCount(outFile)).toBe(240);
    for (const i of [7, 8, 9, 39])
      expect((await centrePixel(outFile, i * 0.2 + 0.08))[i % 2 ? 2 : 0]).toBeGreaterThan(128);
    expect(Math.abs((await peakDb(outFile, 6, 2)) - (await peakDb(paths.red!)))).toBeLessThan(1.5);
    expect(progress.at(-1)).toBe(100);
    expect(progress.filter((value) => value > 0 && value < 100).length).toBeGreaterThan(2);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
    expect(await fs.readdir(join(root, 'long'))).toEqual(['out.mp4']);
  });

  it('keeps a moving GIF going where a new section of the video starts', async () => {
    await lavfi('moving.gif', ['-f', 'lavfi', '-i', 'color=red:s=160x90:r=10:d=0.7,drawbox=c=blue:t=fill:enable=gte(t\\,0.25)']);
    const below = Array.from({ length: 12 }, (_, i) => clip(i % 2 ? 'blue' : 'red', i * 0.2, 0.2));
    const { outFile } = await render('gif-sections', [
      { kind: 'VIDEO', role: 'PRIMARY_VIDEO', sortIndex: 0, clips: below },
      { kind: 'VIDEO', role: 'BROLL', sortIndex: 1, clips: [clip('moving', 0, 2.4, { sourceKind: 'IMAGE' })] },
    ], { maxSourcesPerPass: 4 });
    // Each round is 0.3 seconds of red and 0.4 of blue.
    for (const at of [0.1, 0.5, 0.8, 1.2, 1.5, 1.9, 2.2]) expect((await centrePixel(outFile, at))[at % 0.7 < 0.3 ? 0 : 2], `at ${at}`).toBeGreaterThan(128);
    expect(await frameCount(outFile)).toBe(72);
  });

  it('leaves nothing behind when cancelled or when a source is broken', async () => {
    const controller = new AbortController();
    const cancelled = render(
      'cancelled',
      [{ kind: 'VIDEO', clips: [clip('photo', 0, 3600, { sourceKind: 'IMAGE' })] }],
      {
        signal: controller.signal,
        onProgress: (value) => value >= 1 && controller.abort(),
      },
    );
    await expect(cancelled).rejects.toThrow(/cancelled/);
    expect(await fs.readdir(join(root, 'cancelled'))).toEqual([]);
    paths.broken = join(root, 'broken.mp4');
    await fs.writeFile(paths.broken, 'not a video');
    const broken = render('broken-out', [
      { kind: 'VIDEO', clips: [clip('broken', 0, 1, { hasAudio: false, audioChannels: null })] },
    ]);
    await expect(broken).rejects.toThrow(/^(?!.*(not available|acp compile)).+/);
    // It is refused before a folder is made for it.
    expect(await fs.readdir(join(root, 'broken-out')).catch(() => [])).toEqual([]);
  });

  it('corrects colour like the eq filter did', async () => {
    const pixel = async (filter: string) => {
      const source = 'color=c=0x8060a0:s=16x16,format=yuv420p';
      const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `${source},${filter}`, '-frames:v', '1', '-f', 'rawvideo', '-']);
      return [stdout[0]!, stdout[256]!, stdout[320]!];
    };
    const plain = await pixel('null');
    expect(await pixel(colorFilter({ brightness: 0, contrast: 1, saturation: 1 }))).toEqual(plain);
    expect((await pixel(colorFilter({ brightness: 0, contrast: 1, saturation: 0 }))).slice(1)).toEqual([128, 128]);
    const [y, u, v] = await pixel(colorFilter({ brightness: -0.1, contrast: 1.5, saturation: 2 }));
    expect(Math.abs(y! - ((plain[0]! - 128) * 1.5 + 128 - 25.5))).toBeLessThanOrEqual(1);
    expect([u, v]).toEqual([(plain[1]! - 128) * 2 + 128, (plain[2]! - 128) * 2 + 128]);
    expect(await pixel(colorFilter({ brightness: 1, contrast: 2, saturation: 3 }))).toEqual([255, 255, 255].map((max, i) => (i === 0 ? max : expect.any(Number))));
  });

  it('plans sections only at clip edges and never above the limit', () => {
    const sources = Array.from({ length: 10 }, (_, i) => ({ startFrame: i * 10, endFrame: i * 10 + 10 }));
    expect(planRenderSections(sources, 100, 4)).toEqual([
      { startFrame: 0, endFrame: 40 },
      { startFrame: 40, endFrame: 80 },
      { startFrame: 80, endFrame: 100 },
    ]);
  });
});
