/**
 * Filters, transitions, movements and picture effects. Pure, because the preview, the browser export and
 * the FFmpeg export must all give the same answer. Everything is data: the browser works a value out for each frame, and
 * the FFmpeg export writes the same numbers as an expression.
 */

import type { ToneSettings } from './tone';

/** Three rows of red, green, blue and an offset, for values from 0 to 1. */
export type ColorMatrix = readonly number[];

const LUMA = [0.2126, 0.7152, 0.0722] as const;
type Rgb = readonly [number, number, number];

interface Recipe {
  saturation?: number;
  contrast?: number | Rgb;
  gain?: Rgb;
  lift?: Rgb | number;
}

function recipe({ saturation = 1, contrast = 1, gain = [1, 1, 1], lift = 0 }: Recipe): ColorMatrix {
  return [0, 1, 2].flatMap((row) => {
    const steep = (typeof contrast === 'number' ? contrast : contrast[row]!) * gain[row]!;
    const offset = 0.5 * (1 - (typeof contrast === 'number' ? contrast : contrast[row]!)) + (typeof lift === 'number' ? lift : lift[row]!);
    return [...LUMA.map((weight, column) => (weight * (1 - saturation) + (row === column ? saturation : 0)) * steep), offset];
  });
}

export interface Filter {
  id: string;
  label: string;
  group: 'Clean' | 'Warm' | 'Cool' | 'Film' | 'Mood' | 'Black and white' | 'Camcorder' | 'Two-tone';
  matrix: ColorMatrix;
}

const filter = (id: string, label: string, group: Filter['group'], made: Recipe): Filter => ({ id, label, group, matrix: recipe(made) });

/** Dark parts in one colour and bright parts in another. */
const twoTone = (id: string, label: string, dark: Rgb, bright: Rgb): Filter => ({
  id,
  label,
  group: 'Two-tone',
  matrix: [0, 1, 2].flatMap((row) => [...LUMA.map((weight) => weight * (bright[row]! - dark[row]!)), dark[row]!]),
});

/** Our own numbers, not copies of the filters of another app. */
export const FILTERS: readonly Filter[] = [
  filter('fresh', 'Fresh', 'Clean', { saturation: 1.15, contrast: 1.05, gain: [0.99, 1.03, 1.02], lift: 0.02 }),
  filter('crisp', 'Crisp', 'Clean', { saturation: 1.1, contrast: 1.2 }),
  filter('airy', 'Airy', 'Clean', { saturation: 0.95, contrast: 0.88, lift: 0.08 }),
  filter('portrait', 'Portrait', 'Clean', { saturation: 1.05, contrast: 0.95, gain: [1.05, 1.01, 0.97], lift: 0.03 }),
  filter('tasty', 'Tasty', 'Clean', { saturation: 1.4, contrast: 1.08, gain: [1.06, 1.01, 0.94] }),
  filter('golden', 'Golden hour', 'Warm', { saturation: 1.15, contrast: 1.04, gain: [1.12, 1.02, 0.8], lift: [0.02, 0.01, 0] }),
  filter('sunset', 'Sunset', 'Warm', { saturation: 1.25, contrast: 1.08, gain: [1.16, 0.94, 0.82], lift: [0.03, 0, 0.03] }),
  filter('honey', 'Honey', 'Warm', { saturation: 0.9, contrast: 0.95, gain: [1.08, 1.02, 0.78], lift: [0.04, 0.03, 0.01] }),
  filter('desert', 'Desert', 'Warm', { saturation: 0.75, contrast: 1.12, gain: [1.1, 1, 0.84] }),
  filter('ice', 'Ice', 'Cool', { saturation: 0.85, contrast: 1.06, gain: [0.9, 1.01, 1.14], lift: [0, 0.01, 0.03] }),
  filter('ocean', 'Ocean', 'Cool', { saturation: 1.15, contrast: 1.05, gain: [0.84, 1.03, 1.12] }),
  filter('midnight', 'Midnight', 'Cool', { saturation: 0.7, contrast: 1.15, gain: [0.72, 0.84, 1.12], lift: [-0.03, -0.02, 0.02] }),
  filter('nordic', 'Nordic', 'Cool', { saturation: 0.6, contrast: 1.02, gain: [0.97, 1.01, 1.06], lift: 0.03 }),
  filter('cinema', 'Cinema', 'Film', { saturation: 1.1, contrast: [1.22, 1.06, 0.88], lift: [-0.01, 0, 0] }),
  filter('vintage', 'Vintage', 'Film', { saturation: 0.72, contrast: [0.92, 0.88, 0.74], gain: [1.05, 1, 0.92], lift: [0.03, 0.03, 0.03] }),
  filter('seventies', 'Seventies', 'Film', { saturation: 0.95, contrast: [1, 0.92, 0.7], gain: [1.1, 1, 0.86], lift: [0.03, 0.01, 0] }),
  filter('washed', 'Washed', 'Film', { saturation: 0.65, contrast: 0.7, lift: 0.06 }),
  filter('print', 'Old print', 'Film', { saturation: 0.85, contrast: [1.1, 1, 0.82], lift: [0.02, 0, 0.05] }),
  filter('neon', 'Neon', 'Mood', { saturation: 1.6, contrast: 1.18, gain: [1.08, 0.86, 1.18] }),
  filter('emerald', 'Emerald', 'Mood', { saturation: 0.9, contrast: 1.1, gain: [0.86, 1.08, 0.92], lift: [-0.01, 0.01, 0] }),
  filter('dusk', 'Dusk', 'Mood', { saturation: 0.9, contrast: 1.05, gain: [1.02, 0.88, 1.12], lift: [0.02, 0, 0.05] }),
  filter('rose', 'Rose', 'Mood', { saturation: 0.95, contrast: 0.94, gain: [1.1, 0.95, 1], lift: [0.03, 0.01, 0.02] }),
  filter('silver', 'Silver', 'Black and white', { saturation: 0, contrast: 1.05, lift: 0.02 }),
  filter('charcoal', 'Charcoal', 'Black and white', { saturation: 0, contrast: 1.45, lift: -0.04 }),
  filter('sepia', 'Sepia', 'Black and white', { saturation: 0, contrast: 0.95, gain: [1.12, 0.96, 0.74], lift: [0.03, 0.02, 0] }),
  filter('blueprint', 'Blue tone', 'Black and white', { saturation: 0, contrast: 1.08, gain: [0.8, 0.95, 1.18] }),
  filter('digicam', 'Digicam blue', 'Camcorder', { saturation: 0.8, contrast: 0.9, gain: [0.93, 1, 1.1], lift: [0.03, 0.04, 0.07] }),
  filter('camcorder', 'Camcorder green', 'Camcorder', { saturation: 0.75, contrast: 0.95, gain: [0.95, 1.06, 0.95], lift: [0.03, 0.05, 0.03] }),
  filter('party', 'Party flash', 'Camcorder', { saturation: 1.1, contrast: 1.25, gain: [1.04, 1, 1.04], lift: 0.05 }),
  twoTone('duo_peach', 'Purple and peach', [0.2, 0.05, 0.35], [1, 0.8, 0.55]),
  twoTone('duo_mint', 'Navy and mint', [0.04, 0.1, 0.3], [0.72, 1, 0.88]),
  twoTone('duo_pink', 'Plum and pink', [0.3, 0.02, 0.25], [1, 0.75, 0.86]),
  { id: 'negative', label: 'Negative', group: 'Two-tone', matrix: [-1, 0, 0, 1, 0, -1, 0, 1, 0, 0, -1, 1] },
];

