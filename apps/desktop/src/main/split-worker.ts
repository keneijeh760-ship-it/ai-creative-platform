import { closeSync, openSync, readFileSync, readSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parentPort, workerData } from 'node:worker_threads';
import { type NetworkRunner, openNetworks, SPLIT_RATE, Splitter, type SplitPart } from '../../../../packages/media-local/src/split';

export interface SplitWork {
  /** Has the program that runs the networks. */
  program: string;
  /** Has the networks. */
  models: string;
  from: string;
  to: string;
  keep: SplitPart;
}

/** A thread of its own, because this keeps one processor busy for minutes. */
async function work({ program, models, from, to, keep }: SplitWork): Promise<void> {
  const runner = (await import(pathToFileURL(join(program, 'ort.wasm.bundle.min.mjs')).href)) as unknown as NetworkRunner;
  const networks = await openNetworks(runner, {
    ...{ program: readFileSync(join(program, 'ort-wasm-simd-threaded.wasm')) },
    ...{ voice: readFileSync(join(models, 'voice.onnx')), music: readFileSync(join(models, 'music.onnx')) },
  });
  const splitter = new Splitter(2, keep, networks);
  const [input, output] = [openSync(from, 'r'), openSync(to, 'w')];
  const write = (sound: Float32Array[]) => {
    const all = new Float32Array(sound[0]!.length * 2);
    sound.forEach((channel, c) => channel.forEach((value, i) => (all[2 * i + c] = value)));
    if (all.length > 0) writeSync(output, new Uint8Array(all.buffer));
  };
  try {
    const block = new Float32Array(2 * SPLIT_RATE);
    for (;;) {
      const frames = Math.floor(readSync(input, new Uint8Array(block.buffer), 0, block.byteLength, null) / 8);
      if (frames === 0) break;
      write(await splitter.process([0, 1].map((c) => Float32Array.from({ length: frames }, (_, i) => block[2 * i + c]!))));
    }
    write(await splitter.flush());
  } finally {
    closeSync(input);
    closeSync(output);
  }
}

work(workerData as SplitWork).then(
  () => parentPort!.postMessage({ done: true }),
  (error: unknown) => parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error) }),
);
