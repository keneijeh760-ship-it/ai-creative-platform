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

export interface CaptionLayout {
  /** Every length below is measured on a frame of this size, whose short side is 1080. Scale it to the real frame. */
  frameWidth: number;
  frameHeight: number;
  family: string;
  weight: number;
  /** ASS and libass size a font by ascent plus descent. This is also the distance between lines. */
  lineHeight: number;
  /** The same size as CSS and canvas measure it. */
  fontSize: number;
  /** From the top of a line to its baseline. */
  ascent: number;
  outline: number;
  shadow: number;
  shadowOpacity: number;
  /** Clear space on the left and on the right. */
  side: number;
  /** Clear space under the last line. */
  bottom: number;
}

/**
 * Ascent and descent come from the font files, in units of 1/2048 of the font size. Both fonts ship with the app, in
 * `packages/media-local/fonts`: they have the naira sign and every letter of Yoruba, Igbo and Hausa, and each platform
 * draws the same text. The family is the name inside the file, which is how FFmpeg finds it.
 */
const CAPTION_STYLES = {
  hormozi_pop: { family: 'Montserrat Black', weight: 900, lineHeight: 80, ascent: 2271, descent: 928, outline: 4, shadow: 2, shadowOpacity: 105 / 255, side: 80, bottom: 120 },
  clean_lower: { family: 'Inter', weight: 400, lineHeight: 45, ascent: 1984, descent: 494, outline: 2, shadow: 1, shadowOpacity: 127 / 255, side: 40, bottom: 60 },
} as const;

/**
 * TikTok and Reels put their own text and buttons over a vertical video. Meta asks for the bottom 35 percent to stay
 * clear, which also covers TikTok's caption area, and TikTok's buttons take about 140 pixels on the right.
 */
const VERTICAL_BOTTOM = 680;
const VERTICAL_SIDE = 150;
/** Vertical and square videos fill the width of a phone, so the same text needs to be larger in the frame. */
const NARROW_TEXT = 4 / 3;

export function captionLayout(preset: CaptionStyle, frame: FrameSize): CaptionLayout {
  const style = CAPTION_STYLES[preset];
  const unit = Math.min(frame.width, frame.height) / 1080;
  const vertical = frame.height / frame.width > 1.5;
  const size = frame.width > frame.height ? 1 : NARROW_TEXT;
  const lineHeight = style.lineHeight * size;
  const fontSize = (lineHeight * 2048) / (style.ascent + style.descent);
  return {
    frameWidth: Math.round(frame.width / unit),
    frameHeight: Math.round(frame.height / unit),
    family: style.family,
    weight: style.weight,
    lineHeight,
    fontSize,
    ascent: (fontSize * style.ascent) / 2048,
    outline: style.outline * size,
    shadow: style.shadow * size,
    shadowOpacity: style.shadowOpacity,
    side: vertical ? VERTICAL_SIDE : style.side,
    bottom: vertical ? VERTICAL_BOTTOM : style.bottom,
  };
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