const IDENTITY: ColorMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export interface LookSettings extends ToneSettings {
  id?: string;
  strength?: number;
  temperature?: number;
  tint?: number;
}

/** Null when the look changes nothing, which includes a filter this version does not know. */
export function lookMatrix(look: LookSettings | null | undefined): ColorMatrix | null {
  if (!look) return null;
  const found = FILTERS.find((item) => item.id === look.id);
  const { temperature = 0, tint = 0, strength = 1 } = look;
  const share = found ? strength : 0;
  if (share === 0 && temperature === 0 && tint === 0) return null;
  const gain = [1 + 0.2 * temperature + 0.06 * tint, 1 - 0.12 * tint, 1 - 0.25 * temperature + 0.06 * tint];
  return IDENTITY.map((value, i) => (value + ((found?.matrix ?? IDENTITY)[i]! - value) * share) * gain[Math.floor(i / 4)]!);
}

/** The matrix as an SVG filter wants it, with rows for four channels. */
export function svgMatrix(matrix: ColorMatrix): string {
  const row = (at: number) => [matrix[at], matrix[at + 1], matrix[at + 2], 0, matrix[at + 3]];
  return [...row(0), ...row(4), ...row(8), 0, 0, 0, 1, 0].join(' ');
}

/** A colour table with the eight corners of the colour cube. Between them it is a straight line, as the matrix is. */
export function cubeFile(matrix: ColorMatrix): string {
  const rows: string[] = ['LUT_3D_SIZE 2'];
  for (const blue of [0, 1])
    for (const green of [0, 1])
      for (const red of [0, 1])
        rows.push([0, 4, 8].map((at) => (matrix[at]! * red + matrix[at + 1]! * green + matrix[at + 2]! * blue + matrix[at + 3]!).toFixed(6)).join(' '));
  return `${rows.join('\n')}\n`;
}

/** From one value to another. */
export type Range = readonly [number, number];

/** How a full picture is placed. Lengths are shares of the frame. */
export interface Move {
  x?: Range;
  y?: Range;
  scale?: Range;
  opacity?: Range;
  /** Blur sideways and up and down, as shares of the frame width. Strongest halfway. */
  smear?: readonly [number, number];
  /** Gets this much smaller with round corners (a share of the frame width), slides, and grows back. */
  card?: { scale: number; corners: number };
  /** Turned by this many degrees. The size has to grow with it, or the corners of the frame stay empty. */
  turn?: Range;
  /** Uncovers the picture from the middle. Not offered yet: near its end the preview loses the clip behind it. */
  reveal?: 'circle';
  /** Uncovers the picture from this side. */
  wipe?: 'left' | 'right' | 'top' | 'bottom';
}

export interface Transition {
  id: string;
  label: string;
  group: 'Basic' | 'Slide' | 'Wipe' | 'Zoom' | 'Blur';
  incoming: Move;
  outgoing?: Move;
  /** Goes to this colour in the first half and comes back from it in the second. */
  dip?: string;
}

const FADE: Range = [0, 1];
const CARD = { scale: 0.8, corners: 0.035 };

