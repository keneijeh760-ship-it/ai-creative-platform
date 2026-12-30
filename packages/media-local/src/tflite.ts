/**
 * Runs a small picture model on this computer, in plain code: no engine to ship and nothing to allow in the security
 * rules. It knows only the few operations that the models in `models/` use, and refuses a file with any other.
 */

/** Reads the FlatBuffers layout of a .tflite file. Positions are absolute, 0 means that a field is absent. */
class Table {
  constructor(
    private readonly data: DataView,
    private readonly at: number,
  ) {}
  private field(index: number): number {
    const layout = this.at - this.data.getInt32(this.at, true);
    const offset = 4 + index * 2 < this.data.getUint16(layout, true) ? this.data.getUint16(layout + 4 + index * 2, true) : 0;
    return offset && this.at + offset;
  }
  private follow(position: number): number {
    return position + this.data.getUint32(position, true);
  }
  int(index: number, bytes: 1 | 4 = 4): number {
    const at = this.field(index);
    return at === 0 ? 0 : bytes === 1 ? this.data.getInt8(at) : this.data.getInt32(at, true);
  }
  table(index: number): Table | null {
    const at = this.field(index);
    return at === 0 ? null : new Table(this.data, this.follow(at));
  }
  tables(index: number): Table[] {
    const at = this.field(index);
    if (at === 0) return [];
    const start = this.follow(at);
    return Array.from({ length: this.data.getUint32(start, true) }, (_, i) => new Table(this.data, this.follow(start + 4 + i * 4)));
  }
  ints(index: number): number[] {
    const at = this.field(index);
    if (at === 0) return [];
    const start = this.follow(at);
    return Array.from({ length: this.data.getUint32(start, true) }, (_, i) => this.data.getInt32(start + 4 + i * 4, true));
  }
  bytes(index: number): DataView | null {
    const at = this.field(index);
    if (at === 0) return null;
    const start = this.follow(at);
    return new DataView(this.data.buffer, this.data.byteOffset + start + 4, this.data.getUint32(start, true));
  }
}

const FLOAT32 = 0;
const FLOAT16 = 1;
const INT32 = 2;
const OP = { ADD: 0, CONCAT: 2, CONV: 3, DEPTHWISE: 4, DEQUANTIZE: 6, MAX_POOL: 17, RELU: 19, RESHAPE: 22, PAD: 34 } as const;

