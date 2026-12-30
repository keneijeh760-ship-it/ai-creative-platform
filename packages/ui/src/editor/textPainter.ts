import {
  type CaptionLayout,
  shownText,
  TEXT_ANIMATION_SECONDS,
  TEXT_RISE,
  type TextLook,
  wordShares,
  wrapCaption,
} from '../../../media-local/src/frame-layout';
import { fadeAt } from '../../../media-local/src/visual-effects';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function setFont(context: Context, layout: CaptionLayout): void {
  context.font = `${layout.weight} ${layout.fontSize}px "${layout.family}", Arial, sans-serif`;
  context.fontKerning = 'none';
}

/**
 * Draws a caption or a title. The preview and the browser export both use this, and it follows what FFmpeg makes of
 * `captions-ass`. `width` is the width of the canvas in pixels, `seconds` the time since the text appeared.
 */
export function paintText(context: Context, layout: CaptionLayout, raw: string, look: TextLook | undefined, width: number, seconds: number, length: number): void {
  const text = shownText(raw, look);
  context.save();
  const scale = width / layout.frameWidth;
  context.scale(scale, scale);
  setFont(context, layout);
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.lineJoin = 'round';
  context.lineWidth = layout.outline * 2;
  const measure = (line: string) => context.measureText(line).width;
  const lines = wrapCaption(text, layout.frameWidth - 2 * layout.side, measure);
  const height = lines.length * layout.lineHeight;
  const span = Math.min(TEXT_ANIMATION_SECONDS, length / 2);
  const moves = look?.animation === 'fade' || look?.animation === 'rise';
  const shown = moves ? fadeAt(seconds, length, span, span) : 1;
  const drop = look?.animation === 'rise' ? layout.lineHeight * TEXT_RISE * (1 - Math.min(1, seconds / span)) : 0;
  const middle = layout.middle?.x ?? layout.frameWidth / 2;
  const top = (layout.middle ? layout.middle.y - height / 2 : layout.frameHeight - layout.bottom - height) + drop;
  const share = Math.min(1 - 1e-9, Math.max(0, seconds / length));
  const current = layout.highlight || look?.animation === 'words' ? wordShares(text).findIndex((word) => share < word.end) : -1;

  const rows = lines.map((line, i) => ({ line, left: middle - measure(line) / 2, y: top + i * layout.lineHeight }));
  if (layout.box) {
    // One shape, so that a see-through box is not darker where two lines meet.
    context.beginPath();
    for (const { line, left, y } of rows)
      if (line) context.rect(left - layout.box.padding, y - layout.box.padding, measure(line) + 2 * layout.box.padding, layout.lineHeight + 2 * layout.box.padding);
    context.globalAlpha = layout.box.opacity * shown;
    context.fillStyle = layout.box.color;
    context.fill();
  }
  // The shadow lies under the text of every line, and every outline under every letter.
  for (const pass of ['shadow', 'outline', 'letters'] as const) {
    if (pass === 'shadow' && layout.shadow === 0) continue;
    if (pass !== 'letters' && (layout.box || (pass === 'outline' && layout.outline === 0))) continue;
    const offset = pass === 'shadow' ? layout.shadow : 0;
    context.globalAlpha = shown * (pass === 'shadow' ? layout.shadowOpacity : 1);
    context.strokeStyle = pass === 'shadow' ? '#000' : layout.outlineColor;
    let word = 0;
    for (const { line, left, y } of rows) {
      let x = left + offset;
      const base = y + layout.ascent + offset;
      const pieces = current < 0 ? [line] : line.split(/(\s+)/);
      for (const piece of pieces) {
        const isWord = current >= 0 && piece.trim() !== '';
        if (!(look?.animation === 'words' && isWord && word > current)) {
          if (pass === 'letters') {
            context.fillStyle = isWord && word === current && layout.highlight ? layout.highlight : layout.color;
            context.fillText(piece, x, base);
          } else {
            if (layout.outline > 0) context.strokeText(piece, x, base);
            if (pass === 'shadow') {
              context.fillStyle = '#000';
              context.fillText(piece, x, base);
            }
          }
        }
        if (isWord) word += 1;
        x += measure(piece);
      }
    }
  }
  context.restore();
}
