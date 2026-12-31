import {
  bend,
  type CaptionLayout,
  drawnLook,
  gradientSpan,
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

type Paint = string | CanvasGradient;

/** Draws a shape in one paint with soft edges. `deviation` is in pixels of the canvas. Safari has no canvas filters, but it has shadows. */
function paintSoft(context: Context, paint: Paint, deviation: number, draw: (target: OffscreenCanvasRenderingContext2D) => void): void {
  const { width, height } = context.canvas;
  const layer = () => new OffscreenCanvas(width, height).getContext('2d')!;
  const shape = layer();
  shape.setTransform(context.getTransform());
  draw(shape);
  // The shape itself lies outside this layer, so only its shadow is on it.
  const soft = layer();
  soft.shadowColor = '#000';
  soft.shadowBlur = deviation * 2;
  soft.shadowOffsetX = width * 2;
  soft.drawImage(shape.canvas, -width * 2, 0);
  soft.shadowColor = 'transparent';
  soft.globalCompositeOperation = 'source-in';
  // The colours go where they are on the text, also outside its letters.
  soft.setTransform(context.getTransform());
  soft.fillStyle = paint;
  const corner = soft.getTransform().inverse();
  soft.beginPath();
  for (const [x, y] of [[0, 0], [width, 0], [width, height], [0, height]] as const) {
    const at = new DOMPoint(x, y).matrixTransform(corner);
    soft.lineTo(at.x, at.y);
  }
  soft.fill();
  context.save();
  context.resetTransform();
  context.drawImage(soft.canvas, 0, 0);
  context.restore();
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
export function paintText(context: Context, layout: CaptionLayout, part: TextPart, stored: TextLook | undefined, width: number, seconds: number): void {
  const look = stored && drawnLook(stored);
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
  const straight = RIGHT_TO_LEFT.test(text);
  const whole = straight && !times && !part.marks?.length && typed === Number.POSITIVE_INFINITY;

  /** Pieces of one font and size, with their widths. */
  const measured = (word: string, index: number) =>
    wordRuns(layout, word, markOf(part.marks, index)).map((run) => {
      setFont(context, run.font, run.size);
      const extra = layout.spacing * lettersOf(run.text).length;
      return { ...run, width: context.measureText(run.text).width + extra, ascent: run.size * run.font.ascent, descent: run.size * run.font.descent };
    });
  setFont(context, layout.font, layout.fontSize);
  const space = context.measureText(' ').width + layout.spacing;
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
    const own = words.length === 1 && !words[0]!.runs.some((run) => run.font.id === 'emoji') ? [] : [{ ascent: layout.ascent, descent: layout.lineHeight - layout.ascent }];
    const runs = [...words.flatMap((word) => word.runs), ...own];
    return { words, width: words.length > 0 ? lineWidth(words) : 0, ascent: Math.max(...runs.map((run) => run.ascent)), descent: Math.max(...runs.map((run) => run.descent)) };
  });
  const height = rows.reduce((sum, row) => sum + row.ascent + row.descent, 0);
  const soft = move?.soft;
  const arrived = soft ? Math.max(0, Math.min(1, (seconds - soft.sharp) / (soft.until - soft.sharp))) : 1;
  const shown = move ? arrived * fadeAt(seconds, length, move.fadeIn, move.fadeOut) : 1;
  const away = move?.from ? 1 - Math.min(1, seconds / move.arrive!) : 0;
  const middle = layout.middle?.x ?? layout.frameWidth / 2;
  const top = layout.middle ? layout.middle.y - height / 2 : layout.frameHeight - layout.bottom - height;
  context.translate(away * (move?.from?.x ?? 0) * layout.frameWidth, away * (move?.from?.y ?? 0) * layout.lineHeight);
  // The size changes about the point the text is placed by. Edges keep their width, as they do in FFmpeg.
  const size = sizeAt(move?.size, seconds);
  const anchor = layout.middle ? layout.middle.y : layout.frameHeight - layout.bottom;
  context.translate(middle, anchor);
  context.rotate((layout.angle * Math.PI) / 180);
  context.scale(size, size);
  context.translate(-middle, -anchor);
  context.lineWidth = (layout.outline * 2) / size;

  /** The colour of words without one of their own. */
  let fill: Paint = layout.color;
  if (layout.gradient) {
    const { top: from, bottom: to } = gradientSpan(layout, height);
    // The colours stay in place on the frame while the text moves and turns.
    const back = context.getTransform().inverse();
    const [a, b] = [from, to].map((at) => new DOMPoint(0, at * scale).matrixTransform(back));
    const blend = context.createLinearGradient(a!.x, a!.y, b!.x, b!.y);
    blend.addColorStop(0, layout.color);
    blend.addColorStop(1, layout.gradient);
    fill = blend;
  }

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
  const boxOf = (target: Context, runs: { width: number; ascent: number; descent: number }[], left: number, base: number, padding: number) => {
    let x = left;
    for (const run of runs) {
      target.rect(x - padding, base - run.ascent - padding, run.width + 2 * padding, run.ascent + run.descent + 2 * padding);
      x += run.width;
    }
  };
  const bent = layout.curve && !straight ? bend(layout, Math.max(0, ...rows.map((row) => row.width)), placed.map((row) => row.base), height) : null;
  const holes = layout.cutout && !straight;
  /** A piece of a word, letter by letter when there is extra room between them. */
  const stamp = (target: Context, run: { text: string; font: TextFont }, x: number, base: number, offset: { x: number; y: number }, edge: boolean) => {
    const put = (piece: string, at: number, y: number) => (edge ? target.strokeText(piece, at, y) : target.fillText(piece, at, y));
    if (layout.spacing === 0 && !bent && !holes) return put(run.text, x + offset.x, base + offset.y);
    let at = x;
    for (const letter of lettersOf(run.text)) {
      const width = target.measureText(letter).width;
      if (bent) {
        const place = bent.at(at + width / 2 - middle, base);
        target.save();
        target.translate(place.x + offset.x, place.y + offset.y);
        target.rotate((place.angle * Math.PI) / 180);
        put(letter, -width / 2, 0);
        target.restore();
      } else put(letter, at + offset.x, base + offset.y);
      at += width + layout.spacing;
    }
  };
  const paintOf = (word: number): Paint => (layout.highlight && word === current ? layout.highlight : (markOf(part.marks, word).color ?? fill));
  /** Every letter that is there. `color` is one colour for all of them, and `only` leaves out words in another paint. */
  const letters = (edge: boolean, { target = context, offset = { x: 0, y: 0 }, color, only }: { target?: Context; offset?: { x: number; y: number }; color?: string; only?: Paint } = {}) => {
    for (const { words, base } of placed) {
      for (const word of words) {
        if (word.seen === 0 || (only && paintOf(word.index) !== only)) continue;
        if (!edge) target.fillStyle = color ?? paintOf(word.index);
        let x = word.left;
        for (const run of word.seen < word.letters.length ? measured(word.letters.slice(0, word.seen).join(''), word.index) : word.runs) {
          setFont(target, run.font, run.size);
          // Emoji have their own colours, and neither edge nor shadow.
          if (run.font.id !== 'emoji' || (!edge && !color)) stamp(target, run, x, base, offset, edge);
          x += run.width;
        }
      }
    }
  };
  if (layout.box) {
    const target = holes ? new OffscreenCanvas(context.canvas.width, context.canvas.height).getContext('2d')! : context;
    target.setTransform(context.getTransform());
    // One shape, so that a see-through box is not darker where two lines meet.
    const padding = layout.box.padding / size;
    const gap = { width: space, ascent: layout.ascent, descent: layout.lineHeight - layout.ascent };
    target.beginPath();
    for (const { words, base } of placed) {
      words.forEach((word, i) => {
        boxOf(target, word.runs, word.left, base, padding);
        if (i > 0) boxOf(target, [gap], Math.min(word.left + word.width, words[i - 1]!.left + words[i - 1]!.width), base, padding);
      });
    }
    target.fillStyle = layout.box.color;
    context.globalAlpha = layout.box.opacity * shown;
    target.fill();
    if (holes) {
      // The letters are taken out of the box before it lies on the video.
      target.globalCompositeOperation = 'destination-out';
      letters(false, { target: target as Context, color: '#000' });
      context.resetTransform();
      context.drawImage(target.canvas, 0, 0);
      context.restore();
      return;
    }
  }
  if (layout.glow) {
    const { color, reach, blur } = layout.glow;
    context.globalAlpha = shown;
    paintSoft(context, color, blur * scale, (target) => {
      target.lineJoin = 'round';
      target.lineWidth = (reach * 2) / size;
      letters(true, { target });
      letters(false, { target, color });
    });
  }
  if (layout.highlightBox) {
    const { color, padding } = layout.highlightBox;
    context.beginPath();
    for (const { words, base } of placed) for (const word of words) if (word.index === current && word.seen > 0) boxOf(context, word.runs, word.left, base, padding / size);
    context.globalAlpha = shown;
    context.fillStyle = color;
    context.fill();
  }
  context.globalAlpha = shown;
  if (!layout.box) {
    // The shadow lies under the text of every line, and every outline under every letter.
    if (layout.shadow > 0) {
      // It falls down and to the right, also when the text is tilted.
      const [sin, cos] = [Math.sin((layout.angle * Math.PI) / 180), Math.cos((layout.angle * Math.PI) / 180)];
      const offset = { x: ((cos + sin) * layout.shadow) / size, y: ((cos - sin) * layout.shadow) / size };
      context.globalAlpha = shown * layout.shadowOpacity;
      context.strokeStyle = '#000';
      if (layout.outline > 0) letters(true, { offset });
      letters(false, { offset, color: '#000' });
      context.globalAlpha = shown;
    }
    context.strokeStyle = layout.outlineColor;
    if (layout.outline > 0) letters(true);
  }
  letters(false);
  if (soft && seconds < soft.until) {
    context.globalAlpha = Math.min(1, seconds / soft.seen);
    const deviation = layout.fontSize * soft.blur * (1 - seconds / soft.until) * scale;
    const paints = new Set(placed.flatMap(({ words }) => words.map((word) => paintOf(word.index))));
    for (const only of paints) paintSoft(context, only, deviation, (target) => letters(false, { target, color: '#000', only }));
  }
  context.restore();
}