export const TRANSITIONS: readonly Transition[] = [
  { id: 'dissolve', label: 'Dissolve', group: 'Basic', incoming: { opacity: FADE } },
  { id: 'dip_black', label: 'Through black', group: 'Basic', incoming: {}, dip: '#000000' },
  { id: 'dip_white', label: 'White flash', group: 'Basic', incoming: {}, dip: '#ffffff' },
  { id: 'dip_orange', label: 'Through orange', group: 'Basic', incoming: {}, dip: '#f5943c' },
  { id: 'dip_pink', label: 'Through pink', group: 'Basic', incoming: {}, dip: '#ff5fa2' },
  { id: 'dip_blue', label: 'Through blue', group: 'Basic', incoming: {}, dip: '#2f6bff' },
  { id: 'slide_left', label: 'Slide left', group: 'Slide', incoming: { x: [1, 0] } },
  { id: 'slide_right', label: 'Slide right', group: 'Slide', incoming: { x: [-1, 0] } },
  { id: 'slide_up', label: 'Slide up', group: 'Slide', incoming: { y: [1, 0] } },
  { id: 'slide_down', label: 'Slide down', group: 'Slide', incoming: { y: [-1, 0] } },
  { id: 'push_left', label: 'Push left', group: 'Slide', incoming: { x: [1, 0] }, outgoing: { x: [0, -1] } },
  { id: 'push_right', label: 'Push right', group: 'Slide', incoming: { x: [-1, 0] }, outgoing: { x: [0, 1] } },
  { id: 'push_up', label: 'Push up', group: 'Slide', incoming: { y: [1, 0] }, outgoing: { y: [0, -1] } },
  { id: 'push_down', label: 'Push down', group: 'Slide', incoming: { y: [-1, 0] }, outgoing: { y: [0, 1] } },
  { id: 'cards_left', label: 'Cards left', group: 'Slide', incoming: { x: [1, 0], card: CARD }, outgoing: { x: [0, -1], card: CARD } },
  { id: 'cards_right', label: 'Cards right', group: 'Slide', incoming: { x: [-1, 0], card: CARD }, outgoing: { x: [0, 1], card: CARD } },
  { id: 'wipe_right', label: 'Wipe right', group: 'Wipe', incoming: { wipe: 'left' } },
  { id: 'wipe_left', label: 'Wipe left', group: 'Wipe', incoming: { wipe: 'right' } },
  { id: 'wipe_down', label: 'Wipe down', group: 'Wipe', incoming: { wipe: 'top' } },
  { id: 'wipe_up', label: 'Wipe up', group: 'Wipe', incoming: { wipe: 'bottom' } },
  { id: 'zoom_through', label: 'Zoom through', group: 'Zoom', incoming: { opacity: FADE, scale: [0.6, 1] }, outgoing: { scale: [1, 1.6] } },
  { id: 'zoom_out', label: 'Zoom out', group: 'Zoom', incoming: { opacity: FADE, scale: [1.5, 1] } },
  { id: 'grow', label: 'Grow', group: 'Zoom', incoming: { scale: [0.02, 1] } },
  { id: 'whip_left', label: 'Whip left', group: 'Blur', incoming: { x: [1, 0], smear: [0.05, 0] }, outgoing: { x: [0, -1], smear: [0.05, 0] } },
  { id: 'whip_right', label: 'Whip right', group: 'Blur', incoming: { x: [-1, 0], smear: [0.05, 0] }, outgoing: { x: [0, 1], smear: [0.05, 0] } },
  { id: 'whip_up', label: 'Whip up', group: 'Blur', incoming: { y: [1, 0], smear: [0, 0.04] }, outgoing: { y: [0, -1], smear: [0, 0.04] } },
  { id: 'whip_down', label: 'Whip down', group: 'Blur', incoming: { y: [-1, 0], smear: [0, 0.04] }, outgoing: { y: [0, 1], smear: [0, 0.04] } },
  { id: 'blur_through', label: 'Blur', group: 'Blur', incoming: { opacity: FADE, smear: [0.03, 0.03] }, outgoing: { smear: [0.03, 0.03] } },
  { id: 'spin', label: 'Spin', group: 'Blur', incoming: { opacity: FADE, turn: [-35, 0], scale: [2, 1], smear: [0.01, 0.01] }, outgoing: { turn: [0, 35], scale: [1, 2], smear: [0.01, 0.01] } },
  { id: 'blur_zoom', label: 'Blurred zoom', group: 'Blur', incoming: { opacity: FADE, scale: [1.5, 1], smear: [0.02, 0.02] }, outgoing: { scale: [1, 1.5], smear: [0.02, 0.02] } },
];

export const DEFAULT_TRANSITION_SECONDS = 0.5;

export function transitionOf(id: string | undefined): Transition | undefined {
  return TRANSITIONS.find((item) => item.id === id);
}

export interface Motion {
  id: string;
  label: string;
  /** Over the whole length of the clip. */
  move: Pick<Move, 'x' | 'y' | 'scale'>;
  /** Added to it: how far, and how many times a second. */
  wave?: { x?: Range; y?: Range; scale?: Range };
  /** Jumps this much larger at the start and settles again, once or every so many seconds. */
  punch?: { scale: number; every?: number };
}

/** A sharp start and a soft return: it rises to 1 in this many seconds and is gone after the second number. */
export const PULSE = { rise: 0.05, fall: 0.35 };

export function pulseAt(seconds: number, every?: number): number {
  // Without the small addition, rounding would show the last moment of a round at the start of the next.
  const at = every ? (seconds + 1e-6) % every : seconds;
  return at < PULSE.rise ? Math.max(0, at / PULSE.rise) : Math.max(0, 1 - (at - PULSE.rise) / PULSE.fall) ** 2;
}

