import { gifFrameAt, gifTiming } from '../../../media-local/src/gif';

/** Reads the frames of a moving GIF by the time of its clip. An `<img>` would play it by the clock on the wall. */
export interface GifPlayer {
  /** The picture stays usable until the next call. */
  at: (frame: number, fps: number) => Promise<VideoFrame>;
  close: () => void;
}

/** Null for any ordinary picture, which includes a GIF with one frame. The browser may store a file without its extension. */
export async function openGif(file: Blob): Promise<GifPlayer | null> {
  if ((await file.slice(0, 4).text()) !== 'GIF8') return null;
  const data = await file.arrayBuffer();
  const timing = gifTiming(new Uint8Array(data));
  if (timing.delays.length < 2) return null;
  if (typeof ImageDecoder === 'undefined') throw new Error('This browser cannot play moving GIFs. Use the latest Edge, Chrome or Firefox, or convert it to MP4.');
  const decoder = new ImageDecoder({ data, type: 'image/gif', preferAnimation: true });
  // `completed` alone can come before the number of frames is known.
  await decoder.tracks.ready;
  await decoder.completed;
  const last = (decoder.tracks.selectedTrack?.frameCount ?? 1) - 1;
  let shown: { index: number; picture: VideoFrame } | null = null;
  return {
    async at(frame, fps) {
      const index = Math.min(last, gifFrameAt(timing, frame, fps));
      if (shown?.index === index) return shown.picture;
      const { image } = await decoder.decode({ frameIndex: index });
      shown?.picture.close();
      shown = { index, picture: image };
      return image;
    },
    close() {
      shown?.picture.close();
      shown = null;
      decoder.close();
    },
  };
}
