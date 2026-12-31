import { type Face, FACE_PICTURE } from '../../../media-local/src/faces';
import type { FaceLook } from '../../../media-local/src/hide';
import { type FaceMoment, pickFace, type Region, searchEveryFace, searchFaces } from '../../../media-local/src/reframe';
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

interface Pictures {
  size: { width: number; height: number };
  /** Of a video. */
  duration: number;
  /** Shows the picture of this second of the file. */
  seek(second: number): Promise<void>;
  look(region: Region): Promise<Face[]>;
}

/** Opens a file and the face finder, and closes both when `work` is over. Nothing leaves the computer. */
async function withPictures<T>(asset: LocalMediaAsset, signal: AbortSignal, work: (pictures: Pictures) => Promise<T>): Promise<T> {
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
    return await work({
      size,
      duration: video?.duration ?? 0,
      async seek(second) {
        signal.throwIfAborted();
        if (!video) return;
        const wanted = Math.min(second, Math.max(0, video.duration - 0.05));
        if (Math.abs(video.currentTime - wanted) <= 0.001) return;
        const there = when(video, 'seeked', signal);
        video.currentTime = wanted;
        await there;
      },
      look(region) {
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
      },
    });
  } finally {
    signal.removeEventListener('abort', onAbort);
    worker.terminate();
    video?.removeAttribute('src');
    video?.load();
  }
}

/** Where the face is through a clip. Nothing about the face is kept. */
export function findFaces(
  asset: LocalMediaAsset,
  clip: { inPoint: number; seconds: number; speed: number },
  signal: AbortSignal,
  onProgress: (share: number) => void,
): Promise<{ moments: FaceMoment[]; looks: number }> {
  return withPictures(asset, signal, async ({ size, seek, look }) => {
    const looks = asset.kind === 'IMAGE' || clip.speed === 0 ? 1 : Math.min(MOST_LOOKS, Math.max(2, Math.ceil(clip.seconds * LOOKS_PER_SECOND)));
    const moments: FaceMoment[] = [];
    let last: Face | null = null;
    let deep = DEEP_LOOKS;
    for (let i = 0; i < looks; i++) {
      const at = looks === 1 ? 0 : (i * Math.max(0, clip.seconds - 0.05)) / (looks - 1);
      await seek(clip.inPoint + at * clip.speed);
      const faces = await searchFaces(look, size, last, deep > 0 || last !== null);
      const face = pickFace(faces, last);
      if (face) {
        moments.push({ at, face });
        last = face;
      } else if (!last) deep -= 1;
      onProgress((i + 1) / looks);
    }
    return { moments, looks };
  });
}

/** Often enough that a face cannot get far between two looks. */
const COVER_LOOKS_PER_SECOND = 6;
const MOST_COVER_LOOKS = 1200;
/** Looking for small faces takes long, so it is done once a second, and whenever a face was just lost. */
const DEEP_EVERY = 6;
/** Also a little before and after the clip, for transitions and small trims. */
const SPARE_SECONDS = 1;

/** Every face from one second of a file to another, to cover them. */
export function findEveryFace(asset: LocalMediaAsset, from: number, to: number, signal: AbortSignal, onProgress: (share: number) => void): Promise<FaceLook[]> {
  return withPictures(asset, signal, async ({ size, duration, seek, look }) => {
    const still = asset.kind === 'IMAGE';
    const start = still ? 0 : Math.max(0, from - SPARE_SECONDS);
    const end = still ? 0 : Math.max(start, Math.min(to + SPARE_SECONDS, duration));
    const count = still ? 1 : Math.max(2, Math.ceil((end - start) * COVER_LOOKS_PER_SECOND) + 1);
    if (count > MOST_COVER_LOOKS) throw new Error('This clip is too long to look through in one go. Split it into parts of less than three minutes, and cover the faces in each part.');
    const looks: FaceLook[] = [];
    let last: Face[] = [];
    let lost = false;
    for (let i = 0; i < count; i++) {
      const at = count === 1 ? start : start + (i * (end - start)) / (count - 1);
      await seek(at);
      const faces = await searchEveryFace(look, size, last, lost || i % DEEP_EVERY === 0);
      lost = faces.length < last.length;
      last = faces;
      looks.push({ at, faces });
      onProgress((i + 1) / count);
    }
    return looks;
  });
}
