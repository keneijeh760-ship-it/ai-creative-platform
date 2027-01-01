import { Resampler } from '../../../../packages/media-local/src/resample';
import { MATCH_RATE, matchSounds, SoundPrint } from '../../../../packages/media-local/src/sound-match';
import { sha256 } from '@noble/hashes/sha2.js';
import { CanvasSink } from 'mediabunny';
import { BeatFinder, type Beats, MAX_BEAT_SECONDS } from '../../../../packages/media-local/src/beats';
import { MAX_CLEAN_SECONDS } from '../../../../packages/media-local/src/denoise';
import { type Loudness, LoudnessMeter } from '../../../../packages/media-local/src/loudness';
import { MAX_SPLIT_SECONDS, openNetworks, SPLIT_RATE, Splitter, type SplitNetworks, type SplitPart, ToSplitRate } from '../../../../packages/media-local/src/split';
import { finishVoice, needsFinish, type Pull, VoiceStart } from '../../../../packages/media-local/src/voice';
import { toPcm16, wavHeader } from '../../../../packages/media-local/src/wav';
import { finishRecording } from './finish-recording';
import { openMedia, pictureTrack, probeFile } from './media-file';
import type { FrameSamples, Task, TaskResults, WorkerReply } from './protocol';
import { played, sound } from './read-sound';
import { render, renderStill } from './render';
import { withoutStall } from './stall';
import { writeRetimed } from './retime-copy';
import { writeSmall } from './small-copy';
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

async function analyse({ file, quietDb }: Extract<Task, { type: 'analyse' }>): Promise<AudioAnalysis | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const [duration, rate] = await Promise.all([input.computeDuration(), track.getSampleRate()]);
  const analyser = new AudioAnalyser(rate, quietDb);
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

/** Reads samples that were put aside, from the start. They lie one second after the other, each channel on its own. */
function blobReader(parts: Blob[], channels: number): Pull {
  let next = 0;
  let held = Array.from({ length: channels }, () => new Float32Array(0));
  return async (count) => {
    while (held[0]!.length < count && next < parts.length) {
      const all = new Float32Array(await parts[next++]!.arrayBuffer());
      const length = all.length / channels;
      held = held.map((channel, c) => {
        const both = new Float32Array(channel.length + length);
        both.set(channel);
        both.set(all.subarray(c * length, (c + 1) * length), channel.length);
        return both;
      });
    }
    const out = held.map((channel) => {
      const part = new Float32Array(count);
      part.set(channel.subarray(0, count));
      return part;
    });
    held = held.map((channel) => channel.slice(count));
    return out;
  };
}

/** Same length and times as the source, at its own sample rate. */
/** Fetched the first time somebody separates a sound, from this site. */
async function networks(): Promise<SplitNetworks> {
  const read = async (address: string) => {
    const response = await fetch(address);
    if (!response.ok) throw new Error('What separates voice and music could not be loaded. Check the connection and try again.');
    return new Uint8Array(await response.arrayBuffer());
  };
  const [runner, program, voice, music] = await Promise.all([
    import('../../../../packages/media-local/models/split/ort.wasm.bundle.min.mjs'),
    read(new URL('../../../../packages/media-local/models/split/ort-wasm-simd-threaded.wasm', import.meta.url).href),
    read(new URL('../../../../packages/media-local/models/split/voice.onnx', import.meta.url).href),
    read(new URL('../../../../packages/media-local/models/split/music.onnx', import.meta.url).href),
  ]);
  return openNetworks(runner, { program, voice, music });
}

async function* separated(blocks: AsyncIterable<Float32Array[]>, rate: number, channels: number, keep: SplitPart): AsyncGenerator<Float32Array[]> {
  const splitter = new Splitter(channels, keep, await networks());
  const even = new ToSplitRate(rate, channels);
  for await (const block of blocks) yield await splitter.process(even.process(block));
  const rest = even.flush();
  if (rest.length > 0) yield await splitter.process(rest);
  yield await splitter.flush();
}

