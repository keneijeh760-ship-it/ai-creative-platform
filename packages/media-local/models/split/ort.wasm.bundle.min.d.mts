export class Tensor {
  constructor(type: 'float32', data: Float32Array, dims: readonly number[]);
  readonly data: unknown;
}
export interface InferenceSession {
  readonly inputNames: readonly string[];
  readonly outputNames: readonly string[];
  run(inputs: Record<string, Tensor>): Promise<Record<string, Tensor>>;
}
export const InferenceSession: { create(model: Uint8Array, options?: { executionProviders?: string[] }): Promise<InferenceSession> };
export const env: { wasm: { numThreads: number; wasmBinary?: ArrayBuffer | Uint8Array } };
