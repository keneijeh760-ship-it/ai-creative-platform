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
  QUALITY_MEDIUM,
  QUALITY_VERY_HIGH,
  StreamTarget,
  VideoSample,
  VideoSampleSink,
  VideoSampleSource,
} from 'mediabunny';
import { captionAt, captionLayout, titleLayout, titlePart } from '../../../../packages/media-local/src/frame-layout';
import { cutoutOf, maskSecond } from '../../../../packages/media-local/src/cutout';
import { MaskPicture } from '../../../../packages/ui/src/editor/cutoutPainter';
import { backgroundFile, cropPart } from '../../../../packages/media-local/src/crop';
import { hideSecond } from '../../../../packages/media-local/src/hide';
import { fadeAt } from '../../../../packages/media-local/src/visual-effects';
import { setOwnFonts } from '../../../../packages/media-local/src/text-fonts';
import { loadCaptionFonts, setOwnFontFiles } from '../../../../packages/ui/src/captionFonts';
import { hasGraphic } from '../../../../packages/media-local/src/graphics';
import { paintGraphic } from '../../../../packages/ui/src/editor/graphicPainter';
import { paintCovers } from '../../../../packages/ui/src/editor/coverPainter';
import { paintText } from '../../../../packages/ui/src/editor/textPainter';
import { shapeSamples } from '../../../../packages/media-local/src/volume-shape';
import { openGif } from '../../../../packages/ui/src/editor/gifPlayer';
import { Limiter, OUTPUT_RATE, Resampler, TimeStretch, toStereo } from './audio-dsp';
import { Compositor, type DrawnLayer, type Picture } from './compositor';
import { openMedia, pictureTrack } from './media-file';
import type { RenderOutput, Task } from './protocol';
import type { FrameLayer, PictureRun, RenderPlan, SoundRun } from './render-plan';
import { openForWriting, writeFully } from './storage';

