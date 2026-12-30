/**
 * Frame shapes, clip framing and caption layout. Pure, with no imports, because the FFmpeg export, the project store,
 * the preview and the browser export must all give the same answer.
 */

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

/** The fonts that ship with the app. `ascent` and `descent` are the numbers FFmpeg sizes text by, for 1 em. */
export const TEXT_FONTS = [
  { id: 'montserrat', label: 'Montserrat', family: 'Montserrat Black', file: 'Montserrat-Black.ttf', weight: 900, ascent: 2271 / 2048, descent: 928 / 2048, size: 1 },
  { id: 'inter', label: 'Inter', family: 'Inter', file: 'Inter-Regular.ttf', weight: 400, ascent: 1984 / 2048, descent: 494 / 2048, size: 1 },
  { id: 'anton', label: 'Anton', family: 'Anton', file: 'Anton-Regular.ttf', weight: 400, ascent: 2876 / 2048, descent: 674 / 2048, size: 1.1 },
  { id: 'fira', label: 'Fira Condensed', family: 'Fira Sans Condensed ExtraBold', file: 'FiraSansCondensed-ExtraBold.ttf', weight: 800, ascent: 0.935, descent: 0.265, size: 1.15 },
  { id: 'unbounded', label: 'Unbounded', family: 'Unbounded ExtraBold', file: 'Unbounded-ExtraBold.ttf', weight: 800, ascent: 1.262, descent: 0.286, size: 0.85 },
  { id: 'playpen', label: 'Playpen', family: 'Playpen Sans Bold', file: 'PlaypenSans-Bold.ttf', weight: 700, ascent: 1.294, descent: 0.502, size: 1 },
  { id: 'serif', label: 'Noto Serif', family: 'Noto Serif Display ExtraBold', file: 'NotoSerifDisplay-ExtraBold.ttf', weight: 800, ascent: 1.069, descent: 0.293, size: 1.1 },
  { id: 'andika', label: 'Andika', family: 'Andika', file: 'Andika-Bold.ttf', weight: 700, ascent: 2500 / 2048, descent: 800 / 2048, size: 1 },
] as const;
export type TextFont = (typeof TEXT_FONTS)[number];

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
  { id: 'words', label: 'Word by word' },
] as const;
/** Length of a fade or a rise. */
export const TEXT_ANIMATION_SECONDS = 0.25;
/** How far text rises, in lines. */
export const TEXT_RISE = 0.6;

export interface CaptionLayout {
  /** Every length below is measured on a frame of this size, whose short side is 1080. Scale it to the real frame. */
  frameWidth: number;
  frameHeight: number;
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
