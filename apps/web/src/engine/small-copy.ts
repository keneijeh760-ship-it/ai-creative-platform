import { Conversion, Mp4OutputFormat, Output, QUALITY_MEDIUM, StreamTarget } from 'mediabunny';
import { openMedia, pictureTrack } from './media-file';
import type { Task } from './protocol';
import { ensureAac } from './render';
import { openForWriting, writeFully } from './storage';

/** Same moments and sound as the original with a smaller picture, and many places to jump to. Only the preview plays it. */
export async function writeSmall({ file, edge, target }: Extract<Task, { type: 'shrink' }>): Promise<void> {
  using input = openMedia(file);
  const track = await pictureTrack(input);
  if (!track) throw new Error('This file has no picture.');
  const [width, height] = [await track.getDisplayWidth(), await track.getDisplayHeight()];
  const zoom = Math.min(1, edge / Math.max(width, height));
  const even = (side: number) => Math.max(2, Math.round((side * zoom) / 2) * 2);
  await ensureAac();
  const handle = await openForWriting(target.folder, target.name);
  try {
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: false }),
      target: new StreamTarget(new WritableStream({ write: ({ data, position }) => writeFully(handle, data, position) }), { chunked: true, chunkSize: 4 * 1024 * 1024 }),
    });
    const conversion = await Conversion.init({
      input,
      output,
      tracks: 'primary',
      video: { width: even(width), height: even(height), fit: 'fill', codec: 'avc', quality: QUALITY_MEDIUM, keyFrameInterval: 0.5, allowTransformationMetadata: false },
      showWarnings: false,
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some((used) => used.isVideoTrack())) throw new Error('This browser cannot make a smaller copy of this video.');
    await conversion.execute();
    handle.flush();
  } finally {
    handle.close();
  }
}
