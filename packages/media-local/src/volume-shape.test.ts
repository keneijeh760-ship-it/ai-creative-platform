import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileComposition, type CompositionClipSnapshot } from './compile-composition';
import { runBinary, runFfmpeg } from './ffmpeg';
import { duckShare, filesToListenTo, pointsDb, quietLevel, shapeGain, shapeSamples, speechWindows, splitPoints } from './volume-shape';

describe('volume over time', () => {
  it('goes in straight lines between points, and a cut does not change it', () => {
    const points = [{ at: 1, db: 0 }, { at: 3, db: -20 }];
    expect([0, 1, 2, 3, 9].map((at) => pointsDb(points, at))).toEqual([0, 0, -10, -20, -20]);
    const { left, right } = splitPoints(points, 2);
    expect(left).toEqual([{ at: 1, db: 0 }, { at: 2, db: -10 }]);
    expect(right).toEqual([{ at: 0, db: -10 }, { at: 1, db: -20 }]);
    // A clip that is made longer at its start.
    expect(splitPoints(points, -1).right).toEqual([{ at: 0, db: 0 }, { at: 2, db: 0 }, { at: 4, db: -20 }]);
  });

  it('finds speech between the pauses, at any speed, and bridges short gaps', () => {
    const pauses = [{ startSeconds: 0, endSeconds: 1 }, { startSeconds: 3, endSeconds: 3.5 }, { startSeconds: 5, endSeconds: 8 }, { startSeconds: 8.1, endSeconds: 10 }];
    expect(speechWindows([{ start: 10, end: 20, inPoint: 0, speed: 1, pauses }])).toEqual([{ start: 11, end: 15 }]);
    expect(speechWindows([{ start: 10, end: 12, inPoint: 2, speed: 2, pauses }])).toEqual([{ start: 10, end: 11.5 }]);
    expect(speechWindows([{ start: 0, end: 2, inPoint: 0, speed: 1, pauses: [] }])).toEqual([{ start: 0, end: 2 }]);
  });

  it('is down before the first word, moves softly and comes back', () => {
    const windows = [{ start: 5, end: 8 }];
    expect([4, 5, 6.5, 8, 9].map((at) => duckShare(windows, at))).toEqual([0, 1, 1, 1, 0]);
    let before = 0;
    for (let at = 4.6; at < 9; at += 0.01) {
      const now = duckShare(windows, at);
      expect(Math.abs(now - before)).toBeLessThan(0.06);
      before = now;
    }
  });

  it('gives the same samples in one go and in blocks', () => {
    const shape = { points: [{ at: 0, db: 0 }, { at: 0.1, db: -12 }], duckDb: -10, windows: [{ start: 2.05, end: 3 }], start: 2 };
    const whole = shapeSamples(shape, 0, 9600, 48_000);
    const parts = [...shapeSamples(shape, 0, 1234, 48_000), ...shapeSamples(shape, 1234, 9600 - 1234, 48_000)];
    whole.forEach((value, i) => {
      if (Math.abs(value - parts[i]!) > 1e-6) throw new Error(`sample ${i}`);
    });
    expect(whole[4800]).toBeCloseTo(shapeGain(shape, 2.1), 4);
  });

  it('only listens to files when something gets quieter', () => {
    const music = { assetId: 'music', effects: { audio: { duckUnderVoiceDb: -12 } } };
    const talk = { assetId: 'talk', effects: { audio: { cleanAssetId: 'clean' } } };
    expect(filesToListenTo([{ clips: [talk] }])).toEqual([]);
    expect(filesToListenTo([{ clips: [talk, music] }, { role: 'SFX', clips: [{ assetId: 'pop', effects: null }] }, { muted: true, clips: [{ assetId: 'off', effects: null }] }])).toEqual(['clean']);
    expect([1, 0.1, 0.02].map(quietLevel)).toEqual([-30, -42, -56]);
  });
});

describe('volume over time in the desktop export', { timeout: 120_000 }, () => {
  it('is what the preview calculates, in one part and in sections, and for sound alone', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'acp-shape-'));
    const music = join(dir, 'music.wav');
    const talk = join(dir, 'talk.wav');
    await runFfmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=1000:r=48000:d=9,volume=4', music]);
    await runFfmpeg(['-v', 'error', '-f', 'lavfi', '-i', 'aevalsrc=0:s=48000:d=9', talk]);
    const pauses = [{ startSeconds: 0, endSeconds: 4 }, { startSeconds: 6, endSeconds: 9 }];
    const clip = (id: string, extra: Partial<CompositionClipSnapshot>): CompositionClipSnapshot => ({ id, assetId: id, sourceKind: 'AUDIO', startSeconds: 0, durationSeconds: 8, inPointSeconds: 0, ...extra });
    const audio = { duckUnderVoiceDb: -15, points: [{ at: 0.5, db: 0 }, { at: 2, db: -9 }, { at: 3, db: 3 }] };
    // The music starts a second in, and the speech of its file from second 4 on is heard at 3.
    const clips = [clip('music', { startSeconds: 1, durationSeconds: 7, audio })];
    const shape = { points: audio.points, duckDb: -15, windows: speechWindows([{ start: 0, end: 8, inPoint: 1, speed: 1, pauses }]), start: 1 };
    for (const [maxSourcesPerPass, soundOnly] of [[24, false], [1, false], [24, true]] as const) {
      const outFile = join(dir, 'out', soundOnly ? 'a.m4a' : 'a.mp4');
      await compileComposition({
        snapshot: { revision: 1, width: 64, height: 64, frameRate: 30, pauses: { talk: pauses }, tracks: [{ kind: 'AUDIO', role: 'PRIMARY_AUDIO', clips: [clip('talk', { inPointSeconds: 1 })] }, { kind: 'AUDIO', role: 'MUSIC', clips }] },
        paths: { music, talk },
        outFile,
        maxSourcesPerPass,
        soundOnly,
      });
      const chunks: Buffer[] = [];
      await runBinary('ffmpeg', ['-v', 'error', '-i', outFile, '-vn', '-af', 'pan=mono|c0=c0', '-ar', '48000', '-f', 'f32le', '-'], { onStdout: (chunk) => void chunks.push(chunk) });
      const data = Buffer.concat(chunks);
      const level = (at: number) => {
        let sum = 0;
        const first = Math.round((at - 0.01) * 48_000);
        for (let i = first; i < first + 960; i++) sum += data.readFloatLE(i * 4) ** 2;
        return Math.sqrt((2 * sum) / 960);
      };
      for (let at = 1.1; at < 7.9; at += 0.1) expect(Math.abs(20 * Math.log10(level(at) / 0.5 / shapeGain(shape, at))), `${maxSourcesPerPass} ${at}`).toBeLessThan(0.35);
    }
  });
});
