import type { FontFile } from './font-file';
import {
  bend,
  blendColors,
  type CaptionLayout,
  captionLayout,
  type CaptionStyle,
  drawnLook,
  fontsFor,
  type FrameSize,
  gradientSpan,
  lettersOf,
  markOf,
  RIGHT_TO_LEFT,
  shownText,
  type TextFont,
  type TextLook,
  textMove,
  titleLayout,
  typingStep,
  type WordMark,
  wordRuns,
  wordsOf,
  wordTimes,
  wrapWords,
} from './frame-layout';
import type { Graphic } from './graphics';
import { type AssShape, graphicTracks } from './graphics-ass';

export interface AssCaptionCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
  /** Whole time of the text, when this cue is only the part of it inside a section. */
  whole?: { startSeconds: number; endSeconds: number };
  /** On the same clock as the cue. */
  wordStarts?: readonly number[];
  marks?: readonly WordMark[];
}

export interface AssCaptionTrack {
  /** `title` is text of its own, drawn over the captions. */
  preset: CaptionStyle | 'title';
  cues: AssCaptionCue[];
  style?: TextLook;
  /** Makes a mark or a card of the one cue of this track. */
  graphic?: Graphic;
  /** Drawn instead of text. */
  shape?: AssShape;
}

function assTimestamp(seconds: number): string {
  // Work in whole centiseconds so 1.999 rounds to 2.00 instead of the invalid 1.100.
  const total = Math.round(Math.max(0, seconds) * 100);
  const hours = Math.floor(total / 360_000);
  const minutes = Math.floor((total % 360_000) / 6_000);
  const secs = Math.floor((total % 6_000) / 100);
  const centis = total % 100;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function escapeAss(text: string): string {
  return text.replace(/[{}\\]/g, '\\$&').replace(/\n/g, '\\N');
}

/** Three decimals at most, without trailing zeros. */
const num = (value: number) => String(Number(value.toFixed(3)));
const hex = (value: number) => Math.round(value).toString(16).toUpperCase().padStart(2, '0');
/** ASS writes blue first, and stores transparency instead of opacity. */
const bgr = (color: string) => `${color.slice(5, 7)}${color.slice(3, 5)}${color.slice(1, 3)}`.toUpperCase();
const colour = (color: string, opacity = 1) => `&H${hex((1 - opacity) * 255)}${bgr(color)}`;

const layoutFor = (track: AssCaptionTrack, frame: FrameSize) =>
  track.preset === 'title' ? titleLayout(frame, track.style) : captionLayout(track.preset, frame, track.style);

export function captionFamilies(tracks: AssCaptionTrack[]): Set<string> {
  return new Set(
    tracks.flatMap((track) => {
      const { font } = layoutFor(track, { width: 1920, height: 1080 });
      return track.cues.flatMap((cue) => fontsFor(cue.text, track.style, font, cue.marks)).map(({ family }) => family);
    }),
  );
}

function styleLine(name: string, layout: CaptionLayout): string {
  const { box } = layout;
  const shadow = colour('#000000', layout.shadowOpacity);
  // With a box, the outline colour paints the box and its width is the space around the letters.
  const edge = box ? colour(box.color, box.opacity) : colour(layout.outlineColor);
  const colours = `${colour(layout.color)},&H000000FF,${edge},${box ? '&HFF000000' : shadow}`;
  const edges = `${box ? 3 : 1},${num(box ? box.padding : layout.outline)},${num(layout.shadow)}`;
  const margins = `${layout.side},${layout.side},${layout.bottom}`;
  return `Style: ${name},${layout.family},${num(layout.lineHeight)},${colours},${layout.weight > 400 ? 1 : 0},0,0,0,100,100,${num(layout.spacing)},${num(-layout.angle)},${edges},${layout.middle ? 5 : 2},${margins},1`;
}

/** Width of a line of text in one font, for 1 em. */
export interface MeasureText {
  (text: string, font: TextFont): number;
  /** The font itself, for what is drawn as shapes. */
  file?(font: TextFont): FontFile | undefined;
}

const fontTags = (font: TextFont, size: number) => `\\fn${font.family}\\fs${num(size * (font.ascent + font.descent))}\\b${font.weight > 400 ? 1 : 0}`;

/** How a word is written into an event. */
interface Pen {
  measure?: MeasureText;
  /** Emoji are drawn, and not only given room. The colour is what the letters after them go back to. */
  color?: string;
  /** Emoji have the box of the text behind them. */
  boxed?: boolean;
  /** Edge and shadow of the text, which emoji do not have. */
  edge?: string;
}

const edgeOf = (layout: CaptionLayout) => `\\bord${num(layout.box ? layout.box.padding : layout.outline)}\\shad${num(layout.shadow)}`;

/** libass moves a turned text with a shadow away from its place. This is the way back, for a turn clockwise in degrees. */
function shadowShift({ shadow }: CaptionLayout, angle: number): { x: number; y: number } {
  const [sin, cos] = [Math.sin((angle * Math.PI) / 180), Math.cos((angle * Math.PI) / 180)];
  return { x: shadow * (1 - cos + sin), y: shadow * (1 - cos - sin) };
}

/** An emoji as filled shapes inside the line. libass has no colour fonts, and this moves, turns and fades with the text. */
function drawEmoji(text: string, font: TextFont, size: number, layout: CaptionLayout, pen: Pen): string {
  const file = pen.measure?.file?.(font);
  if (!file) return `{${fontTags(font, size)}}${escapeAss(text)}{${fontTags(layout.font, layout.fontSize)}}`;
  const up = size * font.ascent;
  const tall = size * (font.ascent + font.descent);
  const gap = pen.measure!('\u00a0', layout.font) * layout.fontSize;
  const jump = (width: number) => `{\\p0\\fsp${num(width - gap)}}\\h`;
  // In a tilted line it keeps a shadow that is not seen, because that moves the letters beside it too.
  const tilted = layout.angle !== 0 && layout.shadow > 0 && pen.edge === undefined;
  const bare = tilted ? '\\bord0\\4a&HFF&' : '\\bord0\\shad0';
  let out = '';
  for (const { advance, layers } of file.emoji(text)) {
    const wide = advance * size;
    // Points in two corners make every shape as large as the emoji, so that all of them start in the same place.
    const frame = `m 0 0 l 0 0 0 0 m ${num(wide)} ${num(tall)} l ${num(wide)} ${num(tall)} ${num(wide)} ${num(tall)}`;
    const shapes = pen.color ? layers.map((layer) => ({ ...layer, path: file.outline(layer.glyph, ([x, y]) => [x * size, up - y * size]) })) : [];
    const start = `\\pbo${num(size * font.descent)}\\p1`;
    const pieces = [
      ...(pen.boxed || shapes.length === 0 ? [`{${pen.boxed ? '' : bare}${start}}${frame}`] : []),
      ...shapes.map(({ color, opacity, path }) => `{${bare}${pen.boxed ? '\\3a&HFF&' : ''}\\1c&H${bgr(color)}&\\1a&H${hex((1 - opacity) * 255)}&${start}}${frame} ${path}`),
    ];
    out += pieces.join(jump(-wide));
    if (layout.spacing !== 0) out += jump(layout.spacing);
    const alpha = pen.boxed && layout.box ? `\\3a&H${hex((1 - layout.box.opacity) * 255)}&` : '';
    out += `{\\p0\\pbo0\\fsp${num(layout.spacing)}${pen.edge ?? edgeOf(layout)}${tilted ? `\\4a&H${hex((1 - layout.shadowOpacity) * 255)}&` : ''}${alpha}${pen.color ? `\\1c&H${bgr(pen.color)}&\\1a&H00&` : ''}}`;
  }
  return out;
}

/** A word for libass. Pieces in another font or size name them, and then go back to those of the text. */
function written(word: string, layout: CaptionLayout, look: ReturnType<typeof markOf>, pen: Pen): string {
  return wordRuns(layout, word, look)
    .map((run) =>
      run.font.id === 'emoji'
        ? drawEmoji(run.text, run.font, run.size, layout, pen)
        : run.font === layout.font && run.size === layout.fontSize
          ? escapeAss(run.text)
          : `{${fontTags(run.font, run.size)}}${escapeAss(run.text)}{${fontTags(layout.font, layout.fontSize)}}`,
    )
    .join('');
}

/** A letter in its place, as the preview draws it. */
interface PlacedLetter {
  text: string;
  font: TextFont;
  size: number;
  word: number;
  left: number;
  width: number;
  base: number;
}

interface PlacedText {
  text: string;
  height: number;
  /** Width of the widest line. */
  widest: number;
  bases: number[];
  letters: PlacedLetter[];
  /** Pieces of one font and size, and the spaces between words. */
  spans: { left: number; width: number; top: number; bottom: number }[];
}

/** The lines as the preview breaks them, for a text that libass would break in another way, with the place of every letter. */
function broken(text: string, layout: CaptionLayout, marks: AssCaptionCue['marks'], measure: MeasureText): PlacedText {
  const space = measure(' ', layout.font) * layout.fontSize + layout.spacing;
  let index = 0;
  const lines = text.split('\n').flatMap((paragraph) => {
    const words = wordsOf(paragraph).map((word) => {
      const runs = wordRuns(layout, word, markOf(marks, index));
      return { word, index: index++, runs, width: runs.reduce((sum, run) => sum + measure(run.text, run.font) * run.size + lettersOf(run.text).length * layout.spacing, 0) };
    });
    return wrapWords(words, layout.frameWidth - 2 * layout.side, (line) => line.reduce((sum, item) => sum + item.width, space * (line.length - 1)));
  });
  const rows = lines.map((line) => {
    const runs = line.flatMap((item) => item.runs);
    // An emoji steps back with a space of the font of the text, which makes the line as tall as that font.
    if (line.length !== 1 || runs.some((run) => run.font.id === 'emoji')) runs.push({ text: ' ', font: layout.font, size: layout.fontSize });
    return {
      line,
      width: line.reduce((sum, item) => sum + item.width, space * Math.max(0, line.length - 1)),
      ascent: Math.max(...runs.map((run) => run.size * run.font.ascent)),
      descent: Math.max(...runs.map((run) => run.size * run.font.descent)),
    };
  });
  const height = rows.reduce((sum, row) => sum + row.ascent + row.descent, 0);
  let y = gradientSpan(layout, height).top;
  const bases: number[] = [];
  const letters: PlacedLetter[] = [];
  const spans: PlacedText['spans'] = [];
  for (const row of rows) {
    const base = y + row.ascent;
    bases.push(base);
    y = base + row.descent;
    let x = (layout.middle?.x ?? layout.frameWidth / 2) - row.width / 2;
    const span = (width: number, font: TextFont, size: number) => spans.push({ left: x, width, top: base - size * font.ascent, bottom: base + size * font.descent });
    for (const [i, item] of row.line.entries()) {
      for (const run of item.runs) {
        span(measure(run.text, run.font) * run.size + lettersOf(run.text).length * layout.spacing, run.font, run.size);
        for (const letter of lettersOf(run.text)) {
          const width = measure(letter, run.font) * run.size;
          letters.push({ text: letter, font: run.font, size: run.size, word: item.index, left: x, width, base });
          x += width + layout.spacing;
        }
      }
      if (i + 1 < row.line.length) span(space, layout.font, layout.fontSize);
      x += space;
    }
  }
  return { text: lines.map((line) => line.map(({ word }) => word).join(' ')).join('\n'), height, widest: Math.max(0, ...rows.map((row) => row.width)), bases, letters, spans };
}

/**
 * The box behind a text as one shape. libass makes one for every piece with a font of its own, and a see-through box is
 * darker where two of them meet. The shape reaches as far past the text on all sides, so its middle is that of the text.
 */
function wholeBox({ spans, height, widest }: PlacedText, layout: CaptionLayout): string {
  const { padding } = layout.box!;
  const left = (layout.middle?.x ?? layout.frameWidth / 2) - widest / 2 - padding;
  const top = gradientSpan(layout, height).top - padding;
  const [wide, tall] = [widest + 2 * padding, height + 2 * padding].map(num);
  const rects = spans.map((span) => {
    const [x1, x2, y1, y2] = [span.left - padding - left, span.left + span.width + padding - left, span.top - padding - top, span.bottom + padding - top].map(num);
    return `m ${x1} ${y1} l ${x2} ${y1} ${x2} ${y2} ${x1} ${y2}`;
  });
  return `m 0 0 l 0 0 0 0 m ${wide} ${tall} l ${wide} ${tall} ${wide} ${tall} ${rects.join(' ')}`;
}

/** The outlines of all letters, turned like the text. libass leaves out what lies inside them. */
function holes({ letters }: PlacedText, layout: CaptionLayout, measure: MeasureText): string {
  const [cx, cy] = [layout.middle?.x ?? layout.frameWidth / 2, layout.middle?.y ?? layout.frameHeight - layout.bottom];
  const turn = (layout.angle * Math.PI) / 180;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const paths = letters.flatMap(({ text, font, size, left, base }) => {
    const file = font.id === 'emoji' ? undefined : measure.file?.(font);
    let x = left;
    return [...text].map((part) => {
      const code = part.codePointAt(0)!;
      const from = x;
      x += (file?.advance(code) ?? 0) * size;
      return (
        file?.outline(file.glyph(code), ([px, py]) => {
          const [dx, dy] = [from + px * size - cx, base - py * size - cy];
          return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
        }) ?? ''
      );
    });
  });
  return `\\iclip(${paths.filter(Boolean).join(' ')})`;
}

/** What `\blur` calls 1 is this many pixels of standard deviation. */
const BLUR = 2 / Math.sqrt(Math.log(256));

/** Bands of one colour each, which together look like a smooth change. Each comes with its `\clip`. */
function bands(layout: CaptionLayout, height: number): { color: string; clip: string }[] {
  if (!layout.gradient) return [{ color: layout.color, clip: '' }];
  const { top, bottom } = gradientSpan(layout, height);
  const count = Math.max(2, Math.min(32, Math.round(height / 2)));
  const edge = (i: number) => (i === 0 ? 0 : i === count ? layout.frameHeight : Math.max(0, Math.min(layout.frameHeight, Math.round(top + ((bottom - top) * i) / count))));
  return Array.from({ length: count }, (_, i) => ({
    color: blendColors(layout.color, layout.gradient!, (i + 0.5) / count),
    clip: `\\clip(0,${edge(i)},${layout.frameWidth},${edge(i + 1)})`,
  }));
}

const EMOJI = /[\p{Extended_Pictographic}\p{RI}\u20e3]/u;

/** The styles of one text. Three are needed when a box follows the spoken word, because the layers lie over each other. */
interface EventStyles {
  text: string;
  glow?: string;
  /** Letters alone, for a see-through box. */
  bare?: string;
  word?: string;
  box?: string;
}

/** One or more events for a cue: whatever cannot change inside an event starts a new one. */
function events(cue: AssCaptionCue, layout: CaptionLayout, stored: TextLook | undefined, styles: EventStyles, layer: number, measure?: MeasureText): string[] {
  const look = stored && drawnLook(stored);
  const whole = cue.whole ?? cue;
  const length = whole.endSeconds - whole.startSeconds;
  const move = textMove(look, length);
  const plain = shownText(cue.text, look);
  const special = layout.gradient || layout.cutout || layout.curve || styles.bare || EMOJI.test(plain);
  const own = measure && (move?.size || cue.marks?.length || special) ? broken(plain, layout, cue.marks, measure) : null;
  const text = own?.text ?? plain;
  const straight = RIGHT_TO_LEFT.test(plain);
  const parts = own ? bands(layout, own.height) : [{ color: layout.color, clip: '' }];
  /** The box is a shape of its own when libass would make it of several pieces. */
  const drawnBox = styles.bare && own && !layout.cutout && fontsFor(cue.text, look, layout.font, cue.marks).length + (cue.marks?.some((mark) => mark.size) ? 1 : 0) > 1 ? wholeBox(own, layout) : null;
  const byWord = look?.animation === 'words';
  const typing = look?.animation === 'typewriter' ? typingStep(text, length) : null;
  const letters = lettersOf(text.replace(/\s/g, '')).length;
  const times = layout.highlight || layout.highlightBox || byWord ? wordTimes({ ...whole, text, wordStarts: cue.wordStarts }) : [];

  // Hundredths of a second, which is what the format can store.
  const stamp = (seconds: number) => Math.round(seconds * 100);
  const [from, to] = [stamp(cue.startSeconds), stamp(cue.endSeconds)];
  const moments = [
    ...times,
    ...(typing ? Array.from({ length: letters }, (_, i) => i * typing) : []),
    ...(move?.off ?? []).flat(),
  ].map((seconds) => stamp(whole.startSeconds + seconds));
  const cuts = [...new Set([from, ...moments.filter((at) => at > from && at < to), to])].sort((a, b) => a - b);

  // Text without a place of its own hangs from the lower edge.
  const middle = layout.middle?.x ?? layout.frameWidth / 2;
  const y = layout.middle?.y ?? layout.frameHeight - layout.bottom;
  const hide = layout.box && !styles.box ? '\\1a&HFF&' : '\\alpha&HFF&';
  return cuts.slice(0, -1).flatMap((start, index) => {
    const end = cuts[index + 1]!;
    const local = (start + end) / 200 - whole.startSeconds;
    if (move?.off?.some(([a, b]) => local > a && local < b)) return [];
    /** Milliseconds since this event began, for a moment of the whole text. */
    const ms = (seconds: number) => Math.round((whole.startSeconds + seconds) * 1000) - start * 10;
    const placed = (at: number, x = middle) =>
      move?.from && ms(move.arrive!) > 0
        ? `\\move(${num(x + move.from.x * layout.frameWidth)},${num(at + move.from.y * layout.lineHeight)},${num(x)},${num(at)},${ms(0)},${ms(move.arrive!)})`
        : layout.middle || move?.size || layout.angle || drawnBox
          ? `\\pos(${num(x)},${num(at)})`
          : '';
    let tags = placed(y);
    // The soft copy moves and tilts like the text, but comes and goes at other times.
    const place = tags;
    if (move && (move.fadeIn > 0 || move.fadeOut > 0)) {
      const [a, b, c, d] = [ms(move.soft?.sharp ?? 0), ms(move.soft?.until ?? move.fadeIn), ms(length - move.fadeOut), ms(length)];
      if (cuts.length === 2 && a === 0 && d === (end - start) * 10) tags += `\\fad(${b},${d - c})`;
      else if (b > 0 || c < (end - start) * 10) tags += `\\fade(255,0,255,${a},${b},${c},${d})`;
    }
    const sizes = move?.size ?? [];
    const ahead = sizes.findIndex(([at]) => ms(at) > 0);
    if (ahead > 0) {
      const size = (value: number) => `\\fscx${num(value * 100)}\\fscy${num(value * 100)}`;
      tags += size(sizes[ahead - 1]![1]) + sizes.slice(ahead).map(([at, value], i) => `\\t(${ms(sizes[ahead - 1 + i]![0])},${ms(at)},${size(value)})`).join('');
    }
    if (own) tags += '\\q2';

    const current = times.filter((at) => at <= local).length - 1;
    const typed = typing ? Math.floor(local / typing + 1e-6) + 1 : Number.POSITIVE_INFINITY;
    /** The text, with every word written by `write`, which also gets how many of its letters are there. */
    const body = (write: (word: string, index: number, parts: string[], shown: number) => string) => {
      let word = -1;
      let before = 0;
      return text
        .replace(/\S+/g, (piece) => {
          word += 1;
          const parts = lettersOf(piece);
          const shown = byWord && word > current ? 0 : Math.max(0, Math.min(parts.length, typed - before));
          before += parts.length;
          return write(piece, word, parts, shown);
        })
        .replace(/\n/g, '\\N');
    };
    const line = (style: string, over: number, more: string, words: string, all = tags) =>
      `Dialogue: ${layer + over},${assTimestamp(start / 100)},${assTimestamp(end / 100)},${style},,0,0,0,,${all || more ? `{${all}${more}}` : ''}${words}`;
    /** The letters. `base` is the colour of words without one of their own, and `flat` is one colour for all of them. */
    const letterBody = (base: string, { flat = false, off = hide, pen = {} }: { flat?: boolean; off?: string; pen?: Pen } = {}) =>
      body((_, i, parts, shown) => {
        const own = markOf(cue.marks, i);
        const [seen, unseen] = [parts.slice(0, shown).join(''), parts.slice(shown).join('')];
        const color = flat ? undefined : layout.highlight && i === current ? layout.highlight : own.color;
        const word = () => written(seen, layout, own, { measure, ...pen, ...(pen.color ? { color: color ?? base } : {}) });
        return (
          (color && seen ? `{\\1c&H${bgr(color)}&}${word()}{\\1c&H${bgr(base)}&}` : seen && word()) +
          // Everything after a hidden letter is hidden too, so it stays off for the rest of the event.
          (unseen ? `{${off}}${written(unseen, layout, own, { measure, ...pen, color: undefined })}` : '')
        );
      });
    if (own && layout.cutout && !straight) return [line(styles.text, 0, `\\1a&HFF&${holes(own, layout, measure!)}`, body((word, i) => written(word, layout, markOf(cue.marks, i), { measure, boxed: true })))];
    if (own && layout.curve && !straight) {
      const bent = bend(layout, own.widest, own.bases, own.height);
      return ['', '\\bord0\\shad0'].flatMap((bare, over) =>
        own.letters.map((letter) => {
          const { x: px, y: py, angle } = bent.at(letter.left + letter.width / 2 - middle, letter.base);
          const low = Math.max(letter.size * letter.font.descent, letter.font.id === 'emoji' ? layout.fontSize * layout.font.descent : 0);
          const color = layout.highlight && letter.word === current ? layout.highlight : (markOf(cue.marks, letter.word).color ?? layout.color);
          const back = over || letter.font.id === 'emoji' ? { x: 0, y: 0 } : shadowShift(layout, angle);
          const place = `\\an1\\pos(${num(px - letter.width / 2 + back.x)},${num(py + low + back.y)})\\org(${num(px + back.x)},${num(py + back.y)})\\frz${num(-angle)}\\1c&H${bgr(color)}&${bare}`;
          const pen: Pen = { measure, ...(over ? { color } : {}), edge: '' };
          const text =
            letter.font.id === 'emoji'
              ? drawEmoji(letter.text, letter.font, letter.size, layout, pen)
              : `{${fontTags(letter.font, letter.size)}}${escapeAss(letter.text)}`;
          return line(styles.text, over, place, text, tags.replace(/\\pos\([^)]*\)/, ''));
        }),
      );
    }
    const boxed = Boolean(layout.box && !styles.box && !drawnBox);
    const boxLines: string[] = [];
    if (drawnBox) {
      const { color, opacity, padding } = layout.box!;
      const low = layout.middle ? '' : `${placed(y + padding)}${move?.from ? '' : `\\org(${num(middle)},${num(y)})`}`;
      boxLines.push(line(styles.bare!, 0, `\\1c&H${bgr(color)}&\\1a&H${hex((1 - opacity) * 255)}&\\p1`, drawnBox, low ? low + tags.slice(place.length) : tags));
    }
    const edge = styles.box || drawnBox ? '\\bord0\\shad0' : undefined;
    const back = edge ? { x: 0, y: 0 } : shadowShift(layout, layout.angle);
    const letterTags = layout.angle ? placed(y + back.y, middle + back.x) + tags.slice(place.length) : tags;
    const letterLines = parts.map(({ color, clip }) => line(drawnBox && !styles.word ? styles.bare! : styles.text, styles.word ? 2 : 0, clip && `${clip}\\1c&H${bgr(color)}&`, letterBody(color, { pen: { color, boxed, edge } }), letterTags));
    if (styles.glow) {
      const pen = { edge: `\\bord${num(layout.glow!.reach)}\\shad0` };
      letterLines.unshift(line(styles.glow, 0, `\\blur${num(layout.glow!.blur / BLUR)}`, letterBody(layout.glow!.color, { flat: true, off: '\\alpha&HFF&', pen })));
    }
    const soft = move?.soft;
    if (soft && ms(soft.until) > 0) {
      const blur = (layout.fontSize * soft.blur) / BLUR;
      const [begin, done] = [ms(0), ms(soft.until)];
      const fade = `\\fade(255,0,0,${begin},${ms(soft.seen)},${done},${done})`;
      // Without an edge, the blur works on the letters themselves.
      const bare = `\\bord0\\shad0\\3a&HFF&\\4a&HFF&\\blur${num(blur)}\\t(${begin},${done},\\blur0)${own ? '\\q2' : ''}`;
      const last = Math.min(end, stamp(whole.startSeconds + soft.until));
      if (last > start)
        letterLines.push(
          ...parts.map(({ color, clip }) =>
            line(styles.text, styles.word ? 2 : 0, `${bare}${clip && `${clip}\\1c&H${bgr(color)}&`}`, letterBody(color, { pen: { edge: '\\bord0\\shad0' } }), `${place}${fade}`).replace(assTimestamp(end / 100), assTimestamp(last / 100)),
          ),
        );
    }
    if (!styles.word) return [...boxLines, ...letterLines];
    const boxes = drawnBox ? boxLines : styles.box ? [line(styles.box, 0, '\\1a&HFF&', body((word, i) => written(word, layout, markOf(cue.marks, i), { measure, boxed: true })))] : [];
    const spoken = body((word, i, _, shown) => {
      const own = written(word, layout, markOf(cue.marks, i), { measure, boxed: true, edge: `\\bord${num(layout.highlightBox!.padding)}\\shad0` });
      return i === current && shown > 0 ? `{\\3a&H00&}${own}{\\3a&HFF&}` : own;
    });
    return [...boxes, line(styles.word, 1, '\\alpha&HFF&', spoken), ...letterLines];
  });
}

