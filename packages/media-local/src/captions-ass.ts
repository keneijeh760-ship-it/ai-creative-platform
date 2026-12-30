import {
  type CaptionLayout,
  captionLayout,
  type CaptionStyle,
  fontsFor,
  type FrameSize,
  lettersOf,
  markOf,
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
  return `Style: ${name},${layout.family},${num(layout.lineHeight)},${colours},${layout.weight > 400 ? 1 : 0},0,0,0,100,100,0,0,${edges},${layout.middle ? 5 : 2},${margins},1`;
}

/** Width of a line of text in one font, for 1 em. */
export type MeasureText = (text: string, font: TextFont) => number;

const fontTags = (font: TextFont, size: number) => `\\fn${font.family}\\fs${num(size * (font.ascent + font.descent))}\\b${font.weight > 400 ? 1 : 0}`;

/** A word for libass. Pieces in another font or size name them, and then go back to those of the text. */
function written(word: string, layout: CaptionLayout, look: ReturnType<typeof markOf>): string {
  return wordRuns(layout, word, look)
    .map((run) =>
      run.font === layout.font && run.size === layout.fontSize
        ? escapeAss(run.text)
        : `{${fontTags(run.font, run.size)}}${escapeAss(run.text)}{${fontTags(layout.font, layout.fontSize)}}`,
    )
    .join('');
}

/** The lines as the preview breaks them, for a text that libass would break in another way. */
function broken(text: string, layout: CaptionLayout, marks: AssCaptionCue['marks'], measure: MeasureText): string {
  const space = measure(' ', layout.font) * layout.fontSize;
  const wide = (word: string, i: number) => wordRuns(layout, word, markOf(marks, i)).reduce((sum, run) => sum + measure(run.text, run.font) * run.size, 0);
  let index = 0;
  return text
    .split('\n')
    .map((paragraph) => {
      const words = wordsOf(paragraph).map((word) => ({ word, width: wide(word, index++) }));
      const lines = wrapWords(words, layout.frameWidth - 2 * layout.side, (line) => line.reduce((sum, item) => sum + item.width, space * (line.length - 1)));
      return lines.map((line) => line.map(({ word }) => word).join(' ')).join('\n');
    })
    .join('\n');
}

/** The styles of one text. Three are needed when a box follows the spoken word, because the layers lie over each other. */
interface EventStyles {
  text: string;
  word?: string;
  box?: string;
}

