import { AudioSample, AudioSampleSource, canEncodeVideo, type InputVideoTrack, Mp4OutputFormat, Output, QUALITY_VERY_HIGH, StreamTarget, VideoSample, VideoSampleSink, VideoSampleSource } from 'mediabunny';
import { recordingSize } from '../../../../packages/media-local/src/recording';
import { OUTPUT_RATE, Resampler, type Stereo, TimeStretch } from '../../../../packages/media-local/src/resample';
import { type Retiming, retimedFrames, stretched, timeMap, type TimeMap } from '../../../../packages/media-local/src/speed-curve';
import { toPcm16, wavHeader } from '../../../../packages/media-local/src/wav';
import { openMedia, pictureTrack } from './media-file';
import type { Task, TaskResults } from './protocol';
import { played } from './read-sound';
import { ensureAac } from './render';
import { openForWriting, writeFully } from './storage';

/** Pictures that wait in memory to be turned round. */
const HELD_BYTES = 160 * 1024 * 1024;

/** The piece of the sound that is used, at the rate of the export. Null when the file has none. */
async function readPiece(file: File, { fromSeconds, seconds }: Retiming): Promise<Stereo | null> {
  using input = openMedia(file);
  const track = await input.getPrimaryAudioTrack();
  if (!track) return null;
  const rate = await track.getSampleRate();
  const base = Math.round(fromSeconds * rate);
  const raw = [0, 1].map(() => new Float32Array(Math.ceil(seconds * rate) + 1));
  let at = 0;
  for await (const block of played(track, 2, rate, fromSeconds, fromSeconds + seconds)) {
    const room = raw[0]!.length - at;
    if (room <= 0) break;
    raw.forEach((side, i) => side.set(block[i]!.subarray(0, room), at));
    at += block[0]!.length;
  }
  if (rate === OUTPUT_RATE) return raw as Stereo;
  const resampler = new Resampler(rate);
  const count = Math.round(seconds * OUTPUT_RATE);
  return raw.map((side) => {
    const out = new Float32Array(count);
    resampler.mix(side, base, base, out, 0, count, () => 1);
    return out;
  }) as Stereo;
}

/** Every picture of the copy in order. Backwards, small groups are decoded forwards and handed out from the last one. */
async function* pictures(track: InputVideoTrack, map: TimeMap, frames: number, fps: number, backwards: boolean, bytes: number): AsyncGenerator<VideoSample | ImageBitmap | null> {
  const sink = new VideoSampleSink(track);
  const first = await track.getFirstTimestamp();
  const moment = (frame: number) => Math.max(first, map.sourceAt(frame / fps) - (backwards ? 1 / fps : 0)) + 0.001;
  if (!backwards) {
    yield* sink.samplesAtTimestamps(Array.from({ length: frames }, (_, frame) => moment(frame)));
    return;
  }
  const held = Math.min(60, Math.max(6, Math.floor(HELD_BYTES / bytes)));
  for (let done = 0; done < frames; done += held) {
    const count = Math.min(held, frames - done);
    const group: (ImageBitmap | null)[] = [];
    try {
      for await (const sample of sink.samplesAtTimestamps(Array.from({ length: count }, (_, i) => moment(done + count - 1 - i)))) {
        if (!sample) {
          group.push(null);
          continue;
        }
        // The decoder needs its own pictures back, so these are copies.
        const copy = new OffscreenCanvas(sample.displayWidth, sample.displayHeight);
        sample.draw(copy.getContext('2d', { alpha: false })!, 0, 0);
        sample.close();
        group.push(copy.transferToImageBitmap());
      }
      while (group.length > 0) yield group.pop()!;
    } finally {
      for (const picture of group) picture?.close();
    }
  }
}

/** Same result as `writeRetimedCopy` of the Windows app. */
export async function writeRetimed({ file, soundFrom, retiming, fps, target }: Extract<Task, { type: 'retime' }>, onProgress: (percent: number) => void): Promise<TaskResults['retime']> {
  using input = openMedia(file);
  const track = await pictureTrack(input);
  const map = timeMap(retiming);
  const frames = retimedFrames(map.seconds, fps);
  const total = Math.round((frames / fps) * OUTPUT_RATE);
  const piece = await readPiece(soundFrom ?? file, retiming);
  const stretch = piece && new TimeStretch(...stretched(piece, Math.round(retiming.seconds * OUTPUT_RATE), retiming, map));
  if (!track && !stretch) throw new Error('This file has no picture or sound.');

  if (!track) {
    const handle = await openForWriting(target.folder, target.name);
    try {
      const header = wavHeader(2, OUTPUT_RATE, total);
      writeFully(handle, header, 0);
      for (let done = 0; done < total; ) {
        const count = Math.min(OUTPUT_RATE, total - done);
        writeFully(handle, toPcm16(await stretch!.next(count)), header.byteLength + done * 4);
        done += count;
        onProgress(Math.floor((done / total) * 99));
      }
      handle.flush();
    } finally {
      handle.close();
    }
    return { extension: 'wav' };
  }

  const { width, height } = recordingSize({ width: await track.getDisplayWidth(), height: await track.getDisplayHeight() }, null);
  if (!(await canEncodeVideo('avc', { width, height, quality: QUALITY_VERY_HIGH, frameRate: fps })))
    throw new Error('This browser cannot save video of this size. Use the latest Edge or Chrome on this computer.');
  if (stretch) await ensureAac();
  const handle = await openForWriting(target.folder, target.name);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(new WritableStream({ write: ({ data, position }) => writeFully(handle, data, position) }), { chunked: true, chunkSize: 4 * 1024 * 1024 }),
  });
  const video = new VideoSampleSource({ codec: 'avc', quality: QUALITY_VERY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = stretch && new AudioSampleSource({ codec: 'aac', bitrate: 192_000 });
  if (audio) output.addAudioTrack(audio);
  let sent = 0;
  /** Sound up to a moment, so that picture and sound arrive side by side in the file. */
  const soundUntil = async (until: number) => {
    while (sent < Math.min(until, total)) {
      const count = Math.min(OUTPUT_RATE / 4, total - sent);
      const block = await stretch!.next(count);
      const data = new Float32Array(count * 2);
      block.forEach((side, i) => data.set(side, i * count));
      using sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: OUTPUT_RATE, timestamp: sent / OUTPUT_RATE });
      await audio!.add(sample);
      sent += count;
    }
  };
  try {
    await output.start();
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { alpha: false })!;
    let frame = 0;
    let reported = -1;
    for await (const picture of pictures(track, map, frames, fps, retiming.backwards === true, width * height * 4)) {
      if (audio) await soundUntil(Math.round((frame / fps + 0.5) * OUTPUT_RATE));
      if (picture instanceof VideoSample) picture.draw(context, 0, 0, width, height);
      else if (picture) context.drawImage(picture, 0, 0, width, height);
      picture?.close();
      using drawn = new VideoSample(canvas, { timestamp: frame / fps, duration: 1 / fps });
      await video.add(drawn);
      frame++;
      const percent = Math.floor((frame / frames) * 99);
      if (percent > reported) onProgress((reported = percent));
    }
    if (audio) await soundUntil(total);
    await output.finalize();
    handle.flush();
  } finally {
    handle.close();
  }
  return { extension: 'mp4' };
}
