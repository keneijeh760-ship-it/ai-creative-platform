import { type Face, FACE_PICTURE } from '../../../media-local/src/faces';
import { type FaceMoment, pickFace, type Region, searchFaces } from '../../../media-local/src/reframe';
import type { LocalMediaAsset } from '../platform';
import type { FaceAnswer } from './faces.worker';

/** Twice a second is enough to follow somebody who walks. Long clips are looked at less often. */
const LOOKS_PER_SECOND = 2;
const MOST_LOOKS = 90;
/** Looking for small faces takes long, so it stops after a few pictures without any. */
const DEEP_LOOKS = 4;
const OPEN_TIMEOUT_MS = 15_000;

function when(target: HTMLElement, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const over = AbortSignal.any([signal, AbortSignal.timeout(OPEN_TIMEOUT_MS)]);
    const fail = () => reject(signal.aborted ? signal.reason : new Error('This file could not be read.'));
    target.addEventListener(event, () => resolve(), { once: true, signal: over });
    target.addEventListener('error', fail, { once: true, signal: over });
    over.addEventListener('abort', fail, { once: true });
  });
}

/** Where the face is through a clip. Nothing leaves the computer and nothing about the face is kept. */
export async function findFaces(
  asset: LocalMediaAsset,
  clip: { inPoint: number; seconds: number; speed: number },
  signal: AbortSignal,
  onProgress: (share: number) => void,
): Promise<{ moments: FaceMoment[]; looks: number }> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FACE_PICTURE;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const worker = new Worker(new URL('./faces.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<number, { resolve: (faces: Face[]) => void; reject: (error: unknown) => void }>();
  const stop = (error: unknown) => {
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
  };
  worker.onmessage = ({ data }: MessageEvent<FaceAnswer>) => {
    const ask = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) ask?.reject(new Error(data.error));
    else ask?.resolve(data.faces);
  };
  worker.onerror = () => stop(new Error('The face finder could not be started.'));
  const onAbort = () => stop(signal.reason);
  signal.addEventListener('abort', onAbort);
  const video = asset.kind === 'IMAGE' ? null : document.createElement('video');
  try {
    let picture: HTMLVideoElement | HTMLImageElement;
    let size: { width: number; height: number };
    if (video) {
      Object.assign(video, { crossOrigin: 'anonymous', muted: true, preload: 'auto', playsInline: true });
      const ready = when(video, 'loadeddata', signal);
      video.src = asset.previewUrl;
      await ready;
      picture = video;
      size = { width: video.videoWidth, height: video.videoHeight };
    } else {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      const ready = when(image, 'load', signal);
      image.src = asset.previewUrl;
      await ready;
      picture = image;
      size = { width: image.naturalWidth, height: image.naturalHeight };
    }
    let asked = 0;
    const look = (region: Region): Promise<Face[]> => {
      signal.throwIfAborted();
      pen.fillStyle = '#000';
      pen.fillRect(0, 0, FACE_PICTURE, FACE_PICTURE);
      const zoom = FACE_PICTURE / region.size;
      pen.drawImage(picture, -region.x * zoom, -region.y * zoom, size.width * zoom, size.height * zoom);
      const { data } = pen.getImageData(0, 0, FACE_PICTURE, FACE_PICTURE);
      return new Promise((resolve, reject) => {
        waiting.set(++asked, { resolve, reject });
        worker.postMessage({ id: asked, pixels: data });
      });
    };
    const looks = !video || clip.speed === 0 ? 1 : Math.min(MOST_LOOKS, Math.max(2, Math.ceil(clip.seconds * LOOKS_PER_SECOND)));
    const moments: FaceMoment[] = [];
    let last: Face | null = null;
    let deep = DEEP_LOOKS;
    for (let i = 0; i < looks; i++) {
      signal.throwIfAborted();
      const at = looks === 1 ? 0 : (i * Math.max(0, clip.seconds - 0.05)) / (looks - 1);
      if (video) {
        const wanted = Math.min(clip.inPoint + at * clip.speed, Math.max(0, video.duration - 0.05));
        if (Math.abs(video.currentTime - wanted) > 0.001) {
          const there = when(video, 'seeked', signal);
          video.currentTime = wanted;
          await there;
        }
      }
      const faces = await searchFaces(look, size, last, deep > 0 || last !== null);
      const face = pickFace(faces, last);
      if (face) {
        moments.push({ at, face });
        last = face;
      } else if (!last) deep -= 1;
      onProgress((i + 1) / looks);
    }
    return { moments, looks };
  } finally {
    signal.removeEventListener('abort', onAbort);
    worker.terminate();
    video?.removeAttribute('src');
    video?.load();
  }
}
