import { findSceneCuts, LOOK } from '../../../media-local/src/scene-cuts';
import type { LocalMediaAsset } from '../platform';
import { when } from './findFaces';

/** Four times a second. A shot shorter than that can be missed. */
const LOOKS_PER_SECOND = 4;

/**
 * Where new shots begin in a clip, in frames of the timeline from its start. It sees the same frames as the preview, so a
 * split lands exactly on the cut. Nothing leaves the computer.
 */
export async function findCuts(asset: LocalMediaAsset, clip: { inPoint: number; seconds: number; speed: number }, fps: number, signal: AbortSignal, onProgress: (share: number) => void): Promise<number[]> {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, LOOK);
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.imageSmoothingQuality = 'high';
  const video = Object.assign(document.createElement('video'), { crossOrigin: 'anonymous', muted: true, preload: 'auto', playsInline: true });
  try {
    const ready = when(video, 'loadeddata', signal);
    video.src = asset.previewUrl;
    await ready;
    const look = async (frame: number) => {
      signal.throwIfAborted();
      // A hair past the frame boundary, the same as the preview.
      const wanted = Math.min(clip.inPoint + (frame / fps) * clip.speed + 0.001, Math.max(0, video.duration - 0.02));
      if (Math.abs(video.currentTime - wanted) > 0.0005) {
        const there = when(video, 'seeked', signal);
        video.currentTime = wanted;
        await there;
      }
      pen.drawImage(video, 0, 0, LOOK.width, LOOK.height);
      const { data } = pen.getImageData(0, 0, LOOK.width, LOOK.height);
      return data.filter((_, i) => i % 4 !== 3);
    };
    return await findSceneCuts(Math.max(1, Math.round(clip.seconds * fps)), Math.max(1, Math.round(fps / LOOKS_PER_SECOND)), look, onProgress);
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}
