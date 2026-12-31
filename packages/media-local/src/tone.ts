/**
 * Exposure, bright and dark parts, and curves. Pure, because the preview, the browser export and the FFmpeg export must give
 * the same answer: all three read the one table made here, with straight lines between its points.
 */

/** Heights from 0 to 1 at five places from black to white. */
export type Curve = readonly number[];
export const CURVE_POINTS = 5;
export const PLAIN_CURVE: Curve = [0, 0.25, 0.5, 0.75, 1];
export const CURVES = [
  { id: 'all', label: 'All colors' },
  { id: 'red', label: 'Red' },
  { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' },
] as const;
export type CurveId = (typeof CURVES)[number]['id'];

export interface ToneSettings {
  /** Each from -1 to 1. */
  exposure?: number;
  highlights?: number;
  shadows?: number;
  curves?: { [K in CurveId]?: number[] };
}

/** Points in the table of each color. */
export const TONE_STEPS = 33;
const inside = (value: number) => Math.min(1, Math.max(0, value));

/** A smooth line through the points that never goes above or below its neighbours. */
export function curveAt(curve: Curve, value: number): number {
  const last = curve.length - 1;
  const at = inside(value) * last;
  const i = Math.min(last - 1, Math.floor(at));
  const step = (from: number) => curve[from + 1]! - curve[from]!;
  const slope = (point: number) => {
    if (point === 0) return step(0);
    if (point === last) return step(last - 1);
    const [a, b] = [step(point - 1), step(point)];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const t = at - i;
  const [t2, t3] = [t * t, t * t * t];
  return inside(curve[i]! * (2 * t3 - 3 * t2 + 1) + slope(i) * (t3 - 2 * t2 + t) + curve[i + 1]! * (3 * t2 - 2 * t3) + slope(i + 1) * (t3 - t2));
}

/** Brighter without cutting off the light parts, darker as less light would be. */
const exposed = (value: number, exposure: number) => (exposure >= 0 ? 1 - (1 - value) ** (2 ** exposure) : value * 2 ** exposure);

function toned(value: number, { exposure = 0, highlights = 0, shadows = 0 }: ToneSettings): number {
  const v = exposed(value, exposure);
  return inside(v + 0.14 * 6.75 * (shadows * v * (1 - v) ** 2 + highlights * v * v * (1 - v)));
}

export type ToneTables = readonly [red: readonly number[], green: readonly number[], blue: readonly number[]];

/** One table for each color, or null when nothing changes. */
export function toneTables(tone: ToneSettings | null | undefined): ToneTables | null {
  if (!tone) return null;
  const curve = (id: CurveId) => {
    const found = tone.curves?.[id];
    return found?.length === CURVE_POINTS && found.some((y, i) => Math.abs(y - PLAIN_CURVE[i]!) > 1e-6) ? found : null;
  };
  const all = curve('all');
  const own = [curve('red'), curve('green'), curve('blue')];
  if (!tone.exposure && !tone.highlights && !tone.shadows && !all && own.every((item) => !item)) return null;
  const shared = Array.from({ length: TONE_STEPS }, (_, i) => {
    const value = toned(i / (TONE_STEPS - 1), tone);
    return all ? curveAt(all, value) : value;
  });
  const table = (item: Curve | null) => (item ? shared.map((value) => curveAt(item, value)) : shared);
  return [table(own[0]!), table(own[1]!), table(own[2]!)];
}

export function toneAt(table: readonly number[], value: number): number {
  const at = inside(value) * (table.length - 1);
  const i = Math.min(table.length - 2, Math.floor(at));
  return table[i]! + (table[i + 1]! - table[i]!) * (at - i);
}

export function svgTone(tables: ToneTables): string {
  const line = (channel: string, i: number) => `<feFunc${channel} type="table" tableValues="${tables[i]!.map((value) => value.toFixed(5)).join(' ')}"/>`;
  return `<feComponentTransfer>${['R', 'G', 'B'].map(line).join('')}</feComponentTransfer>`;
}

/** The tables as a file for the `lut1d` filter of FFmpeg. */
export function toneFile(tables: ToneTables): string {
  return `LUT_1D_SIZE ${TONE_STEPS}\n${tables[0].map((_, i) => tables.map((table) => table[i]!.toFixed(6)).join(' ')).join('\n')}\n`;
}
