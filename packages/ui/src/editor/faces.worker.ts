import { type Face, type FaceFinder, FACE_PICTURE, faceFinder } from '../../../media-local/src/faces';

export type FaceRequest = { id: number; pixels: Uint8ClampedArray };
export type FaceAnswer = { id: number; faces: Face[] } | { id: number; error: string };

const scope = self as unknown as { onmessage: ((event: MessageEvent<FaceRequest>) => void) | null; postMessage(answer: FaceAnswer): void };
let finder: Promise<FaceFinder> | null = null;

async function load(): Promise<FaceFinder> {
  const file = await fetch(new URL('../../../media-local/models/blaze_face_short_range.tflite', import.meta.url));
  if (!file.ok) throw new Error('The face finder could not be opened.');
  return faceFinder(await file.arrayBuffer());
}

/** Apart from the window, so that looking for faces never makes the editor stutter. */
scope.onmessage = async ({ data: { id, pixels } }) => {
  try {
    finder ??= load();
    scope.postMessage({ id, faces: (await finder).find(pixels, { width: FACE_PICTURE, height: FACE_PICTURE }) });
  } catch (error) {
    finder = null;
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'The face finder stopped.' });
  }
};
