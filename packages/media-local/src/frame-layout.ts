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
  highlightBox?: string;
  wordsShown?: number;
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
  { id: 'words', label: 'Build up word by word' },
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
  /** Behind the word that is being said. */
  highlightBox: { color: string; padding: number } | null;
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
    highlightBox: look.highlightBox ? { color: look.highlightBox, padding: fontSize * 0.12 } : null,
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

export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** The same as the stored `TextMark`. */
export interface WordMark {
  from: number;
  to: number;
  color?: string;
  font?: string;
  size?: number;
}

/** A text with its times and what is known about its words. */
export interface TextPart {
  startSeconds: number;
  endSeconds: number;
  text: string;
  wordStarts?: readonly number[];
  marks?: readonly WordMark[];
}

/** When each word is said, as shares of the time of a caption, for a text without known times. Longer words get more. */
export function wordShares(text: string): { start: number; end: number }[] {
  const lengths = wordsOf(text).map((word) => word.length + 2);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let at = 0;
  return lengths.map((length) => {
    const start = at / total;
    at += length;
    return { start, end: at / total };
  });
}

/** Two words are never said at the same moment, or the first one would not be seen. */
const SHORTEST_WORD = 0.06;

/** When each word of a text begins, in seconds since the text appeared. The first is there from the start. */
export function wordTimes(part: TextPart): number[] {
  const { startSeconds, endSeconds, text, wordStarts } = part;
  const length = endSeconds - startSeconds;
  const shares = wordShares(text);
  const count = shares.length;
  const known = wordStarts?.length === count ? wordStarts : null;
  const least = Math.min(SHORTEST_WORD, length / count / 2);
  let last = 0;
  return shares.map((share, i) => {
    if (i === 0) return 0;
    const at = known ? known[i]! - startSeconds : share.start * length;
    return (last = Math.max(last + least, Math.min(at, length - (count - i) * least)));
  });
}

/** What the marks say about one word. A later mark wins. */
export function markOf(marks: readonly WordMark[] | undefined, word: number): Omit<WordMark, 'from' | 'to'> {
  const found: Omit<WordMark, 'from' | 'to'> = {};
  for (const { from, to, ...look } of marks ?? []) if (word >= from && word <= to) Object.assign(found, look);
  return found;
}

/** Some of the words of a text, from `from` up to but not including `to`, with their times and marks. */
export function sliceWords(part: TextPart, from: number, to: number): Pick<TextPart, 'text' | 'wordStarts' | 'marks'> {
  const words = wordsOf(part.text);
  const marks = (part.marks ?? []).flatMap((mark) => (mark.to < from || mark.from >= to ? [] : [{ ...mark, from: Math.max(0, mark.from - from), to: Math.min(to - 1, mark.to) - from }]));
  return {
    text: words.slice(from, to).join(' '),
    ...(part.wordStarts?.length === words.length ? { wordStarts: part.wordStarts.slice(from, to) } : {}),
    ...(marks.length > 0 ? { marks } : {}),
  };
}

/** Moves and stretches every time of a caption, also those of its words. */
export function retimePart<Part extends TextPart>(part: Part, by: number, shift = 0): Part {
  const at = (seconds: number) => Math.max(0, seconds * by + shift);
  return { ...part, startSeconds: at(part.startSeconds), endSeconds: at(part.endSeconds), ...(part.wordStarts ? { wordStarts: part.wordStarts.map(at) } : {}) };
}

/**
 * Cuts a caption in two at a moment. Words with known times go to the side they are said on. Without them the whole text
 * shows on both sides.
 */
export function cutPart<Part extends TextPart>(part: Part, at: number): { before: Part | null; after: Part | null } {
  if (at <= part.startSeconds) return { before: null, after: part };
  if (at >= part.endSeconds) return { before: part, after: null };
  const [before, after] = [{ ...part, endSeconds: at }, { ...part, startSeconds: at }];
  const { wordStarts } = part;
  const count = wordsOf(part.text).length;
  if (wordStarts?.length !== count) return { before, after };
  const said = wordStarts.filter((start) => start < at - 1e-6).length;
  const half = (whole: Part, from: number, to: number): Part | null => {
    if (from >= to) return null;
    const { marks: _marks, ...rest } = whole;
    return { ...(rest as Part), ...sliceWords(part, from, to) };
  };
  // The first word is on from the start of the caption, whatever its own time says.
  return { before: half(before, 0, Math.max(1, said)), after: half(after, Math.max(1, said), count) };
}

/** The texts a caption is shown as, one after another: itself, or a few words at a time. */
export function shownParts(part: TextPart, look?: TextLook): TextPart[] {
  const count = wordsOf(part.text).length;
  const step = look?.wordsShown;
  if (!step || count <= step) return [part];
  const times = wordTimes(part);
  const starts = times.map((at) => part.startSeconds + at);
  return Array.from({ length: Math.ceil(count / step) }, (_, i) => ({
    ...sliceWords({ ...part, wordStarts: starts }, i * step, Math.min(count, (i + 1) * step)),
    startSeconds: starts[i * step]!,
    endSeconds: starts[(i + 1) * step] ?? part.endSeconds,
  }));
}

export const titlePart = ({ startSeconds, durationSeconds, text, marks }: { startSeconds: number; durationSeconds: number; text: string; marks?: readonly WordMark[] }): TextPart => ({
  startSeconds,
  endSeconds: startSeconds + durationSeconds,
  text,
  ...(marks ? { marks } : {}),
});

/** What a caption shows at a moment, on the clock of its cues. */
export function captionAt(cues: readonly TextPart[], look: TextLook | undefined, seconds: number): TextPart | undefined {
  const at = (part: TextPart) => seconds >= part.startSeconds && seconds < part.endSeconds;
  const cue = cues.find(at);
  return cue && shownParts(cue, look).find(at);
}

/** Breaks a caption into the lines libass would. See `wrapWords`. */
export function wrapCaption(text: string, maxWidth: number, measure: (line: string) => number): string[] {
  return text.split('\n').flatMap((paragraph) => wrapWords(wordsOf(paragraph), maxWidth, (words) => measure(words.join(' '))).map((words) => words.join(' ')));
}

/** Fills each line, then moves single words down while that makes two neighbouring lines more equal. */
export function wrapWords<Word>(words: readonly Word[], maxWidth: number, width: (line: Word[]) => number): Word[][] {
    const lines: Word[][] = [[]];
    for (const word of words) {
      const line = lines[lines.length - 1]!;
      if (line.length > 0 && width([...line, word]) > maxWidth) lines.push([word]);
      else line.push(word);
    }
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
    return lines;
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
export const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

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

/** One word in pieces that are each drawn with one font at one size. */
export function wordRuns(layout: CaptionLayout, word: string, look: Omit<WordMark, 'from' | 'to'> = {}): { text: string; font: TextFont; size: number }[] {
  return fontRuns(word, markedFont(look.font, layout.font)).map((run) => ({ ...run, size: runFontSize(layout, run.font) * (look.size ?? 1) }));
}
const markedFont = (id: string | undefined, font: TextFont) => TEXT_FONTS.find((item) => item.id === id) ?? font;

/** Every font a text needs. */
export function fontsFor(text: string, look: TextLook | undefined, font: TextFont, marks?: readonly WordMark[]): TextFont[] {
  return [...new Set([font, ...wordsOf(shownText(text, look)).flatMap((word, i) => fontRuns(word, markedFont(markOf(marks, i).font, font)).map((run) => run.font))])];
}
