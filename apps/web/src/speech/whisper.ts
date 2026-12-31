import type { HeardPiece } from '../../../../packages/media-local/src/caption-lines';

/** Whisper (base, English) on the device of the user. The runtime and the files come from outside, so this runs in a worker and in tests. */

export const SAMPLE_RATE = 16_000;
const HOP = 160;
const FFT = 400;
const BANDS = 80;
const FRAMES = 3000;
const LAYERS = 6;
const HEADS = 8;
/** Steps of the encoder: two mel frames, so 0.02 s. */
const STEP_SECONDS = (2 * HOP) / SAMPLE_RATE;

const END = 50256;
const START = 50257;
const NO_SPEECH = 50361;
const NO_TIMES = 50362;
const BEFORE = 50360;
/** "Um, so, uh, I was, um, thinking, uh, you know. Er, hmm." Without it these sounds are left out. */
const FILLERS = [21039, 11, 523, 11, 21480, 11, 314, 373, 11, 23781, 11, 3612, 11, 21480, 11, 345, 760, 13, 5256, 11, 289, 3020, 13];
/** Signs that are never said, and the special tokens, from the settings of the model. */
const SUPPRESSED = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 357, 366, 438, 532, 685, 705, 796, 930, 1058, 1220, 1267, 1279, 1303, 1343, 1377, 1391, 1635, 1782, 1875, 2162, 2361, 2488, 3467, 4008, 4211, 4600, 4808, 5299, 5855, 6329, 7203, 9609, 9959, 10563, 10786, 11420, 11709, 11907, 13163, 13697, 13700, 14808, 15306, 16410, 16791, 17992, 19203, 19510, 20724, 22305, 22935, 27007, 30109, 30420, 33409, 34949, 40283, 40493, 40549, 47282, 49146, 50257, 50357, 50358, 50359, 50360, 50361];
const SPACE = 220;
const MOST_TOKENS = 220;
/** The parts of the attention that follow the sound, from the settings of the model: layer and head. */
const ALIGNED = [[3, 3], [4, 7], [5, 1], [5, 5], [5, 7]] as const;

/** The little that is needed of the runtime. */
export interface Values {
  readonly data: unknown;
  readonly dims: readonly number[];
}
export interface Session {
  run(inputs: Record<string, Values>, outputs?: string[]): Promise<Readonly<Record<string, Values>>>;
}
export type MakeValues = (type: 'float32' | 'int64' | 'bool', data: Float32Array | BigInt64Array | boolean[], dims: number[]) => Values;

