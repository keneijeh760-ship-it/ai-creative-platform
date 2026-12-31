/** Only what ClipAide uses. */
export interface PersonMasks {
  /** One picture for each kind of thing. The first says how sure the model is that a point is background, 0 to 1. */
  confidenceMasks?: { getAsFloat32Array(): Float32Array }[];
}
export declare class ImageSegmenter {
  static createFromOptions(
    files: { wasmLoaderPath: string; wasmBinaryPath: string },
    options: { baseOptions: { modelAssetPath: string; delegate: 'GPU' | 'CPU' }; runningMode: 'VIDEO'; outputConfidenceMasks: boolean; outputCategoryMask: boolean },
  ): Promise<ImageSegmenter>;
  /** The result is only there while `done` runs. */
  segmentForVideo(picture: ImageData, milliseconds: number, done: (result: PersonMasks) => void): void;
  close(): void;
}