/** One or more events for a cue: whatever cannot change inside an event starts a new one. */
function events(cue: AssCaptionCue, layout: CaptionLayout, look: TextLook | undefined, styles: EventStyles, layer: number, measure?: MeasureText): string[] {
  const whole = cue.whole ?? cue;
  const length = whole.endSeconds - whole.startSeconds;
  const move = textMove(look, length);
  const plain = shownText(cue.text, look);
  const ownLines = Boolean(measure && (move?.size || cue.marks?.length));
  const text = ownLines ? broken(plain, layout, cue.marks, measure!) : plain;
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
  const x = layout.middle?.x ?? layout.frameWidth / 2;
  const y = layout.middle?.y ?? layout.frameHeight - layout.bottom;
  const hide = layout.box && !styles.box ? '\\1a&HFF&' : '\\alpha&HFF&';
  return cuts.slice(0, -1).flatMap((start, index) => {
    const end = cuts[index + 1]!;
    const local = (start + end) / 200 - whole.startSeconds;
    if (move?.off?.some(([a, b]) => local > a && local < b)) return [];
    /** Milliseconds since this event began, for a moment of the whole text. */
    const ms = (seconds: number) => Math.round((whole.startSeconds + seconds) * 1000) - start * 10;
    let tags = layout.middle || move?.size ? `\\pos(${num(x)},${num(y)})` : '';
    if (move?.from && ms(move.arrive!) > 0)
      tags = `\\move(${num(x + move.from.x * layout.frameWidth)},${num(y + move.from.y * layout.lineHeight)},${num(x)},${num(y)},${ms(0)},${ms(move.arrive!)})`;
    if (move && (move.fadeIn > 0 || move.fadeOut > 0)) {
      const [a, b, c, d] = [ms(0), ms(move.fadeIn), ms(length - move.fadeOut), ms(length)];
      if (cuts.length === 2 && a === 0 && d === (end - start) * 10) tags += `\\fad(${b},${d - c})`;
      else if (b > 0 || c < (end - start) * 10) tags += `\\fade(255,0,255,${a},${b},${c},${d})`;
    }
    const sizes = move?.size ?? [];
    const ahead = sizes.findIndex(([at]) => ms(at) > 0);
    if (ahead > 0) {
      const size = (value: number) => `\\fscx${num(value * 100)}\\fscy${num(value * 100)}`;
      tags += size(sizes[ahead - 1]![1]) + sizes.slice(ahead).map(([at, value], i) => `\\t(${ms(sizes[ahead - 1 + i]![0])},${ms(at)},${size(value)})`).join('');
    }
    if (ownLines) tags += '\\q2';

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
    const line = (style: string, over: number, more: string, words: string) =>
      `Dialogue: ${layer + over},${assTimestamp(start / 100)},${assTimestamp(end / 100)},${style},,0,0,0,,${tags || more ? `{${tags}${more}}` : ''}${words}`;
    const letterLine = line(
      styles.text,
      styles.word ? 2 : 0,
      '',
      body((_, i, parts, shown) => {
        const own = markOf(cue.marks, i);
        const [seen, unseen] = [parts.slice(0, shown).join(''), parts.slice(shown).join('')];
        const color = layout.highlight && i === current ? layout.highlight : own.color;
        return (
          (color && seen ? `{\\1c&H${bgr(color)}&}${written(seen, layout, own)}{\\1c&H${bgr(layout.color)}&}` : seen && written(seen, layout, own)) +
          // Everything after a hidden letter is hidden too, so it stays off for the rest of the event.
          (unseen ? `{${hide}}${written(unseen, layout, own)}` : '')
        );
      }),
    );
    if (!styles.word) return [letterLine];
    const boxes = styles.box ? [line(styles.box, 0, '\\1a&HFF&', body((word, i) => written(word, layout, markOf(cue.marks, i))))] : [];
    const spoken = body((word, i, _, shown) => {
      const own = written(word, layout, markOf(cue.marks, i));
      return i === current && shown > 0 ? `{\\3a&H00&}${own}{\\3a&HFF&}` : own;
    });
    return [...boxes, line(styles.word, 1, '\\alpha&HFF&', spoken), letterLine];
  });
}

/** Build a single ASS document for burned-in captions and titles across the composition timeline. */
export function buildAssDocument(tracks: AssCaptionTrack[], frame: FrameSize = { width: 1920, height: 1080 }, measure?: MeasureText): string {
  const { frameWidth, frameHeight } = captionLayout('clean_lower', frame);
  const styles = new Map<string, string>();
  const lines: string[] = [];
  for (const track of tracks) {
    const layout = layoutFor(track, frame);
    const nameOf = (drawn: CaptionLayout, key = JSON.stringify(drawn)) => {
      const plain = track.preset === 'hormozi_pop' ? 'Hormozi' : 'CleanLower';
      let line = styles.get(key);
      if (!line) styles.set(key, (line = styleLine(key === track.preset ? plain : `Text${styles.size}`, drawn)));
      return line.slice('Style: '.length, line.indexOf(','));
    };
    const { highlightBox, box } = layout;
    const names: EventStyles = !highlightBox
      ? { text: nameOf(layout, track.style || track.preset === 'title' ? undefined : track.preset) }
      : {
          ...(box ? { box: nameOf(layout) } : {}),
          word: nameOf({ ...layout, box: { ...highlightBox, opacity: 1 } }),
          text: nameOf(box ? { ...layout, box: null, outline: 0, shadow: 0 } : layout, box ? undefined : `${JSON.stringify(layout)} letters`),
        };
    for (const cue of track.cues) lines.push(...events(cue, layout, track.style, names, track.preset === 'title' ? 3 : 0, measure));
  }
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${frameWidth}`,
    `PlayResY: ${frameHeight}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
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
