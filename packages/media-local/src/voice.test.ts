import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { measureSound, writeCleanSound } from './clean-sound';
import { runBinary, runFfmpeg } from './ffmpeg';
import { probeMedia } from './probe';
import { copyName, parseSoundSettings, PEAK_DB, type SoundSettings, TARGET_LUFS } from './voice';

const folder = () => mkdtemp(join(tmpdir(), 'acp-voice-'));
const make = (path: string, wave: string, seconds: number, rate = 48_000) => runFfmpeg(['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc='${wave}':s=${rate}:d=${seconds}`, path]);
/** Syllables with pauses. The pitch moves, as it does in speech. */
const TALK = '0.05*lt(mod(t,2),1.5)*abs(sin(9*t))*(sin(2*PI*150*t+4*sin(6*t))+0.6*sin(2*PI*300*t+8*sin(6*t))+0.4*sin(2*PI*1200*t+32*sin(6*t))+0.2*sin(2*PI*3000*t))';
/** The mean level of a range of pitches. */
async function band(path: string, from: number, to: number): Promise<number> {
  const { stderr } = await runBinary('ffmpeg', ['-i', path, '-af', `highpass=f=${from}:p=2,highpass=f=${from}:p=2,lowpass=f=${to}:p=2,lowpass=f=${to}:p=2,volumedetect`, '-f', 'null', '-']);
  return Number(/mean_volume: (-?[\d.]+)/.exec(stderr)![1]);
}

describe('loudness', { timeout: 60_000 }, () => {
  it('is what the measuring filter of FFmpeg says, in stereo, in mono and at another sample rate', async () => {
    const dir = await folder();
    for (const [name, wave, rate] of [['a', `${TALK}|0.5*${TALK}`, 48_000], ['b', '0.6*sin(2*PI*997*t)*lt(t,5)', 44_100], ['c', `0.9*(random(0)-0.5)|0.1*(random(1)-0.5)`, 44_100]] as const) {
      const path = join(dir, `${name}.wav`);
      await make(path, wave, 9, rate);
      const { stderr } = await runBinary('ffmpeg', ['-i', path, '-af', 'pan=stereo|c0=c0|c1=' + (wave.includes('|') ? 'c1' : 'c0') + ',ebur128=peak=true', '-f', 'null', '-']);
      const end = stderr.slice(stderr.lastIndexOf('Summary'));
      const ours = (await measureSound(path, undefined))!;
      expect(Math.abs(ours.lufs! - Number(/I:\s+(-?[\d.]+)/.exec(end)![1]))).toBeLessThan(0.15);
      expect(Math.abs(ours.peakDb - Number(/Peak:\s+(-?[\d.]+)/.exec(end)![1]))).toBeLessThan(0.3);
    }
  });

  it('of silence is nothing', async () => {
    const path = join(await folder(), 'still.wav');
    await make(path, '0', 1);
    expect((await measureSound(path, undefined))!.lufs).toBeNull();
  });
});

describe('a better copy of a voice', { timeout: 120_000 }, () => {
  const copies: [string, SoundSettings][] = [
    ['clear', { clear: true }],
    ['noise and clear', { noise: true, clear: true }],
    ['even', { even: true }],
    ['deep', { voice: 'deep' }],
    ['high', { voice: 'high' }],
    ['robot', { voice: 'robot' }],
    ['echo', { voice: 'echo' }],
    ['phone', { voice: 'phone' }],
    ['all at once', { noise: true, clear: true, voice: 'robot' }],
  ];
  it('has the length of the source, the right loudness and no peak over the limit', async () => {
    const dir = await folder();
    const source = join(dir, 'talk.wav');
    await make(source, `${TALK}+0.002*(random(0)-0.5)`, 7);
    const before = (await measureSound(source, undefined))!;
    for (const [name, settings] of copies) {
      const target = join(dir, 'copy.wav');
      await writeCleanSound(source, target, { settings });
      const after = (await measureSound(target, undefined))!;
      const wanted = settings.clear || settings.even ? TARGET_LUFS : before.lufs!;
      expect(Math.abs(after.lufs! - wanted), name).toBeLessThan(0.6);
      expect(after.peakDb, name).toBeLessThan(PEAK_DB + 0.15);
      expect((await probeMedia(target)).durationSeconds, name).toBeCloseTo(7, 3);
    }
    expect((await readdir(dir)).sort()).toEqual(['copy.wav', 'talk.wav']);
  });

  it('is clearer: less rumble, more speech, softer hiss, and loud and quiet closer together', async () => {
    const dir = await folder();
    const source = join(dir, 'talk.wav');
    // Rumble all the time, quiet speech, then loud speech, then a sharp hiss.
    await make(source, `0.02*sin(2*PI*35*t)+${TALK}*(1+3*between(t,4,8))+0.15*between(t,8.2,8.5)*(random(0)-0.5)`, 10);
    const target = join(dir, 'clear.wav');
    await writeCleanSound(source, target, { settings: { clear: true } });
    const change = async (from: number, to: number) => (await band(target, from, to)) - (await band(source, from, to));
    const middle = await change(400, 900);
    expect((await change(20, 45)) - middle).toBeLessThan(-15);
    expect((await change(2000, 4500)) - middle).toBeGreaterThan(1.5);
    const level = async (path: string, from: number, seconds: number) => (await measureSound(path, { from, seconds }))!.lufs!;
    const spread = async (path: string) => (await level(path, 4, 3.5)) - (await level(path, 0, 3.5));
    expect(await spread(target)).toBeLessThan((await spread(source)) - 2);
    const hiss = async (path: string) => (await level(path, 8.22, 0.26)) - (await level(path, 4, 3.5));
    expect(await hiss(target)).toBeLessThan((await hiss(source)) - 2);
  });

  it('keeps every moment where it was, also with another pitch', async () => {
    const dir = await folder();
    const source = join(dir, 'beeps.wav');
    await make(source, '0.4*between(mod(t,1),0.5,0.7)*sin(2*PI*400*t)', 5);
    for (const [voice, pitch] of [['deep', 317.5], ['high', 533.9], [undefined, 400]] as const) {
      const target = join(dir, 'copy.wav');
      await writeCleanSound(source, target, { settings: voice ? { voice } : { clear: true } });
      const samples: number[] = [];
      await runBinary('ffmpeg', ['-v', 'error', '-i', target, '-f', 's16le', '-'], { onStdout: (data) => { for (let i = 0; i + 1 < data.length; i += 2) samples.push(data.readInt16LE(i)); } });
      const starts: number[] = [];
      let quiet = 48_000;
      samples.forEach((value, i) => {
        if (Math.abs(value) < 2500) return void quiet++;
        if (quiet > 9000) starts.push(i / 48_000);
        quiet = 0;
      });
      expect(starts.length).toBe(5);
      starts.forEach((at, i) => expect(Math.abs(at - i - 0.5), `${voice}`).toBeLessThan(0.025));
      const beep = samples.slice(Math.round(2.54 * 48_000), Math.round(2.66 * 48_000));
      const crossings = beep.filter((value, i) => i > 0 && value >= 0 && beep[i - 1]! < 0).length;
      expect(Math.abs(crossings / 0.12 / pitch - 1), `${voice}`).toBeLessThan(0.05);
    }
  });

  it('takes only settings it knows', () => {
    expect(parseSoundSettings({ noise: true, clear: false, voice: 'deep' })).toEqual({ noise: true, voice: 'deep' });
    for (const bad of [null, {}, { noise: 'yes' }, { voice: '../x' }, { clear: true, more: 1 }]) expect(parseSoundSettings(bad)).toBeNull();
    expect(copyName('talk.mp4', { noise: true })).toBe('talk (clean voice).wav');
    expect(copyName('talk.mp4', { noise: true, clear: true, voice: 'deep' })).toBe('talk (clean clear deep voice).wav');
  });
});
