import {
  type CaptionLayout,
  captionLayout,
  type CaptionStyle,
  fontRuns,
  fontsFor,
  type FrameSize,
  lettersOf,
  runFontSize,
  shownText,
  type TextFont,
  type TextLook,
  textMove,
  titleLayout,
  typingStep,
  wordShares,
  wrapCaption,
} from './frame-layout';

export interface AssCaptionCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
  /** Whole time of the text, when this cue is only the part of it inside a section. */
  whole?: { startSeconds: number; endSeconds: number };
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
      return track.cues.flatMap((cue) => fontsFor(cue.text, track.style, font)).map(({ family }) => family);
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

const fontTags = (layout: CaptionLayout, font: TextFont) =>
  `\\fn${font.family}\\fs${num(runFontSize(layout, font) * (font.ascent + font.descent))}\\b${font.weight > 400 ? 1 : 0}`;

/** The text for libass, where a letter that the font lacks names the font it comes from. */
function written(text: string, layout: CaptionLayout): string {
  return fontRuns(text, layout.font)
    .map((run) => (run.font === layout.font ? escapeAss(run.text) : `{${fontTags(layout, run.font)}}${escapeAss(run.text)}{${fontTags(layout, layout.font)}}`))
    .join('');
}

/** The lines as the preview breaks them. libass would break them again while the text changes its size. */
function broken(text: string, layout: CaptionLayout, measure: MeasureText): string {
  const width = (line: string) => fontRuns(line, layout.font).reduce((sum, run) => sum + measure(run.text, run.font) * runFontSize(layout, run.font), 0);
  return wrapCaption(text, layout.frameWidth - 2 * layout.side, width).join('\n');
}

/** One or more events for a cue: whatever cannot change inside an event starts a new one. */
function events(cue: AssCaptionCue, layout: CaptionLayout, look: TextLook | undefined, style: string, layer: number, measure?: MeasureText): string[] {
  const whole = cue.whole ?? cue;
  const length = whole.endSeconds - whole.startSeconds;
  const move = textMove(look, length);
  const plain = shownText(cue.text, look);
  const text = move?.size && measure ? broken(plain, layout, measure) : plain;
  const byWord = look?.animation === 'words';
  const typing = look?.animation === 'typewriter' ? typingStep(text, length) : null;
  const letters = lettersOf(text.replace(/\s/g, '')).length;
  const shares = layout.highlight || byWord ? wordShares(text) : [];

  // Hundredths of a second, which is what the format can store.
  const stamp = (seconds: number) => Math.round(seconds * 100);
  const [from, to] = [stamp(cue.startSeconds), stamp(cue.endSeconds)];
  const moments = [
    ...shares.map((share) => share.start * length),
    ...(typing ? Array.from({ length: letters }, (_, i) => i * typing) : []),
    ...(move?.off ?? []).flat(),
  ].map((seconds) => stamp(whole.startSeconds + seconds));
  const cuts = [...new Set([from, ...moments.filter((at) => at > from && at < to), to])].sort((a, b) => a - b);

  // Text without a place of its own hangs from the lower edge.
  const x = layout.middle?.x ?? layout.frameWidth / 2;
  const y = layout.middle?.y ?? layout.frameHeight - layout.bottom;
  const hide = layout.box ? '\\1a&HFF&' : '\\alpha&HFF&';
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
    if (move?.size && measure) tags += '\\q2';

    const share = local / length;
    const current = shares.findIndex((word) => share < word.end);
    const typed = typing ? Math.floor(local / typing + 1e-6) + 1 : Number.POSITIVE_INFINITY;
    let word = -1;
    let before = 0;
    const body =
      shares.length === 0 && !typing
        ? written(text, layout)
        : text.replace(/\S+/g, (piece) => {
            word += 1;
            const parts = lettersOf(piece);
            const shown = byWord && word > current ? 0 : Math.max(0, Math.min(parts.length, typed - before));
            before += parts.length;
            const [seen, unseen] = [parts.slice(0, shown).join(''), parts.slice(shown).join('')];
            const colourful = layout.highlight && word === current && seen;
            return (
              (colourful ? `{\\1c&H${bgr(layout.highlight!)}&}${written(seen, layout)}{\\1c&H${bgr(layout.color)}&}` : seen && written(seen, layout)) +
              // Everything after a hidden letter is hidden too, so it stays off for the rest of the event.
              (unseen ? `{${hide}}${written(unseen, layout)}` : '')
            );
          }).replace(/\n/g, '\\N');
    return [`Dialogue: ${layer},${assTimestamp(start / 100)},${assTimestamp(end / 100)},${style},,0,0,0,,${tags ? `{${tags}}` : ''}${body}`];
  });
}

/** Build a single ASS document for burned-in captions and titles across the composition timeline. */
export function buildAssDocument(tracks: AssCaptionTrack[], frame: FrameSize = { width: 1920, height: 1080 }, measure?: MeasureText): string {
  const { frameWidth, frameHeight } = captionLayout('clean_lower', frame);
  const styles = new Map<string, string>();
  const lines: string[] = [];
  for (const track of tracks) {
    const layout = layoutFor(track, frame);
    const key = track.style || track.preset === 'title' ? JSON.stringify(layout) : track.preset;
    const plain = track.preset === 'hormozi_pop' ? 'Hormozi' : 'CleanLower';
    let line = styles.get(key);
    if (!line) styles.set(key, (line = styleLine(key === track.preset ? plain : `Text${styles.size}`, layout)));
    const name = line.slice('Style: '.length, line.indexOf(','));
    for (const cue of track.cues) lines.push(...events(cue, layout, track.style, name, track.preset === 'title' ? 1 : 0, measure));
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
