import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readSound } from './clean-sound';
import { runBinary, runFfmpeg } from './ffmpeg';
import { probeMedia } from './probe';
import { writeRetimedCopy } from './retime-copy';
import { curveSpeed, parseRetiming, type Retiming, SPEED_CURVES, timeMap } from './speed-curve';

describe('speed curves', () => {
  it('goes through its points and back again in time', () => {
    for (const { points } of SPEED_CURVES)
      for (const backwards of [false, true]) {
        const map = timeMap(parseRetiming({ fromSeconds: 2, seconds: 6, points, backwards }));
        for (const { at, speed } of points) expect(curveSpeed(points, at)).toBeCloseTo(speed, 6);
        expect(map.sourceAt(0)).toBeCloseTo(backwards ? 8 : 2, 6);
        expect(map.sourceAt(map.seconds)).toBeCloseTo(backwards ? 2 : 8, 6);
        for (const part of [0.1, 0.37, 0.5, 0.81]) expect(map.copyAt(map.sourceAt(map.seconds * part))).toBeCloseTo(map.seconds * part, 6);
      }
  });

  it('is exactly the steady speed when the points are all the same', () => {
    const map = timeMap({ fromSeconds: 0, seconds: 4, points: [{ at: 0, speed: 2 }, { at: 1, speed: 2 }] });
    expect(map.seconds).toBeCloseTo(2, 9);
    expect(map.sourceAt(0.7)).toBeCloseTo(1.4, 9);
  });

  it('refuses what is out of range or does nothing', () => {
    const points = [{ at: 0, speed: 2 }, { at: 1, speed: 1 }];
    for (const bad of [
      { fromSeconds: 0, seconds: 3 },
      { fromSeconds: 0, seconds: 3, points: [{ at: 0, speed: 20 }, { at: 1, speed: 1 }] },
      { fromSeconds: 0, seconds: 3, points: [{ at: 0, speed: 2 }, { at: 0.5, speed: 1 }] },
      { fromSeconds: 0, seconds: 3, points: [points[0], { at: 0.5, speed: 1 }, { at: 0.5, speed: 2 }, points[1]] },
      { fromSeconds: -1, seconds: 3, points },
      { fromSeconds: 0, seconds: 1000, points },
    ])
      expect(() => parseRetiming(bad)).toThrow();
  });
});

describe('copies with their own speed', () => {
  let folder = '';
  let source = '';
  const rate = { numerator: 30, denominator: 1 };
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'retime-'));
    source = join(folder, 'source.mp4');
    // Each frame is a little brighter than the one before, and a short tone comes at 1.5 seconds.
    await runFfmpeg([
      ...['-y', '-f', 'lavfi', '-i', 'color=c=white:s=160x90:r=30:d=5,fade=in:0:150', '-f', 'lavfi', '-i', 'aevalsrc=0.5*sin(2*PI*600*t)*between(t\\,1.5\\,1.7):s=48000:d=5'],
      ...['-c:v', 'mpeg4', '-q:v', '2', '-g', '60', '-c:a', 'aac', '-b:a', '160k', source],
    ]);
  }, 60_000);
  afterAll(() => rm(folder, { recursive: true, force: true }));

  /** Brightness of every frame, from 0 to 1. */
  const levels = async (path: string) => {
    const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-i', path, '-vf', 'scale=1:1:flags=area,format=gray', '-f', 'rawvideo', 'pipe:1'], {});
    return [...stdout].map((value) => value / 255);
  };
  const toneAt = async (path: string) => {
    const loud: number[] = [];
    let at = 0;
    await readSound(path, { channels: 1, rate: 48_000 }, ([sound]) => {
      sound!.forEach((value, i) => Math.abs(value) > 0.2 && loud.push((at + i) / 48_000));
      at += sound!.length;
    });
    return { from: loud[0]!, to: loud[loud.length - 1]! };
  };

  const cases: [string, Retiming][] = [
    ['a curve', { fromSeconds: 0.5, seconds: 4, points: SPEED_CURVES[0]!.points }],
    ['a very uneven curve', { fromSeconds: 0.5, seconds: 4, points: SPEED_CURVES[2]!.points }],
    ['backwards', { fromSeconds: 0.5, seconds: 4, backwards: true }],
    ['backwards along a curve', { fromSeconds: 0.5, seconds: 4, points: SPEED_CURVES[4]!.points, backwards: true }],
  ];
  it.each(cases)('shows and plays the right moments: %s', async (_name, retiming) => {
    const target = join(folder, 'copy.mp4');
    await writeRetimedCopy(source, target, retiming, { rate });
    const map = timeMap(retiming);
    const [before, after] = [await levels(source), await levels(target)];
    expect(after.length).toBe(Math.round(map.seconds * 30));
    after.forEach((level, frame) => {
      const time = map.sourceAt(frame / 30) - (retiming.backwards ? 1 / 30 : 0);
      const near = [-1, 0, 1].map((by) => Math.abs(level - before[Math.max(0, Math.floor(time * 30 + 0.02) + by)]!));
      expect(Math.min(...near), `frame ${frame}`).toBeLessThan(0.012);
    });
    const tone = await toneAt(target);
    const [first, last] = [map.copyAt(1.5), map.copyAt(1.7)].sort((a, b) => a - b) as [number, number];
    expect(Math.abs(tone.from - first)).toBeLessThan(0.05);
    expect(Math.abs(tone.to - last)).toBeLessThan(0.05);
    expect((await probeMedia(target)).durationSeconds).toBeCloseTo(after.length / 30, 1);
    expect((await readdir(folder)).sort()).toEqual(['copy.mp4', 'source.mp4']);
  }, 60_000);

  it('works for sound alone and leaves nothing behind when it is stopped', async () => {
    const wav = join(folder, 'tone.wav');
    await runFfmpeg(['-y', '-i', source, '-vn', wav]);
    const target = join(folder, 'back.wav');
    await writeRetimedCopy(wav, target, { fromSeconds: 0, seconds: 5, backwards: true }, { rate });
    expect((await toneAt(target)).from).toBeCloseTo(3.3, 1);
    const stop = new AbortController();
    const work = writeRetimedCopy(source, join(folder, 'stopped.mp4'), { fromSeconds: 0, seconds: 5, backwards: true }, { rate, signal: stop.signal, onProgress: () => stop.abort() });
    await expect(work).rejects.toThrow();
    expect((await readdir(folder)).filter((name) => name.startsWith('stopped'))).toEqual([]);
  }, 60_000);
});
