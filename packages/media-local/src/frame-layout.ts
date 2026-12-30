/**
 * Frame shapes, clip framing and caption layout. Pure, because the FFmpeg export, the project store, the preview and the
 * browser export must all give the same answer.
 */
import { FONT_CHARACTERS } from './font-coverage';
import { TEXT_FONTS, type TextFont } from './text-fonts';

export { TEXT_FONTS, type TextFont };

export interface FrameSize {
  width: number;
  height: number;
}

export const FRAME_SHAPES = [
  { id: '16:9', label: 'Wide', width: 1920, height: 1080, use: 'YouTube, TV and websites' },
  { id: '9:16', label: 'Vertical', width: 1080, height: 1920, use: 'TikTok, Reels and Shorts' },
  { id: '4:5', label: 'Portrait', width: 1080, height: 1350, use: 'Instagram and Facebook feeds' },
  { id: '4:3', label: 'Classic', width: 1440, height: 1080, use: 'Slides and older screens' },
  { id: '1:1', label: 'Square', width: 1080, height: 1080, use: 'Feed posts' },
] as const;

export type FrameShapeId = (typeof FRAME_SHAPES)[number]['id'];
export const DEFAULT_FRAME_SHAPE: FrameShapeId = '16:9';

export function frameShape(id: unknown): (typeof FRAME_SHAPES)[number] | undefined {
  return FRAME_SHAPES.find((shape) => shape.id === id);
}

export function shapeOf(size: FrameSize): (typeof FRAME_SHAPES)[number] | undefined {
  return FRAME_SHAPES.find((shape) => shape.width === size.width && shape.height === size.height);
}

/** Largest zoom a clip can store. */
const MAX_ZOOM = 4;

/**
 * Zoom at which a source covers the whole frame. Zoom 1 shows the whole picture, so 1 means it already fits exactly.
 * Rounded up to a whole percent, so no thin bar is left at an edge.
 */
export function fillScale(source: FrameSize, frame: FrameSize): number {
  const ratio = (source.width * frame.height) / (source.height * frame.width);
  const zoom = Math.max(ratio, 1 / ratio);
  if (!Number.isFinite(zoom) || zoom < 1.005) return 1;
  return Math.min(MAX_ZOOM, Math.ceil(zoom * 100 - 1e-6) / 100);
}

export type CaptionStyle = 'hormozi_pop' | 'clean_lower';

/** The parts of a stored text style. Everything left out comes from the preset. */
export interface TextLook {
  font?: string;
  size?: number;
  color?: string;
  outline?: { color: string; width: number };
  box?: { color: string; opacity: number };
  upperCase?: boolean;
  highlight?: string;
  position?: { x: number; y: number };
  animation?: string;
}

export const TEXT_ANIMATIONS = [
  { id: 'fade', label: 'Fade' },
  { id: 'rise', label: 'Rise' },
  { id: 'slide', label: 'Slide in' },
  { id: 'pop', label: 'Pop' },
  { id: 'stomp', label: 'Stomp' },
  { id: 'flicker', label: 'Flicker' },
  { id: 'words', label: 'Word by word' },
  { id: 'typewriter', label: 'Typewriter' },
] as const;

/** What an animation does to a text. Times are in seconds, and shorter for a text that is on for less than half a second. */
export interface TextMove {
  fadeIn: number;
  fadeOut: number;
  /** Where it comes from: a share of the frame width, and lines. It arrives after `arrive`. */
  from?: { x: number; y: number };
  arrive?: number;
  /** Its size at moments, with a straight line between them. */
  size?: readonly (readonly [number, number])[];
  /** When it is out, like a lamp that fails. At most two in a second, because faster flashes can make people ill. */
  off?: readonly (readonly [number, number])[];
}

const MOVES: Record<string, TextMove> = {
  fade: { fadeIn: 0.25, fadeOut: 0.25 },
  rise: { fadeIn: 0.25, fadeOut: 0.25, from: { x: 0, y: 0.6 }, arrive: 0.25 },
  slide: { fadeIn: 0.25, fadeOut: 0.25, from: { x: -0.25, y: 0 }, arrive: 0.25 },
  pop: { fadeIn: 0.08, fadeOut: 0, size: [[0, 0.4], [0.14, 1.14], [0.24, 1]] },
  stomp: { fadeIn: 0.12, fadeOut: 0, size: [[0, 2.4], [0.16, 1], [0.2, 1.07], [0.25, 1]] },
  flicker: { fadeIn: 0, fadeOut: 0, off: [[0.1, 0.18], [0.36, 0.48]] },
};