export const MOTIONS: readonly Motion[] = [
  { id: 'zoom_in', label: 'Slow zoom in', move: { scale: [1, 1.18] } },
  { id: 'zoom_out', label: 'Slow zoom out', move: { scale: [1.18, 1] } },
  { id: 'pan_left', label: 'Pan left', move: { scale: [1.16, 1.16], x: [0.07, -0.07] } },
  { id: 'pan_right', label: 'Pan right', move: { scale: [1.16, 1.16], x: [-0.07, 0.07] } },
  { id: 'pan_up', label: 'Pan up', move: { scale: [1.16, 1.16], y: [0.07, -0.07] } },
  { id: 'pan_down', label: 'Pan down', move: { scale: [1.16, 1.16], y: [-0.07, 0.07] } },
  { id: 'shake', label: 'Shake', move: { scale: [1.08, 1.08] }, wave: { x: [0.012, 7.3], y: [0.016, 9.1] } },
  { id: 'zoom_shake', label: 'Shaky zoom', move: { scale: [1.06, 1.28] }, wave: { x: [0.01, 6.1], y: [0.013, 8.3] } },
  { id: 'pulse', label: 'Pulse', move: { scale: [1.05, 1.05] }, wave: { scale: [0.05, 1.5] } },
  { id: 'zoom_punch', label: 'Zoom punch', move: {}, punch: { scale: 0.25 } },
  { id: 'zoom_beat', label: 'Repeating punch', move: {}, punch: { scale: 0.15, every: 1 } },
];

export function motionOf(id: string | undefined): Motion | undefined {
  return MOTIONS.find((item) => item.id === id);
}

export interface Placement {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  /** Blur, as shares of the frame width. */
  smear?: { x: number; y: number };
  /** In degrees. */
  turn?: number;
  /** Radius of the circle that shows, where 1 reaches the corners of the frame. */
  circle?: number;
  /** Radius of round corners, as a share of the frame width. */
  corners?: number;
  /** Share that is hidden at each side. */
  hidden: { left: number; right: number; top: number; bottom: number } | null;
}

