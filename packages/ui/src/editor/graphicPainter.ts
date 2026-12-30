import { type FrameSize, type TextFont, titleLayout } from '../../../media-local/src/frame-layout';
import { graphicFade, type GraphicItem, graphicItems, type GraphicTitle } from '../../../media-local/src/graphics';
import { fadeAt } from '../../../media-local/src/visual-effects';
import { paintText } from './textPainter';

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const EM = 100;
/** The pieces of a graphic stay the same while it plays. A font that has just loaded changes the widths, so the key has one. */
const known = new WeakMap<GraphicTitle, { key: string; items: GraphicItem[] }>();

function itemsOf(context: Context, title: GraphicTitle, frame: FrameSize): GraphicItem[] {
  const measure = (text: string, font: TextFont) => {
    context.font = `${font.weight} ${EM}px "${font.family}", Arial, sans-serif`;
    context.fontKerning = 'none';
    return context.measureText(text).width / EM;
  };
  const key = `${frame.width}x${frame.height} ${measure(title.text, titleLayout(frame, title.style).font)}`;
  const found = known.get(title);
  if (found?.key === key) return found.items;
  const items = graphicItems(title, frame, measure);
  known.set(title, { key, items });
  return items;
}

/** Draws a mark or a card. `seconds` is the time since it appeared, and `width` the width of the canvas in pixels. */
export function paintGraphic(context: Context, title: GraphicTitle, frame: FrameSize, width: number, seconds: number): void {
  context.save();
  const items = itemsOf(context, title, frame);
  context.restore();
  const scale = width / titleLayout(frame).frameWidth;
  for (const item of items) {
    if (seconds < item.from - 1e-6 || seconds >= item.to - 1e-6) continue;
    const { born, end, fadeIn, fadeOut } = graphicFade(item, title.durationSeconds);
    if (item.kind === 'text') {
      paintText(context, titleLayout(frame, item.look), { startSeconds: born, endSeconds: end, text: item.text }, item.look, width, seconds - born);
      continue;
    }
    context.save();
    context.scale(scale, scale);
    context.globalAlpha = item.opacity * fadeAt(seconds - born, end - born, fadeIn, fadeOut);
    context.fillStyle = item.color;
    context.beginPath();
    for (const outline of item.outlines) {
      for (let i = 0; i < outline.length; i += 2) context[i === 0 ? 'moveTo' : 'lineTo'](outline[i]!, outline[i + 1]!);
      context.closePath();
    }
    context.fill();
    context.restore();
  }
}
