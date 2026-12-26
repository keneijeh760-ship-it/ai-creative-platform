import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  canEncodeAudio,
  canEncodeVideo,
  type Input,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  StreamTarget,
  VideoSample,
  VideoSampleSink,
  VideoSampleSource,
} from 'mediabunny';
import { loadCaptionFonts } from '../../../../packages/ui/src/captionFonts';
import { Limiter, OUTPUT_RATE, Resampler, toStereo } from './audio-dsp';
import { Compositor, type Picture } from './compositor';
import { openMedia, pictureTrack } from './media-file';
import type { RenderOutput, Task } from './protocol';
import type { PictureRun, RenderPlan, SoundRun } from './render-plan';
import { openForWriting, writeFully } from './storage';

type RenderTask = Extract<Task, { type: 'render' }>;
const AUDIO = { numberOfChannels: 2, sampleRate: OUTPUT_RATE, bitrate: 192_000 };
/** Same allowance as the preview: rounding in a file's time base must not land on the frame before. */
const FRAME_TOLERANCE = 0.001;

/** Falls back to a WebAssembly encoder, loaded only by browsers that have none of their own (Firefox today). */
export async function ensureAac(): Promise<void> {
  if (await canEncodeAudio('aac', AUDIO)) return;
  const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
  registerAacEncoder();
}

class SoundReader {
  private readonly resampler: Resampler;
  private readonly samples: AsyncGenerator<AudioSample, void, unknown>;
  private left = new Float32Array(0);
  private right = new Float32Array(0);
  private base: number;
  private done = false;

  constructor(
    private readonly run: SoundRun,
    sink: AudioSampleSink,
    private readonly rate: number,
  ) {
    this.resampler = new Resampler(rate);
    const length = (run.endSample - run.startSample) / OUTPUT_RATE;
    const margin = (this.resampler.margin + 2) / rate;
    this.base = Math.floor(run.inPoint * rate) - this.resampler.margin - 1;
    this.samples = sink.samples(Math.max(0, run.inPoint - margin), run.inPoint + length + margin);
  }

  /** Adds this clip's part of the block that starts at output sample `from`. */
  async mix(left: Float32Array, right: Float32Array, from: number): Promise<void> {
    const { run, rate, resampler } = this;
    const start = Math.max(from, run.startSample);
    const end = Math.min(from + left.length, run.endSample);
    if (end <= start) return;
    const position = run.inPoint * rate + ((start - run.startSample) * rate) / OUTPUT_RATE;
    const last = Math.ceil(position + ((end - start) * rate) / OUTPUT_RATE) + resampler.margin + 1;
    await this.fill(last);
    const gain = (i: number) =>
      run.ducks.some((duck) => start + i >= duck.from && start + i < duck.to) ? run.gain * run.duckGain : run.gain;
    resampler.mix(this.left, this.base, position, left, start - from, end - start, gain);
    resampler.mix(this.right, this.base, position, right, start - from, end - start, gain);
    const spent = Math.min(this.left.length, Math.max(0, Math.floor(position + ((end - start) * rate) / OUTPUT_RATE) - resampler.margin - 1 - this.base));
    this.left = this.left.slice(spent);
    this.right = this.right.slice(spent);
    this.base += spent;
  }

  close(): Promise<unknown> {
    return this.samples.return();
  }

  private async fill(until: number): Promise<void> {
    while (!this.done && this.base + this.left.length < until) {
      const next = await this.samples.next();
      if (next.done) {
        this.done = true;
        return;
      }
      using sample = next.value;
      const channels = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
        const data = new Float32Array(sample.numberOfFrames);
        sample.copyTo(data, { planeIndex, format: 'f32-planar' });
        return data;
      });
      const [left, right] = toStereo(channels);
      const at = Math.round(sample.timestamp * this.rate) - this.base;
      const skip = Math.max(0, -at);
      if (skip >= left.length) continue;
      const length = Math.max(this.left.length, at + left.length);
      const grow = (old: Float32Array, add: Float32Array) => {
        const grown = new Float32Array(length);
        grown.set(old);
        grown.set(add.subarray(skip), at + skip);
        return grown;
      };
      this.left = grow(this.left, left);
      this.right = grow(this.right, right);
    }
  }
}

/** Frames of one clip in order. Holds the last picture when the source ends early, as the preview does. */
async function* clipPictures(run: PictureRun, plan: RenderPlan, sink: VideoSampleSink, firstTimestamp: number): AsyncGenerator<Picture | null> {
  const clip = run.clip!;
  const times = Array.from({ length: run.endFrame - run.startFrame }, (_, i) =>
    Math.max(firstTimestamp, clip.inPoint + (run.startFrame + i) / plan.fps - clip.start) + FRAME_TOLERANCE,
  );
  for await (const sample of sink.samplesAtTimestamps(times)) {
    if (!sample) {
      yield null;
      continue;
    }
    try {
      yield {
        width: sample.displayWidth,
        height: sample.displayHeight,
        draw: (context, x, y, width, height) => sample.draw(context, x, y, width, height),
      };
    } finally {
      sample.close();
    }
  }
}