async function clean({ file, settings }: Extract<Task, { type: 'clean' }>): Promise<Blob | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const [duration, sourceRate, count] = await Promise.all([input.computeDuration(), track.getSampleRate(), track.getNumberOfChannels()]);
  if (duration > MAX_CLEAN_SECONDS) throw new Error('This works for files of up to one hour. Split the file first.');
  if (settings.keep && duration > MAX_SPLIT_SECONDS) throw new Error('Separating works for files of up to 20 minutes. Split the file first.');
  const channels = count === 1 ? 1 : 2;
  const rate = settings.keep ? SPLIT_RATE : sourceRate;
  const source = played(track, channels, sourceRate);
  const start = new VoiceStart(rate, channels, settings);
  const twice = needsFinish(settings);
  const parts: Blob[] = [];
  let frames = 0;
  const keep = (block: Float32Array[]) => {
    if (!block[0]?.length) return;
    frames += block[0].length;
    parts.push(twice ? new Blob(block as Float32Array<ArrayBuffer>[]) : new Blob([toPcm16(block)]));
  };
  for await (const block of settings.keep ? separated(source, sourceRate, channels, settings.keep) : source) {
    keep(start.process(block));
    progress(Math.min(99, Math.floor((frames / rate / duration) * 100)));
  }
  keep(start.flush());
  if (frames === 0) return null;
  if (!twice) return new Blob([wavHeader(channels, rate, frames), ...parts]);
  const done: Blob[] = [];
  await finishVoice({ settings, rate, channels, frames, loudness: start.loudness(), open: () => blobReader(parts, channels), write: (block) => void done.push(new Blob([toPcm16(block)])) });
  return new Blob([wavHeader(channels, rate, frames), ...done]);
}

async function measure({ file, parts }: Extract<Task, { type: 'measure' }>): Promise<(Loudness | null)[]> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return parts.map(() => null);
  const [rate, count] = await Promise.all([track.getSampleRate(), track.getNumberOfChannels()]);
  const channels = count === 1 ? 1 : 2;
  const measured: Loudness[] = [];
  for (const { from, seconds } of parts) {
    const meter = new LoudnessMeter(rate, channels);
    for await (const block of played(track, channels, rate, from, from + seconds)) meter.add(block);
    measured.push(meter.finish());
  }
  return measured;
}

/** The sound of a file as `matchSounds` wants it. */
async function listenTo(file: File): Promise<Int16Array | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const rate = await track.getSampleRate();
  const resampler = new Resampler(rate, MATCH_RATE);
  const print = new SoundPrint();
  const step = rate / MATCH_RATE;
  let held = new Float32Array(resampler.margin);
  /** The source frame that `held` starts with. */
  let base = -resampler.margin;
  const take = (margin: number) => {
    const count = Math.ceil((base + held.length - margin) / step) - print.length;
    if (count <= 0) return;
    const out = new Float32Array(count);
    resampler.mix(held, base, print.length * step, out, 0, count, () => 1);
    print.add(out);
    const keep = Math.max(0, Math.floor(print.length * step) - resampler.margin - base);
    held = held.slice(keep);
    base += keep;
  };
  for await (const [left, right] of played(track, 2, rate)) {
    const next = new Float32Array(held.length + left!.length);
    next.set(held);
    for (let i = 0; i < left!.length; i++) next[held.length + i] = (left![i]! + right![i]!) / 2;
    held = next;
    if (held.length > rate) take(resampler.margin);
  }
  take(0);
  return print.samples();
}

async function match({ file, other, near }: Extract<Task, { type: 'match' }>): Promise<number | null> {
  const first = await listenTo(file);
  const second = first && (await listenTo(other));
  return second ? ((await matchSounds(first, second, near))?.offset ?? null) : null;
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
    case 'recording':
      return finishRecording(task, progress);
    case 'retime':
      return writeRetimed(task, progress);
    case 'shrink':
      return writeSmall(task);
    case 'match':
      return match(task);
    case 'measure':
      return measure(task);
    case 'render':
      return withoutStall((step) => render(task, progress, step));
    case 'still':
      return renderStill(task);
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