/** Slow at both ends. Opacity is not eased, because FFmpeg's fade is not. */
export function ease(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

const between = (range: Range | undefined, at: number, neutral: number) => (range ? range[0] + (range[1] - range[0]) * at : neutral);

/** How strong the blur of a move is, from 0 at both ends to 1 halfway. */
export const smearAt = (progress: number) => Math.max(0, 4 * progress * (1 - progress));
/** A card is small between these shares of the move, and slides only then. */
export const CARD_ENDS = 0.2;
/** 1 while a picture is a card. */
export const cardAt = (progress: number) => ease(Math.min(1, Math.max(0, Math.min(progress, 1 - progress) / CARD_ENDS)));

export function placeAt(move: Move, progress: number): Placement {
  const p = Math.min(1, Math.max(0, progress));
  const e = ease(move.card ? Math.min(1, Math.max(0, (p - CARD_ENDS) / (1 - 2 * CARD_ENDS))) : p);
  const hide = (side: Move['wipe'], from: Move['wipe']) => (side === from ? 1 - e : 0);
  return {
    x: between(move.x, e, 0),
    y: between(move.y, e, 0),
    scale: between(move.scale, e, 1) * (move.card ? 1 - (1 - move.card.scale) * cardAt(p) : 1),
    opacity: between(move.opacity, p, 1),
    ...(move.smear ? { smear: { x: move.smear[0] * smearAt(p), y: move.smear[1] * smearAt(p) } } : {}),
    ...(move.turn ? { turn: between(move.turn, e, 0) } : {}),
    ...(move.reveal ? { circle: 1.02 * e } : {}),
    ...(move.card ? { corners: move.card.corners * cardAt(p) } : {}),
    hidden: move.wipe
      ? { left: hide(move.wipe, 'right'), right: hide(move.wipe, 'left'), top: hide(move.wipe, 'bottom'), bottom: hide(move.wipe, 'top') }
      : null,
  };
}

/** The colour that covers everything in the middle of a dip, and whether the new clip has taken over yet. */
export function dipAt(progress: number): { opacity: number; switched: boolean } {
  return { opacity: 1 - Math.abs(2 * Math.min(1, Math.max(0, progress)) - 1), switched: progress >= 0.5 };
}

export function motionAt(motion: Motion, seconds: number, length: number): { x: number; y: number; scale: number } {
  const p = Math.min(1, Math.max(0, seconds / length));
  const wave = (range?: Range) => (range ? range[0] * Math.sin(2 * Math.PI * range[1] * seconds) : 0);
  return {
    x: between(motion.move.x, p, 0) + wave(motion.wave?.x),
    y: between(motion.move.y, p, 0) + wave(motion.wave?.y),
    scale: between(motion.move.scale, p, 1) + wave(motion.wave?.scale) + (motion.punch ? motion.punch.scale * pulseAt(seconds, motion.punch.every) : 0),
  };
}

/** Place, size and opacity of a picture on top at a moment since the start of its clip. */
export interface Keyframe {
  at: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
}

/** A straight line between two keys, and still before the first and after the last. `keys` are in order of time. */
export function keyframeAt(keys: readonly Keyframe[], seconds: number): Keyframe {
  const next = keys.findIndex((key) => key.at > seconds);
  if (next === 0) return keys[0]!;
  if (next < 0) return keys.at(-1)!;
  const [a, b] = [keys[next - 1]!, keys[next]!];
  const p = (seconds - a.at) / (b.at - a.at);
  const mix = (key: 'x' | 'y' | 'scale' | 'opacity') => a[key] + (b[key] - a[key]) * p;
  return { at: seconds, x: mix('x'), y: mix('y'), scale: mix('scale'), opacity: mix('opacity') };
}

/** Where a picture on top is at a moment. Turning and mirroring stay the same for the whole clip. */
export function layoutAt<T extends { x: number; y: number; scale: number; opacity?: number }>(layout: T, keys: readonly Keyframe[] | null | undefined, seconds: number): T {
  if (!keys || keys.length === 0) return layout;
  const { x, y, scale, opacity } = keyframeAt(keys, seconds);
  return { ...layout, x, y, scale, opacity };
}

export const VIDEO_EFFECTS = [
  { id: 'blur', label: 'Blur', amount: 0.4 },
  { id: 'sharpen', label: 'Sharpen', amount: 0.5 },
  { id: 'vignette', label: 'Dark edges', amount: 0.6 },
  { id: 'split', label: 'Color split', amount: 0.4 },
  { id: 'bars', label: 'Cinema bars', amount: 0.5 },
  { id: 'backdrop', label: 'Blurred background', amount: 0.6 },
  { id: 'focus_in', label: 'Blur that clears', amount: 0.6 },
  { id: 'focus_out', label: 'Blur that builds', amount: 0.6 },
  { id: 'glow', label: 'Glow', amount: 0.5 },
  { id: 'grain', label: 'Film grain', amount: 0.4 },
  { id: 'glitch', label: 'Glitch', amount: 0.6 },
  { id: 'light_leak', label: 'Light leak', amount: 0.6 },
  { id: 'glare', label: 'Glare', amount: 0.5 },
  { id: 'flash', label: 'Flash', amount: 0.8 },
  { id: 'flash_beat', label: 'Repeating flash', amount: 0.6 },
  { id: 'flash_black', label: 'Black flash', amount: 0.9 },
  { id: 'key_green', label: 'Green screen', amount: 0.5 },
  { id: 'key_blue', label: 'Blue screen', amount: 0.5 },
] as const;
export type VideoEffectId = (typeof VIDEO_EFFECTS)[number]['id'];

export function effectAmount(effects: readonly { id: string; amount: number }[] | undefined, id: VideoEffectId): number {
  return effects?.find((item) => item.id === id)?.amount ?? 0;
}

/** What a soft copy of the picture differs from it is added this many times. The spread is a share of the frame width. */
export const SHARPEN = { spread: 0.0008, most: 1.6 };

/** One flash a second at most. Faster ones can make people ill. */
const FLASHES = [
  { id: 'flash', color: '#ffffff' },
  { id: 'flash_beat', color: '#ffffff', every: 1 },
  { id: 'flash_black', color: '#000000' },
] as const;

/** The colours that lie over the clip at a moment, and how strong each is. */
export function flashesAt(effects: readonly { id: string; amount: number }[] | undefined, seconds: number): { color: string; opacity: number }[] {
  return FLASHES.flatMap((flash) => {
    const amount = effectAmount(effects, flash.id);
    return amount > 0 ? [{ color: flash.color, opacity: amount * pulseAt(seconds, 'every' in flash ? flash.every : undefined) }] : [];
  });
}

/** Blur that changes over the whole clip, as a share of the frame width. */
export function focusAt(effects: readonly { id: string; amount: number }[] | undefined, seconds: number, length: number): number {
  const p = Math.min(1, Math.max(0, seconds / length));
  return 0.03 * (effectAmount(effects, 'focus_in') * (1 - p) ** 2 + effectAmount(effects, 'focus_out') * p ** 2);
}

/** Light spreads from the bright parts: what is above `from` is blurred and added with the screen formula. */
export const GLOW = { from: 0.4, spread: 0.02 };
/** What the bright parts are multiplied with, and what is then added. */
export const glowLight = (amount: number) => ({ slope: amount / (1 - GLOW.from), offset: (-GLOW.from * amount) / (1 - GLOW.from) });

/** The picture of the grain is this much larger than the frame, and jumps to another place this many times a second. */
export const GRAIN = { size: 1.25, rate: 12, x: 0.618034, y: 0.754878 };

/** Where the grain is, from 0 to 1 of the room it has. */
export function grainAt(seconds: number): { x: number; y: number } {
  const step = Math.floor(seconds * GRAIN.rate + 0.001);
  return { x: (step * GRAIN.x) % 1, y: (step * GRAIN.y) % 1 };
}

/** White and black grains that are see-through. The same ones in every engine, so they come from fixed numbers. */
export function grainPicture(amount: number, frame: { width: number; height: number }): { width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer> } {
  const longest = Math.max(frame.width, frame.height);
  const [width, height] = [Math.round((960 * frame.width) / longest), Math.round((960 * frame.height) / longest)];
  const rgba = new Uint8ClampedArray(width * height * 4);
  let seed = 20_231;
  const next = () => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32;
  for (let i = 0; i < width * height; i++) {
    const value = next() + next() + next() - 1.5;
    rgba.fill(value > 0 ? 255 : 0, i * 4, i * 4 + 3);
    rgba[i * 4 + 3] = 255 * Math.min(1, Math.abs(value) * amount * 0.6);
  }
  return { width, height, rgba };
}

/**
 * Pictures of light on black, added with the screen formula. They are larger than the frame and move over it. The place is
 * from 0 to 1 of the room they have, once as a function and once as an FFmpeg expression of the seconds `T`.
 */
export const LIGHTS = [
  {
    id: 'light_leak',
    size: 1.6,
    at: (seconds: number) => ({ x: 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.11 * seconds), y: 0.5 + 0.5 * Math.sin(2 * Math.PI * 0.07 * seconds + 1) }),
    ffmpeg: { x: '0.5+0.5*sin(2*PI*0.11*T)', y: '0.5+0.5*sin(2*PI*0.07*T+1)' },
    color: (x: number, y: number): Rgb => {
      const spot = (cx: number, cy: number, r: number) => Math.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / (r * r)));
      const [a, b, c] = [spot(0.12, 0.35, 0.24), spot(0.9, 0.75, 0.26), spot(0.55, 0, 0.18)];
      return [a + 0.95 * b + 0.9 * c, 0.45 * a + 0.2 * b + 0.65 * c, 0.1 * a + 0.3 * b + 0.2 * c];
    },
  },
  {
    id: 'glare',
    size: 3,
    // Crosses the picture from left to right, and again every three seconds.
    at: (seconds: number) => ({ x: 1 - Math.min(1, ((seconds + 1e-6) % 3) / 1.2), y: 0.5 }),
    ffmpeg: { x: '1-min(1,mod(T+0.000001,3)/1.2)', y: '0.5' },
    color: (x: number, y: number): Rgb => {
      const far = (x - 0.5 + (y - 0.5) * 0.12) / 0.04;
      const light = 0.9 * Math.exp(-far * far);
      return [light, light, light];
    },
  },
] as const;