/** Slaney mel filters, as the model was trained with. Each band is a list of weights from its first bin. */
const FILTERS = (() => {
  const toMel = (hz: number) => (hz < 1000 ? (3 * hz) / 200 : 15 + (Math.log(hz / 1000) * 27) / Math.log(6.4));
  const toHz = (mel: number) => (mel < 15 ? (200 * mel) / 3 : 1000 * Math.exp((Math.log(6.4) * (mel - 15)) / 27));
  const top = toMel(SAMPLE_RATE / 2);
  const edges = Array.from({ length: BANDS + 2 }, (_, i) => toHz((top * i) / (BANDS + 1)));
  return Array.from({ length: BANDS }, (_, band) => {
    const [low, middle, high] = [edges[band]!, edges[band + 1]!, edges[band + 2]!];
    const weights = Array.from({ length: FFT / 2 + 1 }, (_, bin) => {
      const hz = (bin * SAMPLE_RATE) / FFT;
      return Math.max(0, Math.min((hz - low) / (middle - low), (high - hz) / (high - middle))) * (2 / (high - low));
    });
    const first = weights.findIndex((weight) => weight > 0);
    return { first, weights: Float64Array.from(weights.slice(first).filter((weight) => weight > 0)) };
  });
})();
const HANN = Float64Array.from({ length: FFT }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT));
const COS = Float64Array.from({ length: FFT }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const SIN = Float64Array.from({ length: FFT }, (_, i) => Math.sin((2 * Math.PI * i) / FFT));

/** The spectrum of real samples, by halving down to 25 values. Fills `re` and `im` from `at` on. */
function transform(input: Float64Array, from: number, stride: number, size: number, re: Float64Array, im: Float64Array, at: number): void {
  const turn = FFT / size;
  if (size % 2 === 1) {
    for (let k = 0; k < size; k++) {
      let real = 0;
      let imaginary = 0;
      for (let n = 0; n < size; n++) {
        const angle = ((k * n) % size) * turn;
        const value = input[from + n * stride]!;
        real += value * COS[angle]!;
        imaginary -= value * SIN[angle]!;
      }
      re[at + k] = real;
      im[at + k] = imaginary;
    }
    return;
  }
  const half = size / 2;
  transform(input, from, stride * 2, half, re, im, at);
  transform(input, from + stride, stride * 2, half, re, im, at + half);
  for (let k = 0; k < half; k++) {
    const [c, s] = [COS[k * turn]!, SIN[k * turn]!];
    const [a, b, x, y] = [re[at + k]!, im[at + k]!, re[at + k + half]!, im[at + k + half]!];
    const [p, q] = [x * c + y * s, y * c - x * s];
    re[at + k] = a + p;
    im[at + k] = b + q;
    re[at + k + half] = a - p;
    im[at + k + half] = b - q;
  }
}

/** The picture of the sound that the model reads: 80 bands and 100 frames a second, always for 30 s. */
export function logMel(sound: Float32Array): Float32Array {
  const mel = new Float32Array(BANDS * FRAMES);
  const at = (i: number) => sound[i < 0 ? -i : i] ?? 0;
  const [part, re, im] = [new Float64Array(FFT), new Float64Array(FFT), new Float64Array(FFT)];
  let loudest = -10;
  const used = Math.min(FRAMES, Math.ceil((sound.length + FFT) / HOP));
  mel.fill(-10);
  for (let frame = 0; frame < used; frame++) {
    for (let i = 0; i < FFT; i++) part[i] = at(frame * HOP - FFT / 2 + i) * HANN[i]!;
    transform(part, 0, 1, FFT, re, im, 0);
    FILTERS.forEach(({ first, weights }, band) => {
      let sum = 0;
      for (let i = 0; i < weights.length; i++) sum += weights[i]! * (re[first + i]! ** 2 + im[first + i]! ** 2);
      const value = Math.log10(Math.max(1e-10, sum));
      mel[band * FRAMES + frame] = value;
      if (value > loudest) loudest = value;
    });
  }
  for (let i = 0; i < mel.length; i++) mel[i] = (Math.max(mel[i]!, loudest - 8) + 4) / 4;
  return mel;
}

/** The longest part that is listened to at once. */
export const WINDOW = 28 * SAMPLE_RATE;
const TENTH = SAMPLE_RATE / 10;

/** The power of each tenth of a second. */
export const powers = (sound: Float32Array): number[] =>
  Array.from({ length: Math.ceil(sound.length / TENTH) }, (_, i) => {
    const part = sound.subarray(i * TENTH, (i + 1) * TENTH);
    return part.reduce((sum, value) => sum + value * value, 0) / part.length;
  });

/** Where to end a part of 28 s: where it is quietest after 16 s, so that no word is cut in two. In samples. */
export function quietPlace(sound: Float32Array): number {
  const loud = powers(sound.subarray(0, WINDOW));
  let [least, place] = [Infinity, loud.length];
  for (let i = 160; i < loud.length - 1; i++) {
    const sum = loud[i - 1]! + loud[i]! + loud[i + 1]!;
    if (sum <= least) [least, place] = [sum, i];
  }
  return place * TENTH;
}

/** Turns token numbers into text. The tokens are pieces of UTF-8 that are written with a letter for each byte. */
export function reader(vocabulary: readonly string[]): (tokens: readonly number[]) => string {
  const bytes = new Map<string, number>();
  for (let byte = 0, other = 0; byte < 256; byte++) {
    const shown = (byte > 32 && byte < 127) || (byte > 160 && byte !== 173);
    bytes.set(String.fromCharCode(shown ? byte : 256 + other++), byte);
  }
  return (tokens) => new TextDecoder().decode(Uint8Array.from(tokens.flatMap((token) => [...(vocabulary[token] ?? '')].map((letter) => bytes.get(letter) ?? 32))));
}

/** The same few words again and again are an error of the model. Gives how many tokens to keep. */
export function withoutLoop(tokens: readonly number[]): number {
  for (let size = 1; size <= 12; size++) {
    let same = 0;
    for (let i = size; i < tokens.length; i++) {
      same = tokens[i] === tokens[i - size] ? same + 1 : 0;
      if (same >= size * (size < 3 ? 7 : 3)) return i - same + 1;
    }
  }
  return tokens.length;
}

/** When each row begins, in steps, along the best path through the attention. */
function path(rows: Float64Array[]): number[] {
  const steps = rows[0]!.length;
  const cost = rows.map(() => new Float64Array(steps));
  const back = rows.map(() => new Uint8Array(steps));
  rows.forEach((row, i) => {
    for (let k = 0; k < steps; k++) {
      const both = i && k ? cost[i - 1]![k - 1]! : i || k ? Infinity : 0;
      const up = i ? cost[i - 1]![k]! : Infinity;
      const left = k ? cost[i]![k - 1]! : Infinity;
      const least = Math.min(both, up, left);
      back[i]![k] = least === both ? 0 : least === up ? 1 : 2;
      cost[i]![k] = least - row[k]!;
    }
  });
  const starts = rows.map(() => 0);
  for (let i = rows.length - 1, k = steps - 1; i >= 0 && k >= 0; ) {
    starts[i] = k;
    const from = back[i]![k]!;
    if (from !== 2) i--;
    if (from !== 1) k--;
  }
  return starts;
}

function median7(row: Float64Array): Float64Array {
  const part = new Float64Array(7);
  return row.map((_, k) => {
    for (let i = 0; i < 7; i++) {
      const at = Math.abs(k + i - 3);
      part[i] = row[at >= row.length ? 2 * row.length - 2 - at : at] ?? 0;
    }
    return part.slice().sort()[3]!;
  });
}

export interface Whisper {
  /** Writes down at most 28 s. Times count from the start of the sound. */
  listen: (sound: Float32Array, options?: { fillers?: boolean }) => Promise<HeardPiece[]>;
}

export function whisper(files: { encoder: Session; decoder: Session; values: MakeValues; vocabulary: readonly string[] }): Whisper {
  const { encoder, decoder, values } = files;
  const read = reader(files.vocabulary);
  const names = Array.from({ length: LAYERS }, (_, i) => i);
  const layers = [...new Set(ALIGNED.map(([layer]) => layer))];

  return {
    async listen(sound, { fillers = true } = {}) {
      const steps = Math.min(FRAMES / 2, Math.ceil(sound.length / HOP / 2));
      const heard = (await encoder.run({ input_features: values('float32', logMel(sound), [1, BANDS, FRAMES]) })).last_hidden_state!;
      const empty = () => values('float32', new Float32Array(0), [1, HEADS, 0, 64]);
      const memory: Record<string, Values> = Object.fromEntries(names.flatMap((i) => ['decoder', 'encoder'].flatMap((part) => ['key', 'value'].map((kind) => [`past_key_values.${i}.${part}.${kind}`, empty()]))));
      const opening = [...(fillers ? [BEFORE, ...FILLERS] : []), START, NO_TIMES];
      const tokens: number[] = [];
      /** For each token, how much each step of the sound had to do with it. */
      const attention: Float32Array[][] = ALIGNED.map(() => []);
      let sure = 0;
      let quiet = 0;
      let input = opening;
      for (;;) {
        const first = tokens.length === 0;
        const kept = names.flatMap((i) => ['key', 'value'].map((kind) => `present.${i}.decoder.${kind}`));
        const once = first ? names.flatMap((i) => ['key', 'value'].map((kind) => `present.${i}.encoder.${kind}`)) : [];
        const out = await decoder.run(
          { input_ids: values('int64', BigInt64Array.from(input, BigInt), [1, input.length]), encoder_hidden_states: heard, use_cache_branch: values('bool', [!first], [1]), ...memory },
          ['logits', ...kept, ...once, ...layers.map((layer) => `cross_attentions.${layer}`)],
        );
        for (const name of [...kept, ...once]) memory[name.replace('present', 'past_key_values')] = out[name]!;
        ALIGNED.forEach(([layer, head], i) => {
          const { data, dims } = out[`cross_attentions.${layer}`]!;
          const [, , rows, wide] = dims as [number, number, number, number];
          const at = (head * rows + rows - 1) * wide;
          attention[i]!.push((data as Float32Array).slice(at, at + steps));
        });
        const { data, dims } = out.logits!;
        const size = dims[2]!;
        const scores = data as Float32Array;
        const chance = (row: number, token: number) => {
          const part = scores.subarray(row * size, (row + 1) * size);
          const top = part.reduce((most, value) => Math.max(most, value), -Infinity);
          return part[token]! - top - Math.log(part.reduce((sum, value) => sum + Math.exp(value - top), 0));
        };
        const last = input.length - 1;
        if (first) quiet = Math.exp(chance(last - 1, NO_SPEECH));
        const row = scores.subarray(last * size);
        for (const token of SUPPRESSED) row[token] = -Infinity;
        row.fill(-Infinity, START);
        if (first) row[SPACE] = row[END] = -Infinity;
        let best = 0;
        for (let i = 1; i < size; i++) if (row[i]! > row[best]!) best = i;
        sure += chance(last, best);
        if (best === END || tokens.length >= MOST_TOKENS) break;
        tokens.push(best);
        if (withoutLoop(tokens) < tokens.length) break;
        input = [best];
      }
      const count = withoutLoop(tokens);
      if (count === 0 || (quiet > 0.6 && sure / (tokens.length + 1) < -1)) return [];
      const rows = Array.from({ length: Math.min(count + 1, attention[0]!.length) }, () => new Float64Array(steps));
      for (const head of attention) {
        rows.forEach((sum, i) => {
          const row = median7(Float64Array.from(head[i]!));
          const mean = row.reduce((a, b) => a + b, 0) / steps;
          const spread = Math.sqrt(row.reduce((a, b) => a + (b - mean) ** 2, 0) / steps) || 1;
          for (let k = 0; k < steps; k++) sum[k]! += (row[k]! - mean) / spread / attention.length;
        });
      }
      const starts = path(rows);
      const end = steps * STEP_SECONDS;
      const pieces: HeardPiece[] = [];
      let waiting: number[] = [];
      tokens.slice(0, count).forEach((token, i) => {
        waiting.push(token);
        const text = read(waiting);
        // A letter such as é can be spread over two tokens.
        if (text.endsWith('\uFFFD') && i < count - 1) return;
        pieces.push({ text, startSeconds: starts[i - waiting.length + 1]! * STEP_SECONDS, endSeconds: i + 1 < starts.length ? starts[i + 1]! * STEP_SECONDS : end, aligned: true });
        waiting = [];
      });
      return pieces;
    },
  };
}
