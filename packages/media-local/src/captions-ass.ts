import {
  type CaptionLayout,
  captionLayout,
  type CaptionStyle,
  type FrameSize,
  shownText,
  TEXT_ANIMATION_SECONDS,
  TEXT_RISE,
  type TextLook,
  titleLayout,
  wordShares,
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
  return new Set(tracks.map((track) => layoutFor(track, { width: 1920, height: 1080 }).family));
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

/** One or more events for a cue: a word that changes needs an event of its own. */
function events(cue: AssCaptionCue, layout: CaptionLayout, look: TextLook | undefined, style: string, layer: number): string[] {
  const text = shownText(cue.text, look);
  const whole = cue.whole ?? cue;
  const byWord = look?.animation === 'words';
  const length = whole.endSeconds - whole.startSeconds;
  const shares = layout.highlight || byWord ? wordShares(text) : [{ start: 0, end: 1 }];
  const middle = layout.middle ?? { x: layout.frameWidth / 2, y: 0 };
  return shares.flatMap((share, index) => {
    const from = Math.max(cue.startSeconds, whole.startSeconds + share.start * length);
    const to = Math.min(cue.endSeconds, whole.startSeconds + share.end * length);
    if (to <= from) return [];
    const at = `${num(middle.x)},${num(middle.y)}`;
    let tags = layout.middle ? `\\pos(${at})` : '';
    const first = Math.abs(from - whole.startSeconds) < 0.005;
    const last = Math.abs(to - whole.endSeconds) < 0.005;
    const span = Math.round(Math.min(TEXT_ANIMATION_SECONDS, (to - from) / 2) * 1000);
    if (look?.animation === 'fade' || look?.animation === 'rise') tags += `\\fad(${first ? span : 0},${last ? span : 0})`;
    if (look?.animation === 'rise' && first) {
      // Text without a place of its own hangs from the lower edge.
      const x = layout.middle ? middle.x : layout.frameWidth / 2;
      const y = layout.middle ? middle.y : layout.frameHeight - layout.bottom;
      tags = tags.replace(/\\pos\([^)]*\)/, '') + `\\move(${num(x)},${num(y + layout.lineHeight * TEXT_RISE)},${num(x)},${num(y)},0,${span})`;
    }
    let word = -1;
    const body =
      shares.length === 1 && !layout.highlight
        ? escapeAss(text)
        : text.replace(/\S+/g, (piece) => {
            word += 1;
            if (byWord && word > index) return `{\\alpha&HFF&}${escapeAss(piece)}`;
            if (layout.highlight && word === index) return `{\\1c&H${bgr(layout.highlight)}&}${escapeAss(piece)}{\\1c&H${bgr(layout.color)}&}`;
            return escapeAss(piece);
          }).replace(/\n/g, '\\N');
    return [`Dialogue: ${layer},${assTimestamp(from)},${assTimestamp(to)},${style},,0,0,0,,${tags ? `{${tags}}` : ''}${body}`];
  });
}

/** Build a single ASS document for burned-in captions and titles across the composition timeline. */
export function buildAssDocument(tracks: AssCaptionTrack[], frame: FrameSize = { width: 1920, height: 1080 }): string {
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
    for (const cue of track.cues) lines.push(...events(cue, layout, track.style, name, track.preset === 'title' ? 1 : 0));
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