type RenderTask = Extract<Task, { type: 'render' }>;
const AUDIO = { numberOfChannels: 2, sampleRate: OUTPUT_RATE, bitrate: 192_000 };
const VIDEO_QUALITY = { small: QUALITY_MEDIUM, standard: QUALITY_HIGH, high: QUALITY_VERY_HIGH };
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
  private readonly stretch: TimeStretch | null;

  constructor(
    private readonly run: SoundRun,
    sink: AudioSampleSink,
    private readonly rate: number,
  ) {
    this.resampler = new Resampler(rate);
    const length = ((run.endSample - run.startSample) / OUTPUT_RATE) * run.speed + (run.speed === 1 ? 0 : 0.2);
    this.stretch = run.speed === 1 ? null : new TimeStretch(run.speed, (from, count) => this.raw(from, count));
    const margin = (this.resampler.margin + 2) / rate;
    this.base = Math.floor(run.inPoint * rate) - this.resampler.margin - 1;
    this.samples = sink.samples(Math.max(0, run.inPoint - margin), run.inPoint + length + margin);
  }

  /** Adds this clip's part of the block that starts at output sample `from`. */
  async mix(left: Float32Array, right: Float32Array, from: number): Promise<void> {
    const { run } = this;
    const start = Math.max(from, run.startSample);
    const end = Math.min(from + left.length, run.endSample);
    if (end <= start) return;
    const shape = run.shape && shapeSamples(run.shape, start - run.startSample, end - start, OUTPUT_RATE);
    const gain = (i: number) =>
      (shape ? shape[i]! : 1) *
      (run.ducks.some((duck) => start + i >= duck.from && start + i < duck.to) ? run.gain * run.duckGain : run.gain) *
      (run.fadeIn || run.fadeOut ? fadeAt(start + i - run.startSample, run.endSample - run.startSample, run.fadeIn, run.fadeOut) : 1);
    if (this.stretch) {
      const [l, r] = await this.stretch.next(end - start);
      for (let i = 0; i < end - start; i++) {
        left[start - from + i]! += l[i]! * gain(i);
        right[start - from + i]! += r[i]! * gain(i);
      }
    } else await this.take(start - run.startSample, end - start, left, right, start - from, gain);
  }

  /** Source samples at the output rate, counted from the start of the clip. */
  private async raw(from: number, count: number): Promise<[Float32Array, Float32Array]> {
    const left = new Float32Array(count);
    const right = new Float32Array(count);
    await this.take(from, count, left, right, 0, () => 1);
    return [left, right];
  }

  private async take(from: number, count: number, left: Float32Array, right: Float32Array, offset: number, gain: (index: number) => number): Promise<void> {
    const { run, rate, resampler } = this;
    const position = run.inPoint * rate + (from * rate) / OUTPUT_RATE;
    const end = position + (count * rate) / OUTPUT_RATE;
    await this.fill(Math.ceil(end) + resampler.margin + 1);
    resampler.mix(this.left, this.base, position, left, offset, count, gain);
    resampler.mix(this.right, this.base, position, right, offset, count, gain);
    const spent = Math.min(this.left.length, Math.max(0, Math.floor(end) - resampler.margin - 1 - this.base));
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
async function* clipPictures(run: PictureRun, plan: RenderPlan, sink: VideoSampleSink, firstTimestamp: number, at = (second: number) => second): AsyncGenerator<Picture | null> {
  const { clip } = run;
  const times = Array.from({ length: run.endFrame - run.startFrame }, (_, i) =>
    Math.max(firstTimestamp, at(clip.inPoint + ((run.startFrame + i) / plan.fps - clip.start) * clip.speed)) + FRAME_TOLERANCE,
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

/** The picture with the covers of its clip, which come before anything else is done to it. */
function covered(picture: Picture | null, { assetId, inPoint, speed, effects }: PictureRun['clip'], still: boolean, seconds: number): Picture | null {
  const hide = effects?.hide;
  if (!picture || !hide?.covers.length) return picture;
  return {
    ...picture,
    draw(context, x, y, width, height) {
      picture.draw(context, x, y, width, height);
      paintCovers(context, picture.draw, picture, hide, assetId, hideSecond(still, inPoint, seconds, speed), [x, y, width, height]);
    },
  };
}

/** The part of the picture that its clip keeps, which is all that the later steps know of. */
function cropped(picture: Picture | null, { effects }: PictureRun['clip']): Picture | null {
  if (!picture || !effects?.crop) return picture;
  const part = cropPart(picture, effects.crop);
  return {
    width: picture.width * part.width,
    height: picture.height * part.height,
    draw(context, x, y, width, height) {
      context.save();
      context.beginPath();
      context.rect(x, y, width, height);
      context.clip();
      const [wide, high] = [width / part.width, height / part.height];
      picture.draw(context, x - part.x * wide, y - part.y * high, wide, high);
      context.restore();
    },
  };
}

type Files = RenderTask['files'];

function mediaInputs(files: Files): { input: (assetId: string) => Input; close: () => void } {
  const inputs = new Map<string, Input>();
  return {
    input(assetId) {
      let opened = inputs.get(assetId);
      if (!opened) inputs.set(assetId, (opened = openMedia(files[assetId]!.file)));
      return opened;
    },
    close: () => inputs.forEach((opened) => opened.dispose()),
  };
}

/** Draws the frames of a video in order, with captions and text. */
async function framePainter(plan: RenderPlan, files: Files, input: (assetId: string) => Input) {
  const { width, height, fps } = plan;
  const stills = new Map<string, Promise<ImageBitmap>>();
  const own = plan.ownFonts ?? [];
  setOwnFonts(own.map(({ font }) => font));
  setOwnFontFiles(async (id) => own.find(({ font }) => font.id === id)!.data);
  // The types of a worker are not loaded here, so its own font list is unknown to them.
  await loadCaptionFonts((self as unknown as { fonts: FontFaceSet }).fonts, plan.fonts);
  const compositor = new Compositor(width, height);
  /** The next picture of each run on screen. A run is read in order, one picture for each of its frames. */
  const open = new Map<number, { next: () => Promise<Picture | null>; close: () => Promise<unknown> }>();
  const still = async (assetId: string): Promise<Picture> => {
    let loading = stills.get(assetId);
    if (!loading) stills.set(assetId, (loading = createImageBitmap(files[assetId]!.file)));
    const bitmap = await loading;
    return { width: bitmap.width, height: bitmap.height, draw: (context, x, y, w, h) => context.drawImage(bitmap, x, y, w, h) };
  };
  /** The masks of the clips that are cut out, read in step with their pictures. */
  const people = new Map<number, { next: () => Promise<Picture | null>; close: () => Promise<unknown> }>();
  const person = async (index: number, picture: Picture | null): Promise<Picture | null> => {
    const run = plan.pictures[index]!;
    const cutout = files[run.clip.assetId]!.kind === 'VIDEO' ? cutoutOf(run.clip.effects) : null;
    if (!cutout) return null;
    let found = people.get(index);
    if (!found) {
      const track = await pictureTrack(input(cutout.maskAssetId));
      if (!track) throw new Error('The mask of a cut-out could not be read. Make the cut-out again.');
      const masks = clipPictures(run, plan, new VideoSampleSink(track), await track.getFirstTimestamp(), (second) => maskSecond(cutout, second));
      const painter = new MaskPicture();
      found = {
        next: async () => {
          const mask = (await masks.next()).value;
          if (!mask) return null;
          const shape = painter.take((pen, wide, high) => mask.draw(pen, 0, 0, wide, high));
          return { width: 1, height: 1, draw: (context, x, y, w, h) => context.drawImage(shape, x, y, w, h) };
        },
        close: () => masks.return(undefined),
      };
      people.set(index, found);
    }
    const mask = await found.next();
    return mask && picture && { ...mask, width: picture.width, height: picture.height };
  };
  const reader = async (index: number) => {
    let found = open.get(index);
    if (found) return found;
    const run = plan.pictures[index]!;
    const { assetId } = run.clip;
    const { kind, file } = files[assetId]!;
    const gif = kind === 'IMAGE' ? await openGif(file) : null;
    if (gif) {
      let shown = run.startFrame - Math.round(run.clip.start * fps);
      found = {
        next: async () => {
          const picture = await gif.at(shown++, fps);
          return { width: picture.displayWidth, height: picture.displayHeight, draw: (context, x, y, w, h) => context.drawImage(picture, x, y, w, h) };
        },
        close: async () => gif.close(),
      };
    } else if (kind === 'IMAGE') {
      const picture = await still(assetId);
      found = { next: async () => picture, close: async () => undefined };
    } else {
      const track = await pictureTrack(input(assetId));
      const pictures = track ? clipPictures(run, plan, new VideoSampleSink(track), await track.getFirstTimestamp()) : null;
      found = { next: async () => (await pictures?.next())?.value ?? null, close: async () => pictures?.return(undefined) };
    }
    open.set(index, found);
    return found;
  };
  /** Captions of the clips on screen, then the text of the project. */
  const titles = (behind: boolean, seconds: number) => {
    for (const title of plan.titles) {
      if ((title.behind === true) !== behind) continue;
      const local = seconds - title.startSeconds;
      if (local >= 0 && local < title.durationSeconds)
        if (hasGraphic(title)) paintGraphic(compositor.context, title, plan, width, local);
        else paintText(compositor.context, titleLayout(plan, title.style), titlePart(title), title.style, width, local);
    }
  };
  const text = (layers: FrameLayer[], seconds: number) => {
    for (const { run } of layers) {
      const { clip } = plan.pictures[run]!;
      const local = seconds - clip.start;
      const captions = local < clip.length ? clip.effects?.captions : undefined;
      const cue = captions && captionAt(captions.cues, captions.style, local);
      if (captions && cue)
        paintText(compositor.context, captionLayout(captions.preset, plan, captions.style), cue, captions.style, width, local - cue.startSeconds);
    }
    titles(false, seconds);
  };
  let place = 0;
  return {
    async paint(frame: number): Promise<OffscreenCanvas> {
      while (plan.frames[place + 1] && plan.frames[place + 1]!.from <= frame) place += 1;
      const { layers } = plan.frames[place]!;
      const drawn: DrawnLayer[] = [];
      for (const { run, ...layer } of layers) {
        const { clip } = plan.pictures[run]!;
        const source = await (await reader(run)).next();
        const picture = cropped(covered(source, clip, files[clip.assetId]!.kind === 'IMAGE', frame / fps - clip.start), clip);
        const cutout = cropped(await person(run, source), clip);
        const around = backgroundFile(clip.effects);
        drawn.push({ picture, cutout, behind: around ? await still(around) : null, effects: clip.effects, seconds: frame / fps - clip.start, length: clip.length, ...layer });
      }
      compositor.draw(drawn, () => titles(true, frame / fps));
      text(layers, frame / fps);
      for (const readers of [open, people])
        for (const [index, item] of readers) {
          if (plan.pictures[index]!.endFrame > frame + 1) continue;
          readers.delete(index);
          await item.close();
        }
      return compositor.canvas;
    },
    async close(): Promise<void> {
      for (const item of [...open.values(), ...people.values()]) await item.close();
    },
  };
}

/** One frame as a picture, drawn by the same steps as the video. */
export async function renderStill({ plan, files, frame, format }: Extract<Task, { type: 'still' }>): Promise<Blob> {
  // A clip is read from its first frame on. Here that is the frame that is wanted.
  const pictures = plan.pictures.map((run) => (run.startFrame <= frame && run.endFrame > frame ? { ...run, startFrame: frame, endFrame: frame + 1 } : run));
  const { input, close } = mediaInputs(files);
  try {
    const painter = await framePainter({ ...plan, pictures }, files, input);
    try {
      const canvas = await painter.paint(frame);
      return await canvas.convertToBlob(format === 'jpg' ? { type: 'image/jpeg', quality: 0.95 } : { type: 'image/png' });
    } finally {
      await painter.close();
    }
  } finally {
    close();
  }
}

export async function render(task: RenderTask, onProgress: (percent: number) => void, step: (name: string) => void = () => undefined): Promise<RenderOutput> {
  const { plan, files, target } = task;
  const { width, height, fps, totalSamples } = plan;
  const soundOnly = task.options.kind === 'SOUND';
  const bitrate = VIDEO_QUALITY[task.options.quality];
  const totalFrames = soundOnly ? 0 : plan.totalFrames;
  if (!soundOnly && !(await canEncodeVideo('avc', { width, height, bitrate, frameRate: fps })))
    throw new Error('This browser cannot create H.264 video at this size. Choose a smaller size, or use the latest Edge or Chrome on this computer to export.');
  await ensureAac();

  const { input, close: closeInputs } = mediaInputs(files);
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
  const video = new VideoSampleSource({ codec: 'avc', bitrate, keyFrameInterval: 2 });
  const audio = new AudioSampleSource({ codec: 'aac', bitrate: AUDIO.bitrate });
  if (!soundOnly) output.addVideoTrack(video, { frameRate: fps });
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
    step('sound encoder');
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
        step('sound');
        await reader.mix(left, right, mixed);
        if (run.endSample <= mixed + count) await reader.close();
      }
      await send(...limiter.process(left, right));
      mixed += count;
    }
  };

  try {
    await output.start();
    const painter = await framePainter(plan, files, input);
    let reported = -1;
    try {
      for (let frame = 0; frame < totalFrames; frame++) {
        if (frame % Math.max(1, Math.round(fps / 2)) === 0) await mixUntil(Math.min(totalSamples, Math.round(((frame + fps / 2) / fps) * OUTPUT_RATE)));
        step('picture');
        using sample = new VideoSample(await painter.paint(frame), { timestamp: frame / fps, duration: 1 / fps });
        step('picture encoder');
        await video.add(sample);
        const percent = Math.floor((frame / totalFrames) * 99);
        if (percent > reported) onProgress((reported = percent));
      }
    } finally {
      await painter.close();
    }
    while (mixed < totalSamples) {
      await mixUntil(Math.min(totalSamples, mixed + 10 * OUTPUT_RATE));
      if (soundOnly) onProgress(Math.floor((mixed / totalSamples) * 99));
    }
    await send(...limiter.flush());
    step('end of the file');
    await output.finalize();
    handle.flush();
    const bytes = handle.getSize();
    onProgress(100);
    return { file: target.name, bytes };
  } finally {
    handle.close();
    closeInputs();
  }
}