export function lightPicture({ color }: (typeof LIGHTS)[number], amount: number): { width: number; height: number; rgba: Uint8ClampedArray<ArrayBuffer> } {
  const [width, height] = [640, 360];
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const shown = color(((i % width) + 0.5) / width, (Math.floor(i / width) + 0.5) / height);
    shown.forEach((value, channel) => (rgba[i * 4 + channel] = 255 * amount * value));
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba };
}

/** Torn strips and split colours for a moment, again and again. Steps are counted from the start of the clip. */
export const GLITCH = { rate: 12, every: 18, lasts: 5, heights: [0.08, 0.05, 0.12], reach: 0.12 } as const;
/** `k` picks one of the numbers of a step. */
export const glitchNumbers = (k: number) => [0.1373, k * 0.2917, k * 0.37] as const;

export function glitchAt(amount: number, seconds: number): { split: number; strips: { y: number; height: number; x: number }[] } | null {
  const step = Math.floor(seconds * GLITCH.rate + 0.001);
  if (amount <= 0 || step % GLITCH.every >= GLITCH.lasts) return null;
  const number = (k: number) => {
    const [a, b, c] = glitchNumbers(k);
    return (step * step * a + step * b + c) % 1;
  };
  return {
    split: amount * 0.012 * (0.4 + 0.6 * number(1)),
    strips: GLITCH.heights.map((height, i) => ({ height, y: number(2 + i) * (1 - height), x: (number(5 + i) * 2 - 1) * GLITCH.reach * amount })),
  };
}

/** Effects that work on a picture on top. The others are for clips that fill the frame. */
export const isKey = (id: string) => id === 'key_green' || id === 'key_blue';
export const worksOnTop = (id: string) => id === 'split' || isKey(id);

/** A clip that does not fill the frame gets a large, blurred copy of itself behind it, this much larger than the frame. */
export const BACKDROP_SIZE = 1.25;
/** Drawn small, because nothing sharp is left of it. */
export const BACKDROP_DETAIL = 8;
/** Spread of its blur, as a share of the frame width. */
export const backdropBlur = (amount: number) => 0.006 + amount * 0.03;

export interface ScreenKey {
  /** Opacity = red, green and blue times these, plus the last. Kept between 0 and 1. */
  alpha: readonly [number, number, number, number];
  /** Opacity is 0 where the screen colour is this far above the other two. */
  limit: number;
  /** 1 for green, 2 for blue. */
  channel: 1 | 2;
}

/** Doubled this many times after the first step in FFmpeg, whose filter takes no factor above 2. */
export const KEY_DOUBLINGS = 2;
/** The screen colour is kept below this share of the sum of the other two, which removes its glow from hair and edges. */
export const SPILL_LIMIT = 0.7;

/** Takes out a green or blue screen: the more the colour stands out from the other two, the more see-through it is. */
export function screenKey(effects: readonly { id: string; amount: number }[] | undefined): ScreenKey | null {
  const green = effectAmount(effects, 'key_green');
  const amount = green || effectAmount(effects, 'key_blue');
  if (amount <= 0) return null;
  const channel = green ? 1 : 2;
  const limit = 0.5 - 0.4 * amount;
  const gain = 2 * 2 ** KEY_DOUBLINGS;
  const factor = (at: number) => (at === channel ? -gain : gain / 2);
  return { alpha: [factor(0), factor(1), factor(2), gain * limit], limit, channel };
}

/** Takes the glow of the screen out, as a colour table for FFmpeg. */
export function spillCube(channel: ScreenKey['channel']): string {
  const size = 33;
  const steps = Array.from({ length: size }, (_, i) => i / (size - 1));
  const rows = steps.flatMap((blue) =>
    steps.flatMap((green) =>
      steps.map((red) => {
        const color = [red, green, blue];
        color[channel] = Math.min(color[channel]!, SPILL_LIMIT * (red + green + blue - color[channel]!));
        return color.map((value) => value.toFixed(5)).join(' ');
      }),
    ),
  );
  return `LUT_3D_SIZE ${size}\n${rows.join('\n')}\n`;
}

/** Spread of the blur, as a share of the frame width. */
export const blurRadius = (amount: number) => amount * 0.02;
/** How far red and blue move apart, as a share of the frame width. */
export const splitShift = (amount: number) => amount * 0.015;
/** Height of each bar, as a share of the frame height. */
export const barHeight = (amount: number) => amount * 0.2;

