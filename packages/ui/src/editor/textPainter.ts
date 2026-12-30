import {
  type CaptionLayout,
  fontRuns,
  lettersOf,
  runFontSize,
  shownText,
  type TextFont,
  type TextLook,
  textMove,
  typingStep,
  wordShares,
  wrapCaption,
} from '../../../media-local/src/frame-layout';
import { fadeAt } from '../../../media-local/src/visual-effects';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function setFont(context: Context, layout: CaptionLayout, font: TextFont): void {
  context.font = `${font.weight} ${runFontSize(layout, font)}px "${font.family}", Arial, sans-serif`;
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
 * `captions-ass`. `width` is the width of the canvas in pixels, `seconds` the time since the text appeared.
 */
export function paintText(context: Context, layout: CaptionLayout, raw: string, look: TextLook | undefined, width: number, seconds: number, length: number): void {
  const text = shownText(raw, look);
  const move = textMove(look, length);
  if (move?.off?.some(([from, to]) => seconds >= from && seconds < to)) return;
  context.save();
  const scale = width / layout.frameWidth;
  context.scale(scale, scale);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.lineJoin = 'round';

  /** The text in pieces of one font, with their widths. */
  const measured = (line: string) =>
    fontRuns(line, layout.font).map((run) => {
      setFont(context, layout, run.font);
      const size = runFontSize(layout, run.font);
      return { ...run, width: context.measureText(run.text).width, ascent: size * run.font.ascent, descent: size * run.font.descent };
    });
  const widthOf = (line: string) => measured(line).reduce((sum, run) => sum + run.width, 0);
  const rows = wrapCaption(text, layout.frameWidth - 2 * layout.side, widthOf).map((line) => {
    const runs = measured(line);
    // A line is as tall as its tallest letters allow. An empty one has the height of the font.
    const tallest = (key: 'ascent' | 'descent', own: number) => (runs.length > 0 ? Math.max(...runs.map((run) => run[key])) : own);
    return { line, runs, width: runs.reduce((sum, run) => sum + run.width, 0), ascent: tallest('ascent', layout.ascent), descent: tallest('descent', layout.lineHeight - layout.ascent) };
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

  const share = Math.min(1 - 1e-9, Math.max(0, seconds / length));
  const byWord = look?.animation === 'words';
  const current = layout.highlight || byWord ? wordShares(text).findIndex((word) => share < word.end) : -1;
  const typed = look?.animation === 'typewriter' ? Math.floor(seconds / typingStep(text, length) + 1e-6) + 1 : Number.POSITIVE_INFINITY;

  let y = top;
  const placed = rows.map((row) => {
    const base = y + row.ascent;
    y = base + row.descent;
    return { ...row, left: middle - row.width / 2, base };
  });
  if (layout.box) {
    // One shape, so that a see-through box is not darker where two lines meet.
    const padding = layout.box.padding / size;
    context.beginPath();
    for (const { runs, left, base } of placed) {
      let x = left;
      for (const run of runs) {
        context.rect(x - padding, base - run.ascent - padding, run.width + 2 * padding, run.ascent + run.descent + 2 * padding);
        x += run.width;
      }
    }
    context.globalAlpha = layout.box.opacity * shown;
    context.fillStyle = layout.box.color;
    context.fill();
  }
  // The shadow lies under the text of every line, and every outline under every letter.
  for (const pass of ['shadow', 'outline', 'letters'] as const) {
    if (pass === 'shadow' && layout.shadow === 0) continue;
    if (pass !== 'letters' && (layout.box || (pass === 'outline' && layout.outline === 0))) continue;
    const offset = pass === 'shadow' ? layout.shadow / size : 0;
    context.globalAlpha = shown * (pass === 'shadow' ? layout.shadowOpacity : 1);
    context.strokeStyle = pass === 'shadow' ? '#000' : layout.outlineColor;
    let word = 0;
    let letters = 0;
    for (const { line, left, base } of placed) {
      let x = left + offset;
      const draw = (piece: string, visible: boolean, coloured: boolean) => {
        for (const run of measured(piece)) {
          if (visible) {
            setFont(context, layout, run.font);
            if (pass === 'letters') {
              context.fillStyle = coloured ? layout.highlight! : layout.color;
              context.fillText(run.text, x, base);
            } else {
              if (layout.outline > 0) context.strokeText(run.text, x, base + offset);
              if (pass === 'shadow') {
                context.fillStyle = '#000';
                context.fillText(run.text, x, base + offset);
              }
            }
          }
          x += run.width;
        }
      };
      if (current < 0 && typed === Number.POSITIVE_INFINITY) {
        draw(line, true, false);
        continue;
      }
      for (const piece of line.split(/(\s+)/)) {
        if (piece.trim() === '') {
          draw(piece, true, false);
          continue;
        }
        const parts = lettersOf(piece);
        const seen = byWord && word > current ? 0 : Math.max(0, Math.min(parts.length, typed - letters));
        const coloured = layout.highlight !== null && word === current;
        if (seen > 0) draw(parts.slice(0, seen).join(''), true, coloured);
        if (seen < parts.length) draw(parts.slice(seen).join(''), false, false);
        letters += parts.length;
        word += 1;
      }
    }
  }
  context.restore();
}