function halfToFloat(half: number): number {
  const sign = half & 0x8000 ? -1 : 1;
  const exponent = (half >> 10) & 31;
  const fraction = half & 1023;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

interface Step {
  op: number;
  inputs: number[];
  output: number;
  same: boolean;
  strideX: number;
  strideY: number;
  filterX: number;
  filterY: number;
  relu: boolean;
}

export interface PictureModel {
  /** Height, width, channels. */
  input: readonly number[];
  run(input: Float32Array): Float32Array[];
}

const product = (shape: readonly number[]): number => shape.reduce((all, size) => all * size, 1);
/** Empty pixels before the picture, and the size after, for one direction. */
function fit(size: number, filter: number, stride: number, same: boolean): { before: number; out: number } {
  if (!same) return { before: 0, out: Math.floor((size - filter) / stride) + 1 };
  const out = Math.ceil(size / stride);
  return { before: Math.floor(Math.max(0, (out - 1) * stride + filter - size) / 2), out };
}

export function readPictureModel(file: ArrayBuffer): PictureModel {
  const data = new DataView(file);
  if (file.byteLength < 8 || data.getUint32(4, true) !== 0x334c4654) throw new Error('This is not a TensorFlow Lite file.');
  const model = new Table(data, data.getUint32(0, true));
  const codes = model.tables(1).map((code) => Math.max(code.int(0, 1), code.int(3)));
  const buffers = model.tables(4);
  const graph = model.tables(2)[0]!;
  const tensors = graph.tables(0).map((tensor) => ({ shape: tensor.ints(0), type: tensor.int(1, 1), raw: buffers[tensor.int(2)]?.bytes(0) ?? null }));

  const constants = new Map<number, Float32Array>();
  tensors.forEach(({ shape, type, raw }, i) => {
    if (!raw || raw.byteLength === 0) return;
    const count = product(shape);
    if (type === FLOAT32) constants.set(i, Float32Array.from({ length: count }, (_, n) => raw.getFloat32(n * 4, true)));
    else if (type === FLOAT16) constants.set(i, Float32Array.from({ length: count }, (_, n) => halfToFloat(raw.getUint16(n * 2, true))));
    else if (type === INT32) constants.set(i, Float32Array.from({ length: count }, (_, n) => raw.getInt32(n * 4, true)));
  });

  const steps: Step[] = [];
  for (const operator of graph.tables(3)) {
    const op = codes[operator.int(0)]!;
    const inputs = operator.ints(1);
    const output = operator.ints(2)[0]!;
    if (op === OP.DEQUANTIZE) {
      // Weights are stored in 16 bits. They were made larger above.
      constants.set(output, constants.get(inputs[0]!)!);
      continue;
    }
    if (!(Object.values(OP) as number[]).includes(op)) throw new Error(`This model needs an operation that is not supported (${op}).`);
    const options = operator.table(4);
    const activation = options?.int({ [OP.ADD]: 0, [OP.CONCAT]: 1, [OP.CONV]: 3, [OP.DEPTHWISE]: 4, [OP.MAX_POOL]: 5 }[op as 0] ?? 99, 1) ?? 0;
    if (activation > 1) throw new Error('This model needs an activation that is not supported.');
    const places = op === OP.CONV || op === OP.DEPTHWISE || op === OP.MAX_POOL;
    const weights = tensors[inputs[1]!]?.shape;
    steps.push({
      op, inputs, output,
      same: places ? options!.int(0, 1) === 0 : false,
      strideX: places ? options!.int(1) : 1,
      strideY: places ? options!.int(2) : 1,
      filterX: op === OP.MAX_POOL ? options!.int(3) : (weights?.[2] ?? 1),
      filterY: op === OP.MAX_POOL ? options!.int(4) : (weights?.[1] ?? 1),
      relu: op === OP.RELU || activation === 1,
    });
  }

  const [entry] = graph.ints(1);
  const shapeOf = (i: number) => tensors[i]!.shape;
  return {
    input: shapeOf(entry!).slice(1),
    run(input) {
      const values = new Map(constants);
      values.set(entry!, input);
      for (const step of steps) {
        const out = new Float32Array(product(shapeOf(step.output)));
        const a = values.get(step.inputs[0]!)!;
        const from = shapeOf(step.inputs[0]!);
        if (step.op === OP.CONV || step.op === OP.DEPTHWISE) convolve(step, a, from, values.get(step.inputs[1]!)!, values.get(step.inputs[2]!)!, out, shapeOf(step.output));
        else if (step.op === OP.MAX_POOL) pool(step, a, from, out, shapeOf(step.output));
        else if (step.op === OP.ADD) {
          const b = values.get(step.inputs[1]!)!;
          if (b.length !== a.length) throw new Error('This model adds pictures of different sizes.');
          for (let i = 0; i < out.length; i++) out[i] = a[i]! + b[i]!;
        } else if (step.op === OP.PAD) pad(a, from, values.get(step.inputs[1]!)!, out, shapeOf(step.output));
        else if (step.op === OP.CONCAT) {
          // Only lists of boxes are joined, one after the other.
          let at = 0;
          for (const part of step.inputs) {
            out.set(values.get(part)!, at);
            at += values.get(part)!.length;
          }
        } else out.set(a);
        if (step.relu) for (let i = 0; i < out.length; i++) if (out[i]! < 0) out[i] = 0;
        values.set(step.output, out);
      }
      return graph.ints(2).map((i) => values.get(i)!);
    },
  };
}

function convolve(step: Step, a: Float32Array, from: number[], weights: Float32Array, bias: Float32Array, out: Float32Array, to: number[]): void {
  const [, height, width, channels] = from as [number, number, number, number];
  const [, outHeight, outWidth, outChannels] = to as [number, number, number, number];
  const { filterX, filterY, strideX, strideY } = step;
  const left = fit(width, filterX, strideX, step.same).before;
  const top = fit(height, filterY, strideY, step.same).before;
  const rows = (y: number) => ({ y0: y * strideY - top, firstRow: Math.max(0, top - y * strideY), lastRow: Math.min(filterY, height - y * strideY + top) });
  if (step.op === OP.DEPTHWISE) {
    // Every channel on its own.
    for (let y = 0; y < outHeight; y++) {
      const { y0, firstRow, lastRow } = rows(y);
      for (let x = 0; x < outWidth; x++) {
        const x0 = x * strideX - left;
        const at = (y * outWidth + x) * outChannels;
        for (let c = 0; c < outChannels; c++) out[at + c] = bias[c]!;
        for (let row = firstRow; row < lastRow; row++)
          for (let col = Math.max(0, -x0); col < Math.min(filterX, width - x0); col++) {
            const p = ((y0 + row) * width + x0 + col) * channels;
            const w = (row * filterX + col) * outChannels;
            for (let c = 0; c < outChannels; c++) out[at + c] = out[at + c]! + a[p + c]! * weights[w + c]!;
          }
      }
    }
    return;
  }
  const size = filterY * filterX * channels;
  for (let y = 0; y < outHeight; y++) {
    const { y0, firstRow, lastRow } = rows(y);
    for (let x = 0; x < outWidth; x++) {
      const x0 = x * strideX - left;
      const first = Math.max(0, -x0);
      const count = (Math.min(filterX, width - x0) - first) * channels;
      const at = (y * outWidth + x) * outChannels;
      for (let c = 0; c < outChannels; c++) {
        let sum = bias[c]!;
        for (let row = firstRow; row < lastRow; row++) {
          const p = ((y0 + row) * width + x0 + first) * channels;
          const w = c * size + (row * filterX + first) * channels;
          for (let n = 0; n < count; n++) sum += a[p + n]! * weights[w + n]!;
        }
        out[at + c] = sum;
      }
    }
  }
}

function pool(step: Step, a: Float32Array, from: number[], out: Float32Array, to: number[]): void {
  const [, height, width, channels] = from as [number, number, number, number];
  const [, outHeight, outWidth] = to as [number, number, number, number];
  const left = fit(width, step.filterX, step.strideX, step.same).before;
  const top = fit(height, step.filterY, step.strideY, step.same).before;
  out.fill(-Infinity);
  for (let y = 0; y < outHeight; y++)
    for (let x = 0; x < outWidth; x++)
      for (let row = Math.max(0, y * step.strideY - top); row < Math.min(height, y * step.strideY - top + step.filterY); row++)
        for (let col = Math.max(0, x * step.strideX - left); col < Math.min(width, x * step.strideX - left + step.filterX); col++)
          for (let c = 0; c < channels; c++) {
            const to = (y * outWidth + x) * channels + c;
            out[to] = Math.max(out[to]!, a[(row * width + col) * channels + c]!);
          }
}

function pad(a: Float32Array, from: number[], around: Float32Array, out: Float32Array, to: number[]): void {
  const [, height, width, channels] = from as [number, number, number, number];
  const [, , outWidth, outChannels] = to as [number, number, number, number];
  const [top, left, front] = [around[2]!, around[4]!, around[6]!];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const start = (y * width + x) * channels;
      out.set(a.subarray(start, start + channels), ((y + top) * outWidth + x + left) * outChannels + front);
    }
}
