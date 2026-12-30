import {
  type CaptionLayout,
  lettersOf,
  markOf,
  RIGHT_TO_LEFT,
  shownText,
  type TextFont,
  type TextLook,
  textMove,
  type TextPart,
  typingStep,
  wordRuns,
  wordsOf,
  wordTimes,
  wrapWords,
} from '../../../media-local/src/frame-layout';
import { fadeAt } from '../../../media-local/src/visual-effects';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function setFont(context: Context, font: TextFont, size: number): void {
  context.font = `${font.weight} ${size}px "${font.family}", Arial, sans-serif`;
  context.fontKerning = 'none';
}

function sizeAt(steps: readonly (readonly [number, number])[] | undefined, seconds: number): number {
  if (!steps) return 1;
  const next = steps.findIndex(([at]) => at > seconds);
  if (next <= 0) return next === 0 ? steps[0]![1] : steps.at(-1)![1];
  const [[a, from], [b, to]] = [steps[next - 1]!, steps[next]!];
  return from + ((to - from) * (seconds - a)) / (b - a);
}

/**
 * Draws a caption or a title. The preview and the browser export both use this, and it follows what FFmpeg makes of
 * `captions-ass`. `width` is the width of the canvas in pixels, `seconds` the time since this part of the text appeared.
 */
