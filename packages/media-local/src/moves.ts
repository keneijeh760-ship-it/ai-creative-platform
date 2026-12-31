/** How a picture on top comes in, goes out and keeps moving. All of it becomes keyframes, so every renderer already knows how to show it. */
import { type Keyframe, layoutAt } from './visual-effects';

type Place = Pick<Keyframe, 'x' | 'y' | 'scale' | 'opacity'>;
/** How far from its own place a picture is. Size and opacity are shares of what they would be. */
interface Away {
  x?: number;
  y?: number;
  scale?: number;
  opacity?: number;
}
export interface ClipMove {
  id: string;
  label: string;
  /** 0 is out of the picture and 1 is in its own place. */
  at(p: number, place: Place): Away;
}
export interface Loop {
  id: string;
  label: string;
  /** Length of one round. */
  seconds: number;
  /** From 0 to 1 is one round, and both ends are the same. */
  at(p: number): Away;
}

const slowing = (p: number) => 1 - (1 - p) ** 3;
/** Goes a little too far and comes back. */
const over = (p: number) => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
/** Lands and hops twice. */
const hop = (p: number) => {
  if (p < 0.5) return 4 * p * p;
  if (p < 0.8) return 1 - 0.18 * (1 - ((p - 0.65) / 0.15) ** 2);
  return 1 - 0.05 * (1 - ((p - 0.9) / 0.1) ** 2);
};
/** Beyond the edge, whatever its shape and turn. */
const beyond = (scale: number) => scale * 0.75 + 0.02;

export const MOVES: readonly ClipMove[] = [
  { id: 'fade', label: 'Fade', at: (p) => ({ opacity: p }) },
  { id: 'left', label: 'Left side', at: (p, { x, scale }) => ({ x: -(x + beyond(scale)) * (1 - slowing(p)) }) },
  { id: 'right', label: 'Right side', at: (p, { x, scale }) => ({ x: (1 - x + beyond(scale)) * (1 - slowing(p)) }) },
  { id: 'top', label: 'Top', at: (p, { y, scale }) => ({ y: -(y + beyond(scale)) * (1 - slowing(p)) }) },
  { id: 'bottom', label: 'Bottom', at: (p, { y, scale }) => ({ y: (1 - y + beyond(scale)) * (1 - slowing(p)) }) },
  { id: 'drop', label: 'Drop and bounce', at: (p, { y, scale }) => ({ y: -(y + beyond(scale)) * (1 - hop(p)) }) },
  { id: 'drift', label: 'Soft drift', at: (p) => ({ y: 0.08 * (1 - slowing(p)), opacity: Math.min(1, p * 1.5) }) },
  { id: 'pop', label: 'Pop', at: (p) => ({ scale: Math.max(0.05, over(p)), opacity: Math.min(1, p * 4) }) },
  { id: 'grow', label: 'Grow', at: (p) => ({ scale: 0.6 + 0.4 * slowing(p), opacity: p }) },
  { id: 'land', label: 'Shrink into place', at: (p) => ({ scale: 1.6 - 0.6 * slowing(p), opacity: Math.min(1, p * 2) }) },
];

const wave = (p: number) => Math.sin(2 * Math.PI * p);
export const LOOPS: readonly Loop[] = [
  { id: 'float', label: 'Float', seconds: 3, at: (p) => ({ y: 0.015 * wave(p) }) },
  { id: 'sway', label: 'Sway', seconds: 2.4, at: (p) => ({ x: 0.02 * wave(p) }) },
  { id: 'breathe', label: 'Breathe', seconds: 2, at: (p) => ({ scale: 1 + 0.05 * wave(p) }) },
  { id: 'heartbeat', label: 'Heartbeat', seconds: 1.2, at: (p) => ({ scale: 1 + 0.12 * (Math.max(0, 1 - Math.abs(p - 0.125) * 8) + 0.6 * Math.max(0, 1 - Math.abs(p - 0.375) * 8)) }) },
  { id: 'blink', label: 'Blink softly', seconds: 1.6, at: (p) => ({ opacity: 0.65 + 0.35 * Math.cos(2 * Math.PI * p) }) },
];

export const DEFAULT_MOVE_SECONDS = 0.5;
/** Straight pieces of one move, and of one round of a loop. */
const PIECES = 12;
const ROUND = 8;

export interface ClipMovesLike {
  in?: { id: string; seconds: number };
  out?: { id: string; seconds: number };
  loop?: string;
}
interface Moving {
  layout?: { x: number; y: number; scale: number; opacity?: number } | null;
  keyframes?: readonly Keyframe[] | null;
  moves?: ClipMovesLike | null;
}

/** Clips are never changed in place, so what was worked out for one stays right. */
const known = new WeakMap<object, { length: number; keys: Keyframe[] }>();

/** The keyframes a clip is shown with: its own, with its moves worked in. */
export function shownKeys(clip: Moving, length: number): readonly Keyframe[] | undefined {
  const { layout, moves } = clip;
  const own = clip.keyframes ?? undefined;
  if (!layout || !moves) return own;
  const kept = known.get(clip);
  if (kept?.length === length) return kept.keys;
  const keys = workOut(layout, own, moves, length);
  if (!keys) return own;
  known.set(clip, { length, keys });
  return keys;
}

function workOut(layout: NonNullable<Moving['layout']>, own: readonly Keyframe[] | undefined, moves: ClipMovesLike, length: number): Keyframe[] | null {
  const arrives = MOVES.find((move) => move.id === moves.in?.id);
  const leaves = MOVES.find((move) => move.id === moves.out?.id);
  const loop = LOOPS.find((item) => item.id === moves.loop);
  if (!arrives && !leaves && !loop) return null;
  const wanted = (arrives ? moves.in!.seconds : 0) + (leaves ? moves.out!.seconds : 0);
  const fit = Math.min(1, length / Math.max(wanted, 1e-6));
  const first = arrives ? moves.in!.seconds * fit : 0;
  const last = leaves ? moves.out!.seconds * fit : 0;
  const times = new Set<number>([0, length]);
  const add = (time: number) => void (time >= 0 && time <= length && times.add(Math.round(time * 1e4) / 1e4));
  own?.forEach((key) => add(key.at));
  for (let i = 0; i <= PIECES; i++) {
    if (arrives) add((i / PIECES) * first);
    if (leaves) add(length - (i / PIECES) * last);
  }
  if (loop) for (let time = 0; time < length; time += loop.seconds / ROUND) add(time);
  return [...times].sort((a, b) => a - b).map((at) => {
    const { x, y, scale, opacity = 1 } = layoutAt(layout, own, at);
    const place = { x, y, scale, opacity };
    const parts = [
      arrives && at < first ? arrives.at(at / first, place) : {},
      leaves && at > length - last ? leaves.at((length - at) / last, place) : {},
      loop ? loop.at((at / loop.seconds) % 1) : {},
    ];
    const sum = (key: 'x' | 'y') => parts.reduce((all, part) => all + (part[key] ?? 0), place[key]);
    const product = (key: 'scale' | 'opacity') => parts.reduce((all, part) => all * (part[key] ?? 1), place[key]);
    return { at, x: sum('x'), y: sum('y'), scale: Math.min(4, Math.max(0.02, product('scale'))), opacity: Math.min(1, Math.max(0, product('opacity'))) };
  });
}
