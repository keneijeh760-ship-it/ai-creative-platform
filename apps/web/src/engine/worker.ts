import { sha256 } from '@noble/hashes/sha2.js';
import { AudioSampleSink, CanvasSink } from 'mediabunny';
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

async function analyse({ file }: Extract<Task, { type: 'analyse' }>): Promise<AudioAnalysis | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const [duration, rate] = await Promise.all([input.computeDuration(), track.getSampleRate()]);
  const analyser = new AudioAnalyser(rate);
  for await (const sample of new AudioSampleSink(track).samples()) {
    const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
      const data = new Float32Array(sample.numberOfFrames);
      sample.copyTo(data, { planeIndex, format: 'f32-planar' });
      return data;
    });
    analyser.add(channels, sample.timestamp);
    sample.close();
  }
  return analyser.finish(duration);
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
