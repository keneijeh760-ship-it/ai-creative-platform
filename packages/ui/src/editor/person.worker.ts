import { ImageSegmenter } from '../../../media-local/models/person/vision_bundle.mjs';
import { cleanMask, CUTOUT_FRAME_BYTES, CUTOUT_SIZE } from '../../../media-local/src/cutout';
import { hasGraphicsChip } from './graphicsChip';

export type PersonAsk = { id: number; pictures: Uint8Array<ArrayBuffer>; fps: number };
export type PersonAnswer = { id: number; masks: Uint8Array<ArrayBuffer> } | { id: number; error: string };

const scope = self as unknown as { onmessage: ((event: MessageEvent<PersonAsk>) => void) | null; postMessage(answer: PersonAnswer, transfer?: Transferable[]): void };
let model: Promise<ImageSegmenter> | null = null;
let shown = 0;

/** Everything comes from the app itself. */
function load(): Promise<ImageSegmenter> {
  const files = {
    wasmLoaderPath: new URL('../../../media-local/models/person/vision_wasm_module_internal.js', import.meta.url).href,
    wasmBinaryPath: new URL('../../../media-local/models/person/vision_wasm_module_internal.wasm', import.meta.url).href,
  };
  const modelAssetPath = new URL('../../../media-local/models/person/selfie_multiclass_256x256.tflite', import.meta.url).href;
  const open = (delegate: 'GPU' | 'CPU') => ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath, delegate }, runningMode: 'VIDEO', outputConfidenceMasks: true, outputCategoryMask: false });
  return hasGraphicsChip() ? open('GPU').catch(() => open('CPU')) : open('CPU');
}

/** Apart from the window, so that the editor keeps working meanwhile. */
scope.onmessage = async ({ data: { id, pictures, fps } }) => {
  try {
    const person = await (model ??= load());
    const count = pictures.length / (CUTOUT_FRAME_BYTES * 4);
    const masks = new Uint8Array(count * CUTOUT_FRAME_BYTES);
    for (let i = 0; i < count; i++) {
      const picture = new ImageData(new Uint8ClampedArray(pictures.buffer, pictures.byteOffset + i * CUTOUT_FRAME_BYTES * 4, CUTOUT_FRAME_BYTES * 4), CUTOUT_SIZE, CUTOUT_SIZE);
      let found = false;
      person.segmentForVideo(picture, Math.round((++shown * 1000) / fps), ({ confidenceMasks }) => {
        const background = confidenceMasks?.[0]?.getAsFloat32Array();
        if (background?.length !== CUTOUT_FRAME_BYTES) return;
        cleanMask(background, masks, i * CUTOUT_FRAME_BYTES);
        found = true;
      });
      if (!found) throw new Error('The person finder gave no answer.');
    }
    scope.postMessage({ id, masks }, [masks.buffer]);
  } catch (error) {
    model = null;
    scope.postMessage({ id, error: error instanceof Error ? error.message : 'The person finder stopped.' });
  }
};
