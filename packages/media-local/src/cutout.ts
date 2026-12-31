/** Where the mask of a clip is, and which seconds of the source it covers. The stored format is in the contracts. */
export interface ClipCutout {
  maskAssetId: string;
  startSeconds: number;
  seconds: number;
}

/** The model sees and answers with squares of this size, whatever the shape of the video. */
export const CUTOUT_SIZE = 256;
export const CUTOUT_FRAME_BYTES = CUTOUT_SIZE * CUTOUT_SIZE;
/** Pictures that go to the model in one step. */
export const CUTOUT_GROUP = 15;
/** More than this looks the same and takes twice as long. */
const MOST_FPS = 30;

export interface CutoutPiece {
  assetId: string;
  startSeconds: number;
  seconds: number;
}

/** The cut-out that is really drawn. A clip that fills its track has nothing below it to show. */
export function cutoutOf(effects: { cutout?: ClipCutout | undefined; layout?: object | undefined } | null | undefined): ClipCutout | null {
  return (effects?.layout && effects.cutout) || null;
}

/** Reads the stored brightness itself. Left to FFmpeg, the range is sometimes stretched twice, which hardens soft edges. */
export const MASK_VALUES = "extractplanes=y,lut=y='clip((val-16)*255/219,0,255)'";

/** Where to look in the mask. Before and after it, the nearest frame stays. */
export function maskSecond({ startSeconds, seconds }: ClipCutout, sourceSecond: number): number {
  return Math.min(Math.max(0, seconds - 0.001), Math.max(0, sourceSecond - startSeconds));
}

/** Whether the part of the source that the clip shows now has a mask. A longer clip needs a new one. */
export function maskCovers({ startSeconds, seconds }: ClipCutout, from: number, to: number): boolean {
  return from >= startSeconds - 0.05 && to <= startSeconds + seconds + 0.05;
}

/** A mask has a frame for each frame of the source, up to 30 a second. */
export function maskRate(sourceFps: number | null): number {
  let fps = sourceFps && Number.isFinite(sourceFps) && sourceFps > 0 ? sourceFps : MOST_FPS;
  while (fps > MOST_FPS + 0.5) fps /= 2;
  return Math.max(1, fps);
}

export const maskFrames = (seconds: number, fps: number): number => Math.max(1, Math.ceil(seconds * fps - 0.01));

/** Turns what the model thinks is background, 0 to 1, into the mask. Doubt on either side goes, or a faint veil of the room stays. */
export function cleanMask(background: Float32Array, to: Uint8Array, at = 0): void {
  for (let i = 0; i < background.length; i++) {
    const person = (1 - background[i]!) * 255;
    to[at + i] = Math.min(255, Math.max(0, Math.round(((person - 64) * 255) / 143)));
  }
}

/** 0 to 1, of a group of pictures. */
export function brightness(rgba: Uint8Array): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i + 2 < rgba.length; i += 4 * 97, count++) sum += 0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!;
  return count > 0 ? sum / count / 255 : 0;
}
/** Below this the trial cut off arms and hair. */
export const DARK = 0.2;

/** In words, from the pace so far. */
export function timeLeft(seconds: number): string {
  if (seconds < 50) return 'less than a minute left';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `about ${Math.max(1, minutes)} minute${minutes > 1 ? 's' : ''} left`;
  const hours = Math.round(minutes / 30) / 2;
  return `about ${hours} hour${hours === 1 ? '' : 's'} left`;
}

/** "30" or "30000/1001". */
export function readRate(text: string | null | undefined): number | null {
  const [over, under = 1] = (text ?? '').split('/').map(Number);
  const rate = over! / under;
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

export interface CutoutPlan {
  startSeconds: number;
  seconds: number;
  fps: number;
  frames: number;
}

/** The stretch that gets a mask. It starts on a frame of the source, so that mask and picture change at the same moment. */
export function planCutout({ startSeconds, seconds }: Pick<CutoutPiece, 'startSeconds' | 'seconds'>, source: { frameRate: string | null; durationSeconds: number | null }): CutoutPlan {
  const fps = maskRate(readRate(source.frameRate));
  const start = Math.max(0, Math.floor(startSeconds * fps + 0.01) / fps);
  const end = Math.min(startSeconds + seconds, source.durationSeconds ?? Infinity);
  if (!(end > start)) throw new Error('This part of the video is too short to cut a person out.');
  return { startSeconds: start, seconds: end - start, fps, frames: maskFrames(end - start, fps) };
}

export const cutoutName = (fileName: string): string => `${fileName.replace(/\.[^.]+$/, '').slice(0, 80)} (person).mp4`;
