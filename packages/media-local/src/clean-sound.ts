import { closeSync, openSync, readSync, writeSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { MAX_CLEAN_SECONDS } from './denoise';
import { runBinary } from './ffmpeg';
import { type Loudness, LoudnessMeter } from './loudness';
import { probeMedia } from './probe';
import { MATCH_RATE, SoundPrint } from './sound-match';
import { MAX_SPLIT_SECONDS, SPLIT_RATE, type SplitPart } from './split';
import { finishVoice, needsFinish, type Pull, type SoundSettings, VoiceStart } from './voice';
import { RECORDING_RATE, toPcm16, wavHeader } from './wav';

const TOO_LONG = 'This works for files of up to one hour. Split the file first.';

/** Reads raw stereo sound at SPLIT_RATE from one file and writes what stays of it to another, away from the main thread. */
export type SplitFile = (from: string, to: string, keep: SplitPart, signal?: AbortSignal) => Promise<void>;

/** Every sample of a soundtrack in order. It starts and ends when the file does, or when the part does. */
export async function readSound(
  source: string,
  /** `raw` is the rate of a file that holds nothing but stereo samples. */
  { channels, rate = RECORDING_RATE, part, raw, signal }: { channels: number; rate?: number; part?: { from: number; seconds: number }; raw?: number; signal?: AbortSignal },
  take: (sound: Float32Array[]) => void,
): Promise<void> {
  let carry: Buffer = Buffer.alloc(0);
  const range = part ? [...(part.from > 0 ? ['-ss', part.from.toFixed(6)] : []), '-t', part.seconds.toFixed(6)] : [];
  await runBinary(
    'ffmpeg',
    [
      ...['-v', 'error', '-nostdin', ...range, ...(raw ? ['-f', 'f32le', '-ar', String(raw), '-ac', '2'] : []), '-i', source, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0'],
      ...['-ac', String(channels), '-ar', String(rate), '-f', 'f32le', 'pipe:1'],
    ],
    {
      signal,
      onStdout: (chunk) => {
        const data = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
        const count = Math.floor(data.length / (4 * channels));
        if (count > 0) take(Array.from({ length: channels }, (_, c) => Float32Array.from({ length: count }, (_, i) => data.readFloatLE((i * channels + c) * 4))));
        carry = Buffer.from(data.subarray(count * 4 * channels));
      },
    },
  );
}

function interleaved(sound: Float32Array[]): Uint8Array {
  const all = new Float32Array(sound[0]!.length * sound.length);
  sound.forEach((channel, c) => channel.forEach((value, i) => (all[i * sound.length + c] = value)));
  return new Uint8Array(all.buffer);
}

/** Reads a file of samples that `interleaved` wrote, from the start. */
function fileReader(file: number, channels: number): Pull {
  let at = 0;
  return async (count) => {
    // Lets a stop, and everything else the app does, come in between.
    await new Promise((next) => setImmediate(next));
    const all = new Float32Array(count * channels);
    at += readSync(file, new Uint8Array(all.buffer), 0, all.byteLength, at);
    return Array.from({ length: channels }, (_, c) => Float32Array.from({ length: count }, (_, i) => all[i * channels + c]!));
  };
}

/** Writes the soundtrack of a file as a WAV with less noise, a clearer voice or an effect. It starts and ends when the file does. */
export async function writeCleanSound(source: string, target: string, opts: { signal?: AbortSignal; settings?: SoundSettings; split?: SplitFile } = {}): Promise<void> {
  const { signal, settings = { noise: true } } = opts;
  const probe = await probeMedia(source, { signal });
  if (!probe.hasAudio) throw new Error('This file has no sound.');
  if ((probe.durationSeconds ?? 0) > MAX_CLEAN_SECONDS) throw new Error(TOO_LONG);
  const { keep: only } = settings;
  if (only) {
    if (!opts.split) throw new Error('This cannot be done here.');
    if ((probe.durationSeconds ?? 0) > MAX_SPLIT_SECONDS) throw new Error('Separating works for files of up to 20 minutes. Split the file first.');
  }
  const channels = probe.audioChannels === 1 ? 1 : 2;
  const start = new VoiceStart(RECORDING_RATE, channels, settings);
  const part = `${target}.part`;
  const between = `${target}.samples`;
  const twice = needsFinish(settings);
  const file = openSync(part, 'w');
  const samples = twice ? openSync(between, 'w+') : null;
  const [mixed, kept] = [`${target}.mixed`, `${target}.kept`];
  let frames = 0;
  try {
    writeSync(file, wavHeader(channels, RECORDING_RATE, 0));
    const keep = (sound: Float32Array[]) => {
      if (!sound[0]?.length) return;
      if (samples === null) writeSync(file, toPcm16(sound));
      else writeSync(samples, interleaved(sound));
      frames += sound[0].length;
    };
    if (only) {
      const raw = ['-ac', '2', '-ar', String(SPLIT_RATE), '-f', 'f32le'];
      await runBinary('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', source, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', ...raw, mixed], { signal });
      await opts.split!(mixed, kept, only, signal);
    }
    await readSound(only ? kept : source, { channels, signal, ...(only ? { raw: SPLIT_RATE } : {}) }, (sound) => keep(start.process(sound)));
    keep(start.flush());
    if (frames === 0) throw new Error('This file has no sound.');
    if (samples !== null)
      await finishVoice({
        ...{ settings, rate: RECORDING_RATE, channels, frames, loudness: start.loudness(), signal },
        open: () => fileReader(samples, channels),
        write: (sound) => void writeSync(file, toPcm16(sound)),
      });
    writeSync(file, wavHeader(channels, RECORDING_RATE, frames), 0, undefined, 0);
  } catch (error) {
    closeSync(file);
    await rm(part, { force: true });
    throw error;
  } finally {
    if (only) await Promise.all([mixed, kept].map((path) => rm(path, { force: true })));
    if (samples !== null) {
      closeSync(samples);
      await rm(between, { force: true });
    }
  }
  closeSync(file);
  await rename(part, target);
}

/** The sound of a file as `matchSounds` wants it. */
export async function listenTo(source: string, opts: { signal?: AbortSignal } = {}): Promise<Int16Array> {
  const print = new SoundPrint();
  await readSound(source, { channels: 1, rate: MATCH_RATE, ...opts }, ([sound]) => print.add(sound!));
  return print.samples();
}

/** How loud a part of a file is, the way both apps measure it. Null when the file has no sound. */
export async function measureSound(source: string, part: { from: number; seconds: number } | undefined, opts: { signal?: AbortSignal } = {}): Promise<Loudness | null> {
  const probe = await probeMedia(source, opts);
  if (!probe.hasAudio) return null;
  const channels = probe.audioChannels === 1 ? 1 : 2;
  const meter = new LoudnessMeter(RECORDING_RATE, channels);
  await readSound(source, { channels, part, ...opts }, (sound) => meter.add(sound));
  return meter.finish();
}
