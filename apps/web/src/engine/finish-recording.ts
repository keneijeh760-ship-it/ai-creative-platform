import { AudioSample, AudioSampleSink, AudioSampleSource, canEncodeVideo, Mp4OutputFormat, Output, QUALITY_VERY_HIGH, StreamTarget, VideoSample, VideoSampleSink, VideoSampleSource } from 'mediabunny';
import { RECORDING_FPS, recordingSize } from '../../../../packages/media-local/src/recording';
import { toStereo } from './audio-dsp';
import { openMedia, pictureTrack } from './media-file';
import type { Task } from './protocol';
import { ensureAac } from './render';
import { openForWriting, writeFully } from './storage';

/**
 * Same result as `writeFinishedRecording` of the Windows app: a known length, every frame there, sound from the first
 * moment to the last, and the shape that was chosen.
 */
export async function finishRecording({ file, shape, sound, target }: Extract<Task, { type: 'recording' }>, onProgress: (percent: number) => void): Promise<void> {
  using input = openMedia(file);
  const picture = await pictureTrack(input);
  if (!picture) throw new Error('The recording has no picture.');
  const speech = await input.getPrimaryAudioTrack();
  const firstPicture = await picture.getFirstTimestamp();
  const start = Math.min(firstPicture, speech ? await speech.getFirstTimestamp() : Infinity);
  const frames = Math.max(1, Math.round(((await input.computeDuration()) - start) * RECORDING_FPS));
  const source = { width: await picture.getDisplayWidth(), height: await picture.getDisplayHeight() };
  const { width, height } = recordingSize(source, shape);
  if (!(await canEncodeVideo('avc', { width, height, quality: QUALITY_VERY_HIGH, frameRate: RECORDING_FPS })))
    throw new Error('This browser cannot save video of this size. Use the latest Edge or Chrome on this computer.');

  const track = sound ? speech : null;
  const rate = track ? await track.getSampleRate() : 0;
  const channels = track && (await track.getNumberOfChannels()) === 1 ? 1 : 2;
  if (track) await ensureAac();
  const handle = await openForWriting(target.folder, target.name);
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(new WritableStream({ write: ({ data, position }) => writeFully(handle, data, position) }), { chunked: true, chunkSize: 4 * 1024 * 1024 }),
  });
  const video = new VideoSampleSource({ codec: 'avc', quality: QUALITY_VERY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: RECORDING_FPS });
  const audio = track && new AudioSampleSource({ codec: 'aac', bitrate: 192_000 });
  if (audio) output.addAudioTrack(audio);

  const total = Math.round((frames / RECORDING_FPS) * rate);
  let sent = 0;
  const send = async (planes: Float32Array[], from: number) => {
    const count = Math.min(planes[0]!.length - from, total - sent);
    if (count <= 0) return;
    const data = new Float32Array(count * channels);
    planes.slice(0, channels).forEach((plane, i) => data.set(plane.subarray(from, from + count), i * count));
    using sample = new AudioSample({ data, format: 'f32-planar', numberOfChannels: channels, sampleRate: rate, timestamp: sent / rate });
    await audio!.add(sample);
    sent += count;
  };
  const silence = async (until: number) => {
    while (sent < Math.min(until, total)) await send([0, 1].map(() => new Float32Array(Math.min(rate, until - sent))), 0);
  };
  const blocks = track && new AudioSampleSink(track).samples();
  let ended = !blocks;
  /** Sound up to a moment, so that picture and sound arrive side by side in the file. */
  const soundUntil = async (until: number) => {
    while (!ended && sent < Math.min(until, total)) {
      const next = await blocks!.next();
      if (next.done) {
        ended = true;
        break;
      }
      using sample = next.value;
      const planes = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
        const data = new Float32Array(sample.numberOfFrames);
        sample.copyTo(data, { planeIndex, format: 'f32-planar' });
        return data;
      });
      const at = Math.round((sample.timestamp - start) * rate);
      // A sample or two of rounding is not a gap.
      if (at > sent + 2) await silence(at);
      await send(channels === 1 ? planes : toStereo(planes), Math.max(0, sent - at > 2 ? sent - at : 0));
    }
  };

  try {
    await output.start();
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { alpha: false })!;
    const times = Array.from({ length: frames }, (_, i) => Math.max(firstPicture, start + i / RECORDING_FPS) + 0.001);
    let frame = 0;
    let reported = -1;
    for await (const sample of new VideoSampleSink(picture).samplesAtTimestamps(times)) {
      if (track && frame % 15 === 0) await soundUntil(Math.round((frame / RECORDING_FPS + 0.5) * rate));
      if (sample) {
        // A window can change size while it is recorded, so every picture is fitted, not only the first one.
        const [w, h] = [sample.displayWidth, sample.displayHeight];
        const zoom = shape ? Math.max(width / w, height / h) : Math.min(width / w, height / h);
        context.fillRect(0, 0, width, height);
        sample.draw(context, (width - w * zoom) / 2, (height - h * zoom) / 2, w * zoom, h * zoom);
        sample.close();
      }
      using drawn = new VideoSample(canvas, { timestamp: frame / RECORDING_FPS, duration: 1 / RECORDING_FPS });
      await video.add(drawn);
      frame++;
      const percent = Math.floor((frame / frames) * 99);
      if (percent > reported) onProgress((reported = percent));
    }
    if (track) {
      await soundUntil(total);
      await silence(total);
    }
    await output.finalize();
    handle.flush();
  } finally {
    await blocks?.return();
    handle.close();
  }
}
