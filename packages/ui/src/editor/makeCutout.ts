import type { ClipCutout } from '@acp/contracts';
import { brightness, CUTOUT_FRAME_BYTES, type CutoutPiece, DARK } from '../../../media-local/src/cutout';
import type { CutoutApi } from './cutoutTypes';
import type { PersonAnswer, PersonAsk } from './person.worker';

export interface CutoutProgress {
  share: number;
  /** From the pace so far. Null until there is one. */
  secondsLeft: number | null;
}
export interface MadeCutout {
  cutout: ClipCutout;
  dark: boolean;
  /** Share of the pictures in which a person was found. */
  found: number;
}

/** Fewer points than this in a picture are specks, not a person. */
const SMALLEST_PERSON = 0.004;

function startFinder(signal: AbortSignal) {
  const worker = new Worker(new URL('./person.worker.ts', import.meta.url), { type: 'module' });
  let waiting: { done: (masks: Uint8Array<ArrayBuffer>) => void; fail: (error: unknown) => void } | null = null;
  const fail = (error: unknown) => {
    waiting?.fail(error);
    waiting = null;
  };
  worker.onmessage = ({ data }: MessageEvent<PersonAnswer>) => {
    if ('error' in data) return fail(new Error(data.error));
    waiting?.done(data.masks);
    waiting = null;
  };
  worker.onerror = () => fail(new Error('The person finder could not be started.'));
  const onAbort = () => fail(signal.reason);
  signal.addEventListener('abort', onAbort);
  return {
    find: (pictures: Uint8Array<ArrayBuffer>, fps: number) =>
      new Promise<Uint8Array<ArrayBuffer>>((done, reject) => {
        waiting = { done, fail: reject };
        worker.postMessage({ id: 0, pictures, fps } satisfies PersonAsk, [pictures.buffer]);
      }),
    close: () => {
      signal.removeEventListener('abort', onAbort);
      worker.terminate();
    },
  };
}

/** Goes through a piece of video once and keeps where the person is, as media of the project. Nothing leaves the computer. */
export async function makeCutout(api: CutoutApi, projectId: string, piece: CutoutPiece, signal: AbortSignal, onProgress: (progress: CutoutProgress) => void): Promise<MadeCutout> {
  const { jobId, frames, fps, startSeconds, seconds } = await api.begin(projectId, piece);
  const finder = startFinder(signal);
  try {
    let done = 0;
    let light = 0;
    let found = 0;
    let begun = 0;
    let atBegin = 0;
    for (;;) {
      signal.throwIfAborted();
      const pictures = await api.next(jobId);
      if (!pictures) break;
      const count = pictures.length / (CUTOUT_FRAME_BYTES * 4);
      light += brightness(pictures) * count;
      const masks = await finder.find(pictures, fps);
      for (let i = 0; i < count; i++) {
        let points = 0;
        for (let at = i * CUTOUT_FRAME_BYTES; at < (i + 1) * CUTOUT_FRAME_BYTES; at++) if (masks[at]! > 127) points += 1;
        if (points >= CUTOUT_FRAME_BYTES * SMALLEST_PERSON) found += 1;
      }
      signal.throwIfAborted();
      await api.write(jobId, masks);
      done += count;
      // The first group also waits for the model to open, so it says nothing about the pace.
      if (!begun) {
        begun = performance.now();
        atBegin = done;
      }
      const pace = done > atBegin ? (performance.now() - begun) / 1000 / (done - atBegin) : null;
      onProgress({ share: Math.min(1, done / frames), secondsLeft: pace === null ? null : Math.max(0, frames - done) * pace });
    }
    if (done === 0) throw new Error('This part of the video could not be read.');
    if (found === 0) throw new Error('No person was found in this clip, so nothing was changed.');
    signal.throwIfAborted();
    const mask = await api.finish(jobId);
    return { cutout: { maskAssetId: mask.id, startSeconds, seconds }, dark: light / done < DARK, found: found / done };
  } catch (error) {
    await api.cancel(jobId).catch(() => undefined);
    throw error;
  } finally {
    finder.close();
  }
}