/** Darkness at a distance from the middle, where the corners are at 1. */
export function vignetteAt(amount: number, distance: number): number {
  return amount * ease(Math.min(1, Math.max(0, (distance - 0.35) / 0.65)));
}

/** The same darkness as stops of a gradient from the middle to the corners. */
export function vignetteStops(amount: number): { at: number; opacity: number }[] {
  return Array.from({ length: 14 }, (_, i) => (i === 0 ? 0 : 0.35 + (0.65 * (i - 1)) / 12)).map((at) => ({ at, opacity: vignetteAt(amount, at) }));
}

/** Loudness or brightness from 0 to 1 while a clip fades in and out. */
export function fadeAt(seconds: number, length: number, fadeIn = 0, fadeOut = 0): number {
  const start = fadeIn > 0 ? Math.min(1, Math.max(0, seconds / fadeIn)) : 1;
  const end = fadeOut > 0 ? Math.min(1, Math.max(0, (length - seconds) / fadeOut)) : 1;
  return start * end;
}

/**
 * How a picture on top mixes with what is below. `neutral` is the colour that changes nothing, so a see-through picture is
 * first laid on that colour. For these five that gives exactly what a browser calculates, also when half see-through.
 */
export interface Blend {
  id: string;
  label: string;
  /** Name in CSS, in a canvas and in FFmpeg. */
  css: 'multiply' | 'screen' | 'overlay' | 'hard-light' | 'plus-lighter';
  canvas: 'multiply' | 'screen' | 'overlay' | 'hard-light' | 'lighter';
  ffmpeg: string;
  neutral: string;
}

export const BLENDS: readonly Blend[] = [
  { id: 'multiply', label: 'Multiply (darker)', css: 'multiply', canvas: 'multiply', ffmpeg: 'multiply', neutral: '#ffffff' },
  { id: 'screen', label: 'Screen (lighter)', css: 'screen', canvas: 'screen', ffmpeg: 'screen', neutral: '#000000' },
  { id: 'add', label: 'Add (brightest)', css: 'plus-lighter', canvas: 'lighter', ffmpeg: 'addition', neutral: '#000000' },
  { id: 'overlay', label: 'Overlay', css: 'overlay', canvas: 'overlay', ffmpeg: 'overlay', neutral: '#808080' },
  { id: 'hard_light', label: 'Hard light', css: 'hard-light', canvas: 'hard-light', ffmpeg: 'hardlight', neutral: '#808080' },
];

export function blendOf(id: string | null | undefined): Blend | undefined {
  return BLENDS.find((item) => item.id === id);
}

export interface Mask {
  id: string;
  /** Middle and size as shares of the picture. The size is a share of its shorter side. */
  x: number;
  y: number;
  size: number;
  feather?: number;
  invert?: boolean;
}

/** Distance to the edge, below 0 inside, where the shape reaches 1 from its middle. `wide` and `high` are the picture. */
type Shape = (x: number, y: number, wide: number, high: number) => number;

const box = (x: number, y: number, wide: number, high: number, round: number) => {
  const [dx, dy] = [Math.abs(x) - wide + round, Math.abs(y) - high + round];
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - round;
};

function heart(x: number, y: number): number {
  const [u, v] = [Math.abs(x) * 0.6, 0.56 - y * 0.6];
  if (u + v > 1) return (Math.hypot(u - 0.25, v - 0.75) - Math.SQRT2 / 4) / 0.6;
  const middle = 0.5 * Math.max(u + v, 0);
  return (Math.sqrt(Math.min(u * u + (v - 1) ** 2, (u - middle) ** 2 + (v - middle) ** 2)) * Math.sign(u - v)) / 0.6;
}

function star(x: number, y: number): number {
  const angle = Math.PI / 5;
  // One half of one point is enough: the others are the same, turned and mirrored.
  const turn = Math.abs(((Math.atan2(x, -y) + 11 * angle) % (2 * angle)) - angle);
  const far = Math.hypot(x, y);
  const [u, v] = [far * Math.cos(turn), far * Math.sin(turn)];
  const [bu, bv] = [0.45 * Math.cos(angle), 0.45 * Math.sin(angle)];
  const [eu, ev] = [bu - 1, bv];
  const t = Math.min(1, Math.max(0, ((u - 1) * eu + v * ev) / (eu * eu + ev * ev)));
  return Math.hypot(u - 1 - eu * t, v - ev * t) * Math.sign(-((u - 1) * ev - v * eu) || 1) * -1;
}

export const MASKS: readonly { id: string; label: string; shape: Shape }[] = [
  { id: 'circle', label: 'Circle', shape: (x, y) => Math.hypot(x, y) - 1 },
  { id: 'rectangle', label: 'Rectangle', shape: (x, y, wide, high) => box(x, y, wide, high, 0) },
  { id: 'rounded', label: 'Rounded corners', shape: (x, y, wide, high) => box(x, y, wide, high, 0.3) },
  { id: 'heart', label: 'Heart', shape: heart },
  { id: 'star', label: 'Star', shape: star },
  { id: 'half', label: 'Upper half', shape: (_x, y) => y },
];

/** The longer side of the picture of a mask. It is made larger smoothly. */
const MASK_DETAIL = 720;
/** For exports, where the thin line of a border has to stay sharp. */
export const FRAME_DETAIL = 1440;

type Turned = { flipX?: boolean; flipY?: boolean };