export async function render(task: RenderTask, onProgress: (percent: number) => void): Promise<RenderOutput> {
  const { plan, files, target } = task;
  const { width, height, fps, totalFrames, totalSamples } = plan;
  if (!(await canEncodeVideo('avc', { width, height, bitrate: QUALITY_HIGH, frameRate: fps })))
    throw new Error('This browser cannot create H.264 video at this size. Use the latest Edge or Chrome on this computer to export.');
  await ensureAac();

  const inputs = new Map<string, Input>();
  const input = (assetId: string) => {
    let opened = inputs.get(assetId);
    if (!opened) inputs.set(assetId, (opened = openMedia(files[assetId]!.file)));
    return opened;
  };
  const stills = new Map<string, Promise<ImageBitmap>>();
  const handle = await openForWriting(target.folder, target.name);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(
      new WritableStream({
        write: ({ data, position }) => writeFully(handle, data, position),
      }),
      { chunked: true, chunkSize: 4 * 1024 * 1024 },
    ),
  });
  const video = new VideoSampleSource({ codec: 'avc', bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  const audio = new AudioSampleSource({ codec: 'aac', bitrate: AUDIO.bitrate });
  output.addVideoTrack(video, { frameRate: fps });
  output.addAudioTrack(audio);

  const readers = new Map<SoundRun, SoundReader>();
  const limiter = new Limiter();
  let mixed = 0;
  let sent = 0;
  let skip = Limiter.delay;
  const send = async (left: Float32Array, right: Float32Array) => {
    // The limiter's delay is dropped at the start, so sound stays in step with the picture.
    const from = Math.min(skip, left.length);
    skip -= from;
    const count = Math.min(left.length - from, totalSamples - sent);
    if (count <= 0) return;
    const data = new Float32Array(count * 2);
    data.set(left.subarray(from, from + count));
    data.set(right.subarray(from, from + count), count);
    using sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: OUTPUT_RATE, timestamp: sent / OUTPUT_RATE });
    await audio.add(sample);
    sent += count;
  };
  const mixUntil = async (end: number) => {
    while (mixed < end) {
      const count = Math.min(OUTPUT_RATE / 2, end - mixed);
      const left = new Float32Array(count);
      const right = new Float32Array(count);
      for (const run of plan.sounds) {
        if (run.startSample >= mixed + count || run.endSample <= mixed) continue;
        let reader = readers.get(run);
        if (!reader) {
          const track = await input(run.assetId).getPrimaryAudioTrack();
          if (!track) continue;
          reader = new SoundReader(run, new AudioSampleSink(track), await track.getSampleRate());
          readers.set(run, reader);
        }
        await reader.mix(left, right, mixed);
        if (run.endSample <= mixed + count) await reader.close();
      }
      await send(...limiter.process(left, right));
      mixed += count;
    }
  };

  try {
    await output.start();
    // The types of a worker are not loaded here, so its own font list is unknown to them.
    await loadCaptionFonts((self as unknown as { fonts: FontFaceSet }).fonts);
    const compositor = new Compositor(width, height);
    let reported = -1;
    for (const run of plan.pictures) {
      const { clip } = run;
      let pictures: AsyncGenerator<Picture | null> | null = null;
      let still: Picture | null = null;
      if (clip && files[clip.assetId]!.kind === 'IMAGE') {
        let loading = stills.get(clip.assetId);
        if (!loading) stills.set(clip.assetId, (loading = createImageBitmap(files[clip.assetId]!.file)));
        const bitmap = await loading;
        still = {
          width: bitmap.width,
          height: bitmap.height,
          draw: (context, x, y, w, h) => context.drawImage(bitmap, x, y, w, h),
        };
      } else if (clip) {
        const track = await pictureTrack(input(clip.assetId));
        if (track) pictures = clipPictures(run, plan, new VideoSampleSink(track), await track.getFirstTimestamp());
      }
      for (let frame = run.startFrame; frame < run.endFrame; frame++) {
        if (frame % Math.max(1, Math.round(fps / 2)) === 0) await mixUntil(Math.min(totalSamples, Math.round(((frame + fps / 2) / fps) * OUTPUT_RATE)));
        const picture = pictures ? ((await pictures.next()).value ?? null) : still;
        compositor.draw(picture, clip?.effects ?? null, clip ? frame / fps - clip.start : 0);
        using sample = new VideoSample(compositor.canvas, { timestamp: frame / fps, duration: 1 / fps });
        await video.add(sample);
        const percent = Math.floor((frame / totalFrames) * 99);
        if (percent > reported) onProgress((reported = percent));
      }
      await pictures?.return(undefined);
    }
    await mixUntil(totalSamples);
    await send(...limiter.flush());
    await output.finalize();
    handle.flush();
    const bytes = handle.getSize();
    onProgress(100);
    return { file: target.name, bytes };
  } finally {
    handle.close();
    for (const opened of inputs.values()) opened.dispose();
  }
}
