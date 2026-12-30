import { sha256 } from '@noble/hashes/sha2.js';
import { AudioSampleSink, CanvasSink, type InputAudioTrack } from 'mediabunny';
import { BeatFinder, type Beats, MAX_BEAT_SECONDS } from '../../../../packages/media-local/src/beats';
import { Denoiser, MAX_CLEAN_SECONDS } from '../../../../packages/media-local/src/denoise';
import { toPcm16, wavHeader } from '../../../../packages/media-local/src/wav';
import { toStereo } from './audio-dsp';
import { openMedia, pictureTrack, probeFile } from './media-file';
import type { FrameSamples, Task, TaskResults, WorkerReply } from './protocol';
import { render } from './render';
import { type AudioAnalysis, AudioAnalyser } from './silence';
import { openForWriting, writeFully } from './storage';

const reply = (message: WorkerReply) => self.postMessage(message);
const progress = (percent: number) => reply({ type: 'progress', percent });
const CHUNK = 4 * 1024 * 1024;
const MAX_FRAMES = 60;
const FRAME_WIDTH = 320;

async function store({ file, target }: Extract<Task, { type: 'store' }>): Promise<{ sha256: string }> {
  const hash = sha256.create();
  const handle = target && (await openForWriting(target.folder, target.name));
  try {
    for (let at = 0; at < file.size; at += CHUNK) {
      const data = new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer());
      hash.update(data);
      if (handle) writeFully(handle, data, at);
      progress(Math.floor((at / file.size) * 100));
    }
    handle?.flush();
  } finally {
    handle?.close();
  }
  return { sha256: Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, '0')).join('') };
}

/** Spread like the desktop index: one a second, and never more than sixty over the whole file. */
async function frames({ file, durationSeconds }: Extract<Task, { type: 'frames' }>): Promise<FrameSamples> {
  using input = openMedia(file);
  const track = await pictureTrack(input);
  if (!track) return { times: [], pictures: [] };
  const step = Math.ceil(Math.max(1, durationSeconds / MAX_FRAMES) * 1000) / 1000;
  const wanted = Array.from({ length: Math.min(MAX_FRAMES, Math.max(1, Math.ceil(durationSeconds / step))) }, (_, i) => i * step);
  const sink = new CanvasSink(track, { width: Math.min(FRAME_WIDTH, await track.getDisplayWidth()), poolSize: 1 });
  const samples: FrameSamples = { times: [], pictures: [] };
  const first = await track.getFirstTimestamp();
  let i = 0;
  for await (const wrapped of sink.canvasesAtTimestamps(wanted.map((time) => Math.max(first, time) + 0.001))) {
    const time = wanted[i++]!;
    if (!wrapped) continue;
    const canvas = wrapped.canvas as OffscreenCanvas;
    samples.pictures.push(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 }));
    samples.times.push(time);
    progress(Math.floor((i / wanted.length) * 100));
  }
  return samples;
}

/** Every block of a soundtrack in order, with the time of its first frame. */
async function* sound(track: InputAudioTrack, until = Infinity): AsyncGenerator<[Float32Array[], number]> {
  for await (const sample of new AudioSampleSink(track).samples(undefined, until)) {
    const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { planeIndex, format: 'f32-planar' });
      return data;
    });
    const { timestamp } = sample;
    sample.close();
    yield [channels, timestamp];
  }
}

async function analyse({ file }: Extract<Task, { type: 'analyse' }>): Promise<AudioAnalysis | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const [duration, rate] = await Promise.all([input.computeDuration(), track.getSampleRate()]);
  const analyser = new AudioAnalyser(rate);
  for await (const [channels, time] of sound(track)) analyser.add(channels, time);
  return analyser.finish(duration);
}

async function beats({ file }: Extract<Task, { type: 'beats' }>): Promise<Beats | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const finder = new BeatFinder(await track.getSampleRate());
  for await (const [channels, time] of sound(track, MAX_BEAT_SECONDS)) finder.add(channels, time);
  return finder.finish();
}

/** Same length and times as the source, at its own sample rate. */
async function clean({ file }: Extract<Task, { type: 'clean' }>): Promise<Blob | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const [duration, rate, count] = await Promise.all([input.computeDuration(), track.getSampleRate(), track.getNumberOfChannels()]);
  if (duration > MAX_CLEAN_SECONDS) throw new Error('Noise can be removed from files of up to one hour. Split the file first.');
  const channels = count === 1 ? 1 : 2;
  const denoiser = new Denoiser(rate, channels);
  const parts: Blob[] = [];
  let frames = 0;
  const keep = (sound: Float32Array[]) => {
    frames += sound[0]!.length;
    parts.push(new Blob([toPcm16(sound)]));
  };
  let received = 0;
  for await (const [block, time] of sound(track)) {
    const first = Math.round(time * rate);
    if (first > received + 1) {
      keep(denoiser.process(Array.from({ length: channels }, () => new Float32Array(first - received))));
      received = first;
    }
    // Encoders put a little sound before the start, which no player plays.
    const early = first < 0 ? Math.min(-first, block[0]!.length) : 0;
    const pair = (channels === 1 ? [block[0]!] : toStereo(block)).map((channel) => channel.subarray(early));
    keep(denoiser.process(pair));
    received += pair[0]!.length;
    progress(Math.min(99, Math.floor((time / duration) * 100)));
  }
  keep(denoiser.flush());
  return frames === 0 ? null : new Blob([wavHeader(channels, rate, frames), ...parts]);
}

const run = (task: Task): Promise<TaskResults[Task['type']]> => {
  switch (task.type) {
    case 'probe':
      return probeFile(task.file, task.kind);
    case 'store':
      return store(task);
    case 'frames':
      return frames(task);
    case 'analyse':
      return analyse(task);
    case 'beats':
      return beats(task);
    case 'clean':
      return clean(task);
    case 'render':
      return render(task, progress);
  }
};

self.onmessage = (event: MessageEvent<Task>) => {
  run(event.data).then(
    (result) => reply({ type: 'done', result }),
    (error: unknown) => {
      const { name, message } = error instanceof Error || error instanceof DOMException ? error : { name: 'Error', message: String(error) };
      reply({ type: 'failed', name, message });
    },
  );
};
