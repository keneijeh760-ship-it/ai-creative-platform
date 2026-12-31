import type { ClipEffects } from '@acp/contracts';
import { toneAt, toneTables } from '../../../media-local/src/tone';
import { lookMatrix } from '../../../media-local/src/visual-effects';
import { colorMatrix, isNeutralColor } from './composition';

/** Red, green and blue after each other, from 0 to 1. */
export type Pixels = readonly number[];
type Look = Pick<ClipEffects, 'color' | 'look'>;

const clip = (value: number) => Math.min(1, Math.max(0, value));

/** What the colors of a clip make of these pixels, in the order the preview uses. */
export function graded(pixels: Pixels, { color, look }: Look): number[] {
  const first = isNeutralColor(color) ? null : colorMatrix(color!);
  const tones = toneTables(look);
  const second = lookMatrix(look);
  const made: number[] = [];
  for (let at = 0; at < pixels.length; at += 3) {
    let rgb = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!];
    const by = (m: readonly number[], wide: number, offset: number) => {
      const [r, g, b] = rgb as [number, number, number];
      rgb = [0, 1, 2].map((row) => clip(m[row * wide]! * r + m[row * wide + 1]! * g + m[row * wide + 2]! * b + m[row * wide + offset]!));
    };
    if (first) by(first, 5, 4);
    if (tones) rgb = rgb.map((value, i) => toneAt(tones[i]!, value));
    if (second) by(second, 4, 3);
    made.push(...rgb);
  }
  return made;
}

/** How light, how colorful and how warm a picture is. */
interface Facts {
  /** Brightness that 5, 25, 50, 75 and 95 of 100 pixels stay below. */
  light: number[];
  warm: number;
  pink: number;
  colorful: number;
}

export function factsOf(pixels: Pixels): Facts {
  const light: number[] = [];
  let [warm, pink, colorful] = [0, 0, 0];
  for (let at = 0; at < pixels.length; at += 3) {
    const [r, g, b] = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!];
    light.push(0.2126 * r + 0.7152 * g + 0.0722 * b);
    warm += r - b;
    pink += (r + b) / 2 - g;
    colorful += Math.max(r, g, b) - Math.min(r, g, b);
  }
  light.sort((a, b) => a - b);
  const count = Math.max(1, light.length);
  return { light: [0.05, 0.25, 0.5, 0.75, 0.95].map((share) => light[Math.min(light.length - 1, Math.floor(share * light.length))] ?? 0), warm: warm / count, pink: pink / count, colorful: colorful / count };
}

/** The settings a person can also move by hand, so nothing hidden is stored. */
const KNOBS = [
  { id: 'exposure', from: -1, to: 1, plain: 0 },
  { id: 'highlights', from: -0.6, to: 0.6, plain: 0 },
  { id: 'shadows', from: -0.6, to: 0.6, plain: 0 },
  { id: 'temperature', from: -1, to: 1, plain: 0 },
  { id: 'tint', from: -1, to: 1, plain: 0 },
  { id: 'contrast', from: 0.7, to: 1.5, plain: 1 },
  { id: 'saturation', from: 0.4, to: 1.8, plain: 1 },
] as const;
type Knobs = Record<(typeof KNOBS)[number]['id'], number>;

function lookOf({ contrast, saturation, ...look }: Knobs): Look {
  const kept = Object.fromEntries(Object.entries(look).filter(([, value]) => value !== 0));
  return {
    ...(contrast === 1 && saturation === 1 ? {} : { color: { brightness: 0, contrast, saturation } }),
    ...(Object.keys(kept).length > 0 ? { look: kept } : {}),
  };
}

function away(found: Facts, wanted: Facts): number {
  const square = (a: number, b: number) => (a - b) ** 2;
  return (
    found.light.reduce((sum, value, i) => sum + square(value, wanted.light[i]!), 0) +
    4 * (square(found.warm, wanted.warm) + square(found.pink, wanted.pink)) +
    2 * square(found.colorful, wanted.colorful)
  );
}

/** Moves one setting at a time by smaller and smaller steps until the picture is as close as it gets. */
function solve(pixels: Pixels, wanted: Facts, gentle: number, reach = 1): Look {
  const knobs = Object.fromEntries(KNOBS.map((knob) => [knob.id, knob.plain])) as Knobs;
  const cost = () => away(factsOf(graded(pixels, lookOf(knobs))), wanted) + gentle * KNOBS.reduce((sum, knob) => sum + (knobs[knob.id] - knob.plain) ** 2, 0);
  let best = cost();
  for (let step = 0.32; step > 0.015; step /= 2) {
    for (let round = 0; round < 6; round++) {
      const before = best;
      for (const knob of KNOBS) {
        for (const way of [step, -step]) {
          const old = knobs[knob.id];
          knobs[knob.id] = Math.round(Math.min(knob.plain + (knob.to - knob.plain) * reach, Math.max(knob.plain + (knob.from - knob.plain) * reach, old + way)) * 100) / 100;
          const now = cost();
          if (now < best - 1e-9) best = now;
          else knobs[knob.id] = old;
        }
      }
      if (best > before - 1e-7) break;
    }
  }
  return lookOf(knobs);
}

/** Better light and less of a color cast. A night stays a night: it only goes part of the way. */
export function corrected(pixels: Pixels): Look {
  const own = factsOf(pixels);
  const [low, , middle, , high] = own.light as [number, number, number, number, number];
  // Nothing to go by in an empty or even picture.
  if (high - low < 0.04) return {};
  const part = (from: number, to: number) => from + (to - from) * 0.6;
  const [dark, half, bright] = [part(low, Math.min(low, 0.05)), part(middle, Math.min(0.55, Math.max(0.36, middle))), part(high, Math.min(0.95, Math.max(high, 0.88)))];
  const spread = (value: number) => (value <= middle ? dark + ((value - low) / Math.max(0.001, middle - low)) * (half - dark) : half + ((value - middle) / Math.max(0.001, high - middle)) * (bright - half));
  return solve(pixels, { light: own.light.map(spread), warm: own.warm * 0.8, pink: own.pink * 0.6, colorful: own.colorful }, 0.02, 0.5);
}

/** Makes these pixels look like the others. */
export const matched = (pixels: Pixels, other: Pixels): Look => solve(pixels, factsOf(other), 0.0008);

/** New light and color on a clip. The filter and curves it has stay, unless it takes over the look of another clip. */
export function withColors({ color: _color, look, ...rest }: ClipEffects, made: Look, keepFilter: boolean): ClipEffects {
  const { id, strength, curves } = keepFilter ? (look ?? {}) : {};
  const next = { ...made.look, ...(id ? { id } : {}), ...(strength === undefined ? {} : { strength }), ...(curves ? { curves } : {}) };
  return { ...rest, ...(made.color ? { color: made.color } : {}), ...(Object.keys(next).length > 0 ? { look: next } : {}) };
}
