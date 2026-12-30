import { closeSync, openSync, writeSync } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { Denoiser, MAX_CLEAN_SECONDS } from './denoise';
import { runBinary } from './ffmpeg';
import { probeMedia } from './probe';
import { RECORDING_RATE, toPcm16, wavHeader } from './wav';

/** Writes the soundtrack of a file as a WAV without its steady noise. It starts and ends when the file does. */
export async function writeCleanSound(source: string, target: string, opts: { signal?: AbortSignal } = {}): Promise<void> {
  const probe = await probeMedia(source, opts);
  if (!probe.hasAudio) throw new Error('This file has no sound.');
  if ((probe.durationSeconds ?? 0) > MAX_CLEAN_SECONDS) throw new Error('Noise can be removed from files of up to one hour. Split the file first.');
  const channels = probe.audioChannels === 1 ? 1 : 2;
  const denoiser = new Denoiser(RECORDING_RATE, channels);
  const part = `${target}.part`;
  const file = openSync(part, 'w');
  let frames = 0;
  let carry: Buffer = Buffer.alloc(0);
  const write = (sound: Float32Array[]) => {
    if (!sound[0]?.length) return;
    writeSync(file, toPcm16(sound));
    frames += sound[0].length;
  };
  try {
    writeSync(file, wavHeader(channels, RECORDING_RATE, 0));
    await runBinary(
      'ffmpeg',
      [
        ...['-v', 'error', '-nostdin', '-i', source, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0'],
        ...['-ac', String(channels), '-ar', String(RECORDING_RATE), '-f', 'f32le', 'pipe:1'],
      ],
      {
        signal: opts.signal,
        onStdout: (chunk) => {
          const data = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
          const count = Math.floor(data.length / (4 * channels));
          write(denoiser.process(Array.from({ length: channels }, (_, c) => Float32Array.from({ length: count }, (_, i) => data.readFloatLE((i * channels + c) * 4)))));
          carry = Buffer.from(data.subarray(count * 4 * channels));
        },
      },
    );
    write(denoiser.flush());
    if (frames === 0) throw new Error('This file has no sound.');
    writeSync(file, wavHeader(channels, RECORDING_RATE, frames), 0, undefined, 0);
    closeSync(file);
  } catch (error) {
    try {
      closeSync(file);
    } catch {
      // Closed already.
    }
    await rm(part, { force: true });
    throw error;
  }
  await rename(part, target);
}
