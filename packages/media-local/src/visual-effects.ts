/**
 * Filters, transitions, movements and picture effects. Pure, with no imports, because the preview, the browser export and
 * the FFmpeg export must all give the same answer. Everything is data: the browser works a value out for each frame, and
 * the FFmpeg export writes the same numbers as an expression.
 */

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
  group: 'Clean' | 'Warm' | 'Cool' | 'Film' | 'Mood' | 'Black and white';
  matrix: ColorMatrix;
}

const filter = (id: string, label: string, group: Filter['group'], made: Recipe): Filter => ({ id, label, group, matrix: recipe(made) });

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
];

const IDENTITY: ColorMatrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export interface LookSettings {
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
  /** Uncovers the picture from this side. */
  wipe?: 'left' | 'right' | 'top' | 'bottom';
}

export interface Transition {
  id: string;
  label: string;
  group: 'Basic' | 'Slide' | 'Wipe' | 'Zoom';
  incoming: Move;
  outgoing?: Move;
  /** Goes to this colour in the first half and comes back from it in the second. */
  dip?: string;
}

const FADE: Range = [0, 1];

export const TRANSITIONS: readonly Transition[] = [
  { id: 'dissolve', label: 'Dissolve', group: 'Basic', incoming: { opacity: FADE } },
  { id: 'dip_black', label: 'Through black', group: 'Basic', incoming: {}, dip: '#000000' },
  { id: 'dip_white', label: 'White flash', group: 'Basic', incoming: {}, dip: '#ffffff' },
  { id: 'slide_left', label: 'Slide left', group: 'Slide', incoming: { x: [1, 0] } },
  { id: 'slide_right', label: 'Slide right', group: 'Slide', incoming: { x: [-1, 0] } },
  { id: 'slide_up', label: 'Slide up', group: 'Slide', incoming: { y: [1, 0] } },
  { id: 'slide_down', label: 'Slide down', group: 'Slide', incoming: { y: [-1, 0] } },
  { id: 'push_left', label: 'Push left', group: 'Slide', incoming: { x: [1, 0] }, outgoing: { x: [0, -1] } },
  { id: 'push_right', label: 'Push right', group: 'Slide', incoming: { x: [-1, 0] }, outgoing: { x: [0, 1] } },
  { id: 'push_up', label: 'Push up', group: 'Slide', incoming: { y: [1, 0] }, outgoing: { y: [0, -1] } },
  { id: 'wipe_right', label: 'Wipe right', group: 'Wipe', incoming: { wipe: 'left' } },
  { id: 'wipe_left', label: 'Wipe left', group: 'Wipe', incoming: { wipe: 'right' } },
  { id: 'wipe_down', label: 'Wipe down', group: 'Wipe', incoming: { wipe: 'top' } },
  { id: 'wipe_up', label: 'Wipe up', group: 'Wipe', incoming: { wipe: 'bottom' } },
  { id: 'zoom_through', label: 'Zoom through', group: 'Zoom', incoming: { opacity: FADE, scale: [0.6, 1] }, outgoing: { scale: [1, 1.6] } },
  { id: 'zoom_out', label: 'Zoom out', group: 'Zoom', incoming: { opacity: FADE, scale: [1.5, 1] } },
  { id: 'grow', label: 'Grow', group: 'Zoom', incoming: { scale: [0.02, 1] } },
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
}

export const MOTIONS: readonly Motion[] = [
  { id: 'zoom_in', label: 'Slow zoom in', move: { scale: [1, 1.18] } },
  { id: 'zoom_out', label: 'Slow zoom out', move: { scale: [1.18, 1] } },
  { id: 'pan_left', label: 'Pan left', move: { scale: [1.16, 1.16], x: [0.07, -0.07] } },
  { id: 'pan_right', label: 'Pan right', move: { scale: [1.16, 1.16], x: [-0.07, 0.07] } },
  { id: 'pan_up', label: 'Pan up', move: { scale: [1.16, 1.16], y: [0.07, -0.07] } },
  { id: 'pan_down', label: 'Pan down', move: { scale: [1.16, 1.16], y: [-0.07, 0.07] } },
  { id: 'shake', label: 'Shake', move: { scale: [1.08, 1.08] }, wave: { x: [0.012, 7.3], y: [0.016, 9.1] } },
  { id: 'pulse', label: 'Pulse', move: { scale: [1.05, 1.05] }, wave: { scale: [0.05, 1.5] } },
];

export function motionOf(id: string | undefined): Motion | undefined {
  return MOTIONS.find((item) => item.id === id);
}

export interface Placement {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  /** Share that is hidden at each side. */
  hidden: { left: number; right: number; top: number; bottom: number } | null;
}

/** Slow at both ends. Opacity is not eased, because FFmpeg's fade is not. */
export function ease(progress: number): number {
  return progress * progress * (3 - 2 * progress);
}

const between = (range: Range | undefined, at: number, neutral: number) => (range ? range[0] + (range[1] - range[0]) * at : neutral);

export function placeAt(move: Move, progress: number): Placement {
  const p = Math.min(1, Math.max(0, progress));
  const e = ease(p);
  const hide = (side: Move['wipe'], from: Move['wipe']) => (side === from ? 1 - e : 0);
  return {
    x: between(move.x, e, 0),
    y: between(move.y, e, 0),
    scale: between(move.scale, e, 1),
    opacity: between(move.opacity, p, 1),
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
    scale: between(motion.move.scale, p, 1) + wave(motion.wave?.scale),
  };
}

export const VIDEO_EFFECTS = [
  { id: 'blur', label: 'Blur', amount: 0.4 },
  { id: 'vignette', label: 'Dark edges', amount: 0.6 },
  { id: 'split', label: 'Color split', amount: 0.4 },
  { id: 'bars', label: 'Cinema bars', amount: 0.5 },
  { id: 'backdrop', label: 'Blurred background', amount: 0.6 },
  { id: 'key_green', label: 'Green screen', amount: 0.5 },
  { id: 'key_blue', label: 'Blue screen', amount: 0.5 },
] as const;
export type VideoEffectId = (typeof VIDEO_EFFECTS)[number]['id'];

export function effectAmount(effects: readonly { id: string; amount: number }[] | undefined, id: VideoEffectId): number {
  return effects?.find((item) => item.id === id)?.amount ?? 0;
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