export function textMove(look: TextLook | undefined, length: number): TextMove | null {
  const move = MOVES[look?.animation ?? ''];
  if (!move) return null;
  const k = Math.min(1, length / 0.5);
  const times = (pairs: readonly (readonly [number, number])[], both: boolean) => pairs.map(([a, b]) => [a * k, both ? b * k : b] as const);
  return {
    ...move,
    fadeIn: move.fadeIn * k,
    fadeOut: move.fadeOut * k,
    ...(move.arrive ? { arrive: move.arrive * k } : {}),
    ...(move.size ? { size: times(move.size, false) } : {}),
    ...(move.off ? { off: times(move.off, true) } : {}),
  };
}

/** One letter with its marks. Typing never shows half of one. */
const LETTERS = /\P{M}(?:\p{M}|\u200d)*|\p{M}+/gu;
export const lettersOf = (text: string): string[] => text.match(LETTERS) ?? [];

/** Seconds between two letters of the typewriter, in whole hundredths. Long texts are typed faster, to be read in time. */
export function typingStep(text: string, length: number): number {
  const count = lettersOf(text.replace(/\s/g, '')).length;
  return Math.max(1, Math.floor(Math.min(6, (length * 60) / Math.max(1, count)))) / 100;
}

export interface CaptionLayout {
  /** Every length below is measured on a frame of this size, whose short side is 1080. Scale it to the real frame. */
  frameWidth: number;
  frameHeight: number;
  font: TextFont;
  family: string;
  weight: number;
  /** Height of a line, which is what FFmpeg calls the font size. */
  lineHeight: number;
  /** Size of the letters, which is what a browser calls the font size. */
  fontSize: number;
  /** Top of a line to its baseline. */
  ascent: number;
  outline: number;
  shadow: number;
  shadowOpacity: number;
  side: number;
  bottom: number;
  color: string;
  outlineColor: string;
  box: { color: string; opacity: number; padding: number } | null;
  highlight: string | null;
  /** Middle of the text on the same frame. Null puts it `bottom` above the lower edge. */
  middle: { x: number; y: number } | null;
}

const CAPTION_STYLES = {
  hormozi_pop: { font: 'montserrat', lineHeight: 80, outline: 4, shadow: 2, shadowOpacity: 105 / 255, side: 80, bottom: 120 },
  clean_lower: { font: 'inter', lineHeight: 45, outline: 2, shadow: 1, shadowOpacity: 127 / 255, side: 40, bottom: 60 },
} as const;

/**
 * TikTok and Reels put their own text and buttons over a vertical video. Meta asks for the bottom 35 percent to stay
 * clear, which also covers TikTok's caption area, and TikTok's buttons take about 140 pixels on the right.
 */
const VERTICAL_BOTTOM = 680;
const VERTICAL_SIDE = 150;
/** Vertical and square videos fill the width of a phone, so the same text needs to be larger in the frame. */
const NARROW_TEXT = 4 / 3;

export function textFont(id: string | undefined, preset: CaptionStyle = 'hormozi_pop'): TextFont {
  return TEXT_FONTS.find((font) => font.id === id) ?? TEXT_FONTS.find((font) => font.id === CAPTION_STYLES[preset].font)!;
}

export function captionLayout(preset: CaptionStyle, frame: FrameSize, look: TextLook = {}): CaptionLayout {
  const style = CAPTION_STYLES[preset];
  const own = textFont(undefined, preset);
  const font = textFont(look.font, preset);
  const unit = Math.min(frame.width, frame.height) / 1080;
  const vertical = frame.height / frame.width > 1.5;
  const size = (frame.width > frame.height ? 1 : NARROW_TEXT) * (look.size ?? 1);
  const fontSize = ((style.lineHeight * size) / (own.ascent + own.descent)) * (font === own ? 1 : font.size / own.size);
  const lineHeight = fontSize * (font.ascent + font.descent);
  const frameWidth = Math.round(frame.width / unit);
  const frameHeight = Math.round(frame.height / unit);
  return {
    frameWidth,
    frameHeight,
    font,
    family: font.family,
    weight: font.weight,
    lineHeight,
    fontSize,
    ascent: fontSize * font.ascent,
    outline: style.outline * size * (look.outline?.width ?? 1),
    shadow: look.box ? 0 : style.shadow * size,
    shadowOpacity: style.shadowOpacity,
    side: vertical ? VERTICAL_SIDE : style.side,
    bottom: vertical ? VERTICAL_BOTTOM : style.bottom,
    color: look.color ?? '#ffffff',
    outlineColor: look.outline?.color ?? '#000000',
    box: look.box ? { ...look.box, padding: fontSize * 0.2 } : null,
    highlight: look.highlight ?? null,
    middle: look.position ? { x: look.position.x * frameWidth, y: look.position.y * frameHeight } : null,
  };
}

