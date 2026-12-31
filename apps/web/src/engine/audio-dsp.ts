import { OUTPUT_RATE } from '../../../../packages/media-local/src/resample';

export { OUTPUT_RATE, Resampler, TimeStretch } from '../../../../packages/media-local/src/resample';

/** Stereo from any layout. Mono plays at full level on both sides, as it does in the preview. */
export function toStereo(channels: Float32Array[]): [Float32Array, Float32Array] {
  const [left, right, centre, , leftBack, rightBack] = channels;
  if (!left) return [new Float32Array(0), new Float32Array(0)];
  if (!right) return [left, left];
  if (channels.length < 6) return [left, right];
  const fold = (side: Float32Array, back: Float32Array) =>
    side.map((value, i) => value + Math.SQRT1_2 * (centre![i]! + back[i]!));
  return [fold(left, leftBack!), fold(right, rightBack!)];
}

const LIMIT = 0.97;
const LOOKAHEAD = 240;
const RELEASE = 1 - Math.exp(-1 / (0.05 * OUTPUT_RATE));

/** Turns down only what would clip, starting 5 ms early so the change is not heard as a click. */
export class Limiter {
  private left = new Float32Array(LOOKAHEAD);
  private right = new Float32Array(LOOKAHEAD);
  private gain = 1;

  /** Returns as many frames as it was given, delayed by the lookahead. Call `flush` for the rest. */
  process(left: Float32Array, right: Float32Array): [Float32Array, Float32Array] {
    const joined = (a: Float32Array, b: Float32Array) => {
      const next = new Float32Array(a.length + b.length);
      next.set(a);
      next.set(b, a.length);
      return next;
    };
    const l = joined(this.left, left);
    const r = joined(this.right, right);
    const count = left.length;
    const wanted = new Float32Array(l.length);
    for (let i = 0; i < l.length; i++) wanted[i] = Math.min(1, LIMIT / Math.max(LIMIT, Math.abs(l[i]!), Math.abs(r[i]!)));
    // The lowest gain needed at each moment, sloping down towards every peak ahead.
    for (let i = l.length - 2; i >= 0; i--) wanted[i] = Math.min(wanted[i]!, wanted[i + 1]! + 1 / LOOKAHEAD);
    const outLeft = new Float32Array(count);
    const outRight = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.gain = Math.min(wanted[i]!, this.gain + (1 - this.gain) * RELEASE);
      outLeft[i] = l[i]! * this.gain;
      outRight[i] = r[i]! * this.gain;
    }
    this.left = l.slice(count);
    this.right = r.slice(count);
    return [outLeft, outRight];
  }

  flush(): [Float32Array, Float32Array] {
    return this.process(new Float32Array(LOOKAHEAD), new Float32Array(LOOKAHEAD));
  }

  static readonly delay = LOOKAHEAD;
}