/** Build a single ASS document for burned-in captions and titles across the composition timeline. */
export function buildAssDocument(tracks: AssCaptionTrack[], frame: FrameSize = { width: 1920, height: 1080 }, measure?: MeasureText): string {
  const { frameWidth, frameHeight } = captionLayout('clean_lower', frame);
  const styles = new Map<string, string>();
  const lines: string[] = [];
  const all = tracks.flatMap((track) => {
    const cue = track.cues[0];
    if (!track.graphic || !cue) return [track];
    const { startSeconds, endSeconds } = cue.whole ?? cue;
    const title = { startSeconds, durationSeconds: endSeconds - startSeconds, text: cue.text, style: track.style, graphic: track.graphic };
    return graphicTracks(title, cue.startSeconds, cue.endSeconds, frame, measure ?? ((text) => text.length * 0.6));
  });
  for (const track of all) {
    const layout = layoutFor(track, frame);
    const nameOf = (drawn: CaptionLayout, key = JSON.stringify(drawn)) => {
      const plain = track.preset === 'hormozi_pop' ? 'Hormozi' : 'CleanLower';
      let line = styles.get(key);
      if (!line) styles.set(key, (line = styleLine(key === track.preset ? plain : `Text${styles.size}`, drawn)));
      return line.slice('Style: '.length, line.indexOf(','));
    };
    const { highlightBox, box } = layout;
    const base: EventStyles = !highlightBox
      ? { text: nameOf(layout, track.style || track.preset === 'title' ? undefined : track.preset) }
      : {
          ...(box ? { box: nameOf(layout) } : {}),
          word: nameOf({ ...layout, box: { ...highlightBox, opacity: 1 } }),
          text: nameOf(box ? { ...layout, box: null, outline: 0, shadow: 0 } : layout, box ? undefined : `${JSON.stringify(layout)} letters`),
        };
    const bare = box && box.opacity < 1 ? { bare: nameOf({ ...layout, box: null, outline: 0, shadow: 0 }) } : {};
    const names: EventStyles = layout.glow
      ? { ...base, glow: nameOf({ ...layout, box: null, outline: layout.glow.reach, outlineColor: layout.glow.color, color: layout.glow.color, shadow: 0 }) }
      : { ...base, ...bare };
    if (track.shape) lines.push(`Dialogue: 3,${assTimestamp(track.shape.startSeconds)},${assTimestamp(track.shape.endSeconds)},${names.text},,0,0,0,,${track.shape.body}`);
    for (const cue of track.cues) lines.push(...events(cue, layout, track.style, names, track.preset === 'title' ? 3 : 0, measure));
  }
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${frameWidth}`,
    `PlayResY: ${frameHeight}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
    // Colours follow the matrix of the video. Without this line FFmpeg takes the one of old television, and green turns dull.
    'YCbCr Matrix: None',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles.values(),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...lines,
    '',
  ].join('\n');
}