/** Text of its own starts in the middle of the frame. */
export function titleLayout(frame: FrameSize, look: TextLook = {}): CaptionLayout {
  return captionLayout('hormozi_pop', frame, { position: { x: 0.5, y: 0.5 }, ...look });
}

export function shownText(text: string, look?: TextLook): string {
  return look?.upperCase ? text.toUpperCase() : text;
}

/** When each word is said, as shares of the time of a caption. Speech gives no times for words, so longer words get more. */
export function wordShares(text: string): { start: number; end: number }[] {
  const lengths = text.split(/\s+/).filter(Boolean).map((word) => word.length + 2);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let at = 0;
  return lengths.map((length) => {
    const start = at / total;
    at += length;
    return { start, end: at / total };
  });
}

/**
 * Breaks a caption into the lines libass would: fill each line, then move single words down while that makes two
 * neighbouring lines more equal.
 */
export function wrapCaption(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[][] = [[]];
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const line = lines[lines.length - 1]!;
      if (line.length > 0 && measure([...line, word].join(' ')) > maxWidth) lines.push([word]);
      else line.push(word);
    }
    const width = (words: string[]) => measure(words.join(' '));
    for (let moved = true; moved; ) {
      moved = false;
      for (let i = 0; i + 1 < lines.length; i++) {
        const [upper, lower] = [lines[i]!, lines[i + 1]!];
        if (upper.length < 2) continue;
        const shorter = upper.slice(0, -1);
        const longer = [upper[upper.length - 1]!, ...lower];
        if (Math.abs(width(shorter) - width(longer)) >= Math.abs(width(upper) - width(lower))) continue;
        lines[i] = shorter;
        lines[i + 1] = longer;
        moved = true;
      }
    }
    return lines.map((words) => words.join(' '));
  });
}

const covered = new Map<string, Set<number>>();
function charactersOf(id: string): Set<number> {
  let found = covered.get(id);
  if (!found) {
    covered.set(id, (found = new Set()));
    const parts = (FONT_CHARACTERS[id] ?? '').split(' ').map((part) => Number.parseInt(part, 36));
    let at = 0;
    for (let i = 0; i + 1 < parts.length; i += 2) {
      at += parts[i]!;
      for (let n = 0; n < parts[i + 1]!; n++) found.add(at++);
    }
  }
  return found;
}

/** Hebrew, Arabic and other writing from right to left. Cutting such a line in pieces would put them in the wrong order. */
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/**
 * A text in pieces that are each drawn with one font. A letter that the chosen font lacks comes, with its marks, from the
 * nearest font that ships with the app, so it looks the same everywhere. What none of them has is left to the computer.
 */
export function fontRuns(text: string, font: TextFont): { text: string; font: TextFont }[] {
  if (RIGHT_TO_LEFT.test(text)) return [{ text, font }];
  const byId = (id: string) => TEXT_FONTS.find((item) => item.id === id)!;
  const order: TextFont[] = [...new Set<TextFont>([font, byId(font.like), byId(byId(font.like).like), ...TEXT_FONTS])];
  const runs: { text: string; font: TextFont }[] = [];
  for (const letter of lettersOf(text)) {
    const codes = [...letter].map((part) => part.codePointAt(0)!);
    const last = runs.at(-1);
    const has = (item: TextFont) => codes.every((code) => code < 0x20 || charactersOf(item.id).has(code));
    const drawn = /\s/.test(letter) ? (last?.font ?? font) : (order.find(has) ?? font);
    if (last?.font === drawn) last.text += letter;
    else runs.push({ text: letter, font: drawn });
  }
  return runs;
}

/** Letters of `font` at this size look as large as those of the chosen font. */
export const runFontSize = (layout: CaptionLayout, font: TextFont) => (layout.fontSize * font.size) / layout.font.size;

/** Every font a text needs. */
export function fontsFor(text: string, look: TextLook | undefined, font: TextFont): TextFont[] {
  return [...new Set([font, ...fontRuns(shownText(text, look), font).map((run) => run.font)])];
}