export function paintText(context: Context, layout: CaptionLayout, part: TextPart, look: TextLook | undefined, width: number, seconds: number): void {
  const text = shownText(part.text, look);
  const length = part.endSeconds - part.startSeconds;
  const move = textMove(look, length);
  if (move?.off?.some(([from, to]) => seconds >= from && seconds < to)) return;
  context.save();
  const scale = width / layout.frameWidth;
  context.scale(scale, scale);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.lineJoin = 'round';

  const byWord = look?.animation === 'words';
  const times = layout.highlight || layout.highlightBox || byWord ? wordTimes({ ...part, text }) : null;
  const typed = look?.animation === 'typewriter' ? Math.floor(seconds / typingStep(text, length) + 1e-6) + 1 : Number.POSITIVE_INFINITY;
  const current = times ? Math.max(0, times.filter((at) => at <= seconds + 1e-6).length - 1) : -1;
  // Letters that join from right to left are drawn as a whole line, unless its words differ.
  const whole = RIGHT_TO_LEFT.test(text) && !times && !part.marks?.length && typed === Number.POSITIVE_INFINITY;

  /** Pieces of one font and size, with their widths. */
  const measured = (word: string, index: number) =>
    wordRuns(layout, word, markOf(part.marks, index)).map((run) => {
      setFont(context, run.font, run.size);
      return { ...run, width: context.measureText(run.text).width, ascent: run.size * run.font.ascent, descent: run.size * run.font.descent };
    });
  setFont(context, layout.font, layout.fontSize);
  const space = context.measureText(' ').width;
  let count = 0;
  const lineWidth = (line: { width: number }[]) => line.reduce((sum, word) => sum + word.width, space * (line.length - 1));
  const lines = text.split('\n').flatMap((paragraph) => {
    const words = wordsOf(paragraph).map((word) => {
      const index = count++;
      const runs = measured(word, index);
      return { text: word, index, runs, width: runs.reduce((sum, run) => sum + run.width, 0) };
    });
    const wrapped = wrapWords(words, layout.frameWidth - 2 * layout.side, lineWidth);
    if (!whole) return wrapped;
    return wrapped.map((line) => {
      const joined = line.map((word) => word.text).join(' ');
      const runs = measured(joined, -1);
      return joined ? [{ text: joined, index: -1, runs, width: runs.reduce((sum, run) => sum + run.width, 0) }] : [];
    });
  });
  const rows = lines.map((words) => {
    // A line is as tall as its tallest letters allow, and a space is one of them. An empty line has the height of the font.
    const own = words.length === 1 ? [] : [{ ascent: layout.ascent, descent: layout.lineHeight - layout.ascent }];
    const runs = [...words.flatMap((word) => word.runs), ...own];
    return { words, width: words.length > 0 ? lineWidth(words) : 0, ascent: Math.max(...runs.map((run) => run.ascent)), descent: Math.max(...runs.map((run) => run.descent)) };
  });
  const height = rows.reduce((sum, row) => sum + row.ascent + row.descent, 0);
  const shown = move ? fadeAt(seconds, length, move.fadeIn, move.fadeOut) : 1;
  const away = move?.from ? 1 - Math.min(1, seconds / move.arrive!) : 0;
  const middle = layout.middle?.x ?? layout.frameWidth / 2;
  const top = layout.middle ? layout.middle.y - height / 2 : layout.frameHeight - layout.bottom - height;
  context.translate(away * (move?.from?.x ?? 0) * layout.frameWidth, away * (move?.from?.y ?? 0) * layout.lineHeight);
  // The size changes about the point the text is placed by. Edges keep their width, as they do in FFmpeg.
  const size = sizeAt(move?.size, seconds);
  const anchor = layout.middle ? layout.middle.y : layout.frameHeight - layout.bottom;
  context.translate(middle, anchor);
  context.scale(size, size);
  context.translate(-middle, -anchor);
  context.lineWidth = (layout.outline * 2) / size;

  let y = top;
  let before = 0;
  const placed = rows.map((row) => {
    const base = y + row.ascent;
    y = base + row.descent;
    const backwards = RIGHT_TO_LEFT.test(row.words.map((word) => word.text).join(' '));
    let x = middle - row.width / 2 + (backwards ? row.width : 0);
    const words = row.words.map((word) => {
      const left = backwards ? x - word.width : x;
      x = backwards ? left - space : left + word.width + space;
      const letters = lettersOf(word.text);
      const seen = byWord && word.index > current ? 0 : Math.max(0, Math.min(letters.length, typed - before));
      before += letters.length;
      return { ...word, left, letters, seen };
    });
    return { words, base, left: middle - row.width / 2, width: row.width };
  });
  const boxOf = (runs: { width: number; ascent: number; descent: number }[], left: number, base: number, padding: number) => {
    let x = left;
    for (const run of runs) {
      context.rect(x - padding, base - run.ascent - padding, run.width + 2 * padding, run.ascent + run.descent + 2 * padding);
      x += run.width;
    }
  };
  if (layout.box) {
    // One shape, so that a see-through box is not darker where two lines meet.
    const padding = layout.box.padding / size;
    const gap = { width: space, ascent: layout.ascent, descent: layout.lineHeight - layout.ascent };
    context.beginPath();
    for (const { words, base } of placed) {
      words.forEach((word, i) => {
        boxOf(word.runs, word.left, base, padding);
        if (i > 0) boxOf([gap], Math.min(word.left + word.width, words[i - 1]!.left + words[i - 1]!.width), base, padding);
      });
    }
    context.globalAlpha = layout.box.opacity * shown;
    context.fillStyle = layout.box.color;
    context.fill();
  }
  if (layout.highlightBox) {
    const { color, padding } = layout.highlightBox;
    context.beginPath();
    for (const { words, base } of placed) for (const word of words) if (word.index === current && word.seen > 0) boxOf(word.runs, word.left, base, padding / size);
    context.globalAlpha = shown;
    context.fillStyle = color;
    context.fill();
  }
  // The shadow lies under the text of every line, and every outline under every letter.
  for (const pass of ['shadow', 'outline', 'letters'] as const) {
    if (pass === 'shadow' && layout.shadow === 0) continue;
    if (pass !== 'letters' && (layout.box || (pass === 'outline' && layout.outline === 0))) continue;
    const offset = pass === 'shadow' ? layout.shadow / size : 0;
    context.globalAlpha = shown * (pass === 'shadow' ? layout.shadowOpacity : 1);
    context.strokeStyle = pass === 'shadow' ? '#000' : layout.outlineColor;
    for (const { words, base } of placed) {
      for (const word of words) {
        if (word.seen === 0) continue;
        const color = layout.highlight && word.index === current ? layout.highlight : (markOf(part.marks, word.index).color ?? layout.color);
        let x = word.left + offset;
        for (const run of word.seen < word.letters.length ? measured(word.letters.slice(0, word.seen).join(''), word.index) : word.runs) {
          setFont(context, run.font, run.size);
          if (pass === 'letters') {
            context.fillStyle = color;
            context.fillText(run.text, x, base);
          } else {
            if (layout.outline > 0) context.strokeText(run.text, x, base + offset);
            if (pass === 'shadow') {
              context.fillStyle = '#000';
              context.fillText(run.text, x, base + offset);
            }
          }
          x += run.width;
        }
      }
    }
  }
  context.restore();
}
