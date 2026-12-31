import { type InputVideoTrack, Mp4OutputFormat, Output, QUALITY_VERY_HIGH, StreamTarget, type VideoSample, VideoSampleSink, VideoSample as Sample, VideoSampleSource } from 'mediabunny';
import { CUTOUT_FRAME_BYTES, CUTOUT_GROUP, CUTOUT_SIZE, type CutoutPlan } from '../../../../packages/media-local/src/cutout';
import { openMedia, pictureTrack } from './media-file';
import { openForWriting, type SyncFile, writeFully } from './storage';

export type CutoutAsk = { id: number } & ({ type: 'open'; file: File; plan: CutoutPlan; target: { folder: string; name: string } } | { type: 'next' } | { type: 'write'; masks: Uint8Array<ArrayBuffer> } | { type: 'finish' });
export type CutoutAnswer = { id: number; result: Uint8Array<ArrayBuffer> | null } | { id: number; error: { name: string; message: string } };

let work: {
  plan: CutoutPlan;
  pictures: AsyncGenerator<VideoSample | null>;
  input: ReturnType<typeof openMedia>;
  handle: SyncFile;
  output: Output;
  masks: VideoSampleSource;
  read: number;
  written: number;
} | null = null;
const small = new OffscreenCanvas(CUTOUT_SIZE, CUTOUT_SIZE).getContext('2d', { alpha: false, willReadFrequently: true })!;
const grey = new OffscreenCanvas(CUTOUT_SIZE, CUTOUT_SIZE).getContext('2d', { alpha: false })!;
small.imageSmoothingQuality = 'high';

function moments(track: InputVideoTrack, first: number, { frames, startSeconds, fps }: CutoutPlan): AsyncGenerator<VideoSample | null> {
  return new VideoSampleSink(track).samplesAtTimestamps(Array.from({ length: frames }, (_, i) => Math.max(first, startSeconds + i / fps) + 0.002));
}

/** The same steps as `CutoutJob` of the Windows app. */
async function answer(ask: CutoutAsk): Promise<Uint8Array<ArrayBuffer> | null> {
  if (ask.type === 'open') {
    const input = openMedia(ask.file);
    const track = await pictureTrack(input);
    if (!track) throw new Error('A person can only be cut out of a video.');
    const handle = await openForWriting(ask.target.folder, ask.target.name);
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: new StreamTarget(new WritableStream({ write: ({ data, position }) => writeFully(handle, data, position) }), { chunked: true, chunkSize: 1024 * 1024 }),
    });
    const masks = new VideoSampleSource({ codec: 'avc', quality: QUALITY_VERY_HIGH, keyFrameInterval: 1 });
    output.addVideoTrack(masks, { frameRate: ask.plan.fps });
    await output.start();
    work = { plan: ask.plan, pictures: moments(track, await track.getFirstTimestamp(), ask.plan), input, handle, output, masks, read: 0, written: 0 };
    return null;
  }
  if (!work) throw new Error('That cut-out was stopped. Start it again.');
  const { plan } = work;
  if (ask.type === 'next') {
    const count = Math.min(CUTOUT_GROUP, plan.frames - work.read);
    if (count <= 0) return null;
    const group = new Uint8Array(count * CUTOUT_FRAME_BYTES * 4);
    for (let i = 0; i < count; i++) {
      const sample = (await work.pictures.next()).value;
      // Without a picture the last one stays, as in the preview.
      if (sample) {
        sample.draw(small, 0, 0, CUTOUT_SIZE, CUTOUT_SIZE);
        sample.close();
      }
      group.set(small.getImageData(0, 0, CUTOUT_SIZE, CUTOUT_SIZE).data, i * CUTOUT_FRAME_BYTES * 4);
    }
    work.read += count;
    return group;
  }
  if (ask.type === 'write') {
    const count = ask.masks.byteLength / CUTOUT_FRAME_BYTES;
    if (!Number.isInteger(count) || work.written + count > work.read) throw new Error('These masks do not belong to the pictures that were given out.');
    const picture = grey.createImageData(CUTOUT_SIZE, CUTOUT_SIZE);
    for (let i = 0; i < count; i++) {
      for (let p = 0; p < CUTOUT_FRAME_BYTES; p++) picture.data.fill(ask.masks[i * CUTOUT_FRAME_BYTES + p]!, p * 4, p * 4 + 3).fill(255, p * 4 + 3, p * 4 + 4);
      grey.putImageData(picture, 0, 0);
      using sample = new Sample(grey.canvas, { timestamp: work.written / plan.fps, duration: 1 / plan.fps });
      await work.masks.add(sample);
      work.written += 1;
    }
    return null;
  }
  if (work.written !== plan.frames) throw new Error('The cut-out is not complete.');
  await work.output.finalize();
  work.handle.flush();
  work.handle.close();
  await work.pictures.return(undefined);
  work.input.dispose();
  work = null;
  return null;
}

self.onmessage = async ({ data }: MessageEvent<CutoutAsk>) => {
  try {
    const result = await answer(data);
    self.postMessage({ id: data.id, result } satisfies CutoutAnswer, { transfer: result ? [result.buffer] : [] });
  } catch (error) {
    const { name, message } = error instanceof Error ? error : new Error(String(error));
    self.postMessage({ id: data.id, error: { name, message } } satisfies CutoutAnswer);
  }
};