export interface Frame {
  corners?: number;
  border?: { color: string; width: number };
  shadow?: number;
}

/** How far a shadow reaches, as a share of the shorter side. */
const SHADOW_REACH = 0.15;

export interface FramedPicture {
  /** What the picture itself shows, or null for all of it. */
  shape: { width: number; height: number; alpha: Uint8Array } | null;
  /** Border and shadow, drawn over the picture. `margin` is how far it goes beyond the picture, as a share of the shorter side. */
  rim: { width: number; height: number; margin: number; rgba: Uint8ClampedArray<ArrayBuffer> } | null;
}

/** The shape, border and shadow of a picture on top, for every engine. */
export function framePicture(mask: Mask | null | undefined, frame: Frame | null | undefined, picture: { width: number; height: number }, turned: Turned = {}, detail = MASK_DETAIL): FramedPicture {
  const known = MASKS.find((item) => item.id === mask?.id)?.shape;
  if (!(picture.width > 0 && picture.height > 0)) return { shape: null, rim: null };
  const border = frame?.border && frame.border.width > 0 ? frame.border : null;
  const corners = known ? 0 : (frame?.corners ?? 0);
  const shadow = frame?.shadow ?? 0;
  const clear = mask && known && border ? { ...mask, feather: 0 } : mask;
  if (!border && !shadow && !corners) return { shape: maskPicture(mask, picture, turned), rim: null };

  const longest = Math.max(picture.width, picture.height);
  const width = Math.max(2, Math.round((picture.width / longest) * detail));
  const height = Math.max(2, Math.round((picture.height / longest) * detail));
  const shorter = Math.min(width, height);
  /** Points to the edge of what shows, below 0 inside. */
  const distance = (x: number, y: number) => {
    const round = (corners * shorter) / 2;
    const whole = box(x - width / 2, y - height / 2, width / 2, height / 2, round);
    if (!mask || !known) return whole;
    const reach = (mask.size * shorter) / 2;
    const [u, v] = [turned.flipX ? width - x : x, turned.flipY ? height - y : y];
    const inside = reach * known((u - mask.x * width) / reach, (v - mask.y * height) / reach, width / shorter, height / shorter);
    return Math.max(whole, mask.invert ? -inside : inside);
  };
  const share = (value: number) => Math.min(1, Math.max(0, value));
  let shape = known ? maskPicture(clear, picture, turned, detail) : null;
  if (corners > 0) {
    shape = { width, height, alpha: new Uint8Array(width * height) };
    for (let i = 0; i < shape.alpha.length; i++) shape.alpha[i] = Math.round(255 * share(0.5 - distance((i % width) + 0.5, Math.floor(i / width) + 0.5)));
  }
  if (!border && !shadow) return { shape, rim: null };

  const reach = SHADOW_REACH * shorter;
  const edge = shadow > 0 ? Math.ceil(reach) : 0;
  const [wide, high] = [width + 2 * edge, height + 2 * edge];
  const rgba = new Uint8ClampedArray(wide * high * 4);
  const color = border ? [1, 3, 5].map((at) => Number.parseInt(border.color.slice(at, at + 2), 16)) : [0, 0, 0];
  const thick = (border?.width ?? 0) * shorter;
  for (let i = 0; i < wide * high; i++) {
    const far = distance((i % wide) - edge + 0.5, Math.floor(i / wide) - edge + 0.5);
    const line = border ? share(0.5 - far) * share(far + thick + 0.5) : 0;
    // It lies around the picture, not behind it, so that it does not show through one that is see-through.
    const dark = far < reach ? shadow * share(1 - far / reach) ** 2 * share(far + 0.5) : 0;
    const alpha = line + dark * (1 - line);
    // Without a shadow every point has the colour of the border, so that its edge stays clean when it is made larger.
    color.forEach((value, channel) => (rgba[i * 4 + channel] = shadow > 0 && alpha > 0 ? (value * line) / alpha : value));
    rgba[i * 4 + 3] = 255 * alpha;
  }
  return { shape, rim: { width: wide, height: high, margin: edge / shorter, rgba } };
}

/** How much of a picture of this shape shows at every point, from 0 to 255. Null for a mask this version does not know. */
export function maskPicture(mask: Mask | null | undefined, picture: { width: number; height: number }, turned: Turned = {}, detail = MASK_DETAIL): { width: number; height: number; alpha: Uint8Array } | null {
  const shape = MASKS.find((item) => item.id === mask?.id)?.shape;
  if (!mask || !shape || !(picture.width > 0 && picture.height > 0)) return null;
  const longest = Math.max(picture.width, picture.height);
  const width = Math.max(2, Math.round((picture.width / longest) * detail));
  const height = Math.max(2, Math.round((picture.height / longest) * detail));
  const shorter = Math.min(width, height);
  const reach = (mask.size * shorter) / 2;
  const soft = Math.max(1.5 / reach, mask.feather ?? 0);
  const alpha = new Uint8Array(width * height);
  for (let row = 0; row < height; row++) {
    const v = turned.flipY ? height - row - 0.5 : row + 0.5;
    for (let column = 0; column < width; column++) {
      const u = turned.flipX ? width - column - 0.5 : column + 0.5;
      const distance = shape((u - mask.x * width) / reach, (v - mask.y * height) / reach, width / shorter, height / shorter);
      const shown = Math.min(1, Math.max(0, 0.5 - distance / soft));
      alpha[row * width + column] = Math.round(255 * (mask.invert ? 1 - shown : shown));
    }
  }
  return { width, height, alpha };
}
