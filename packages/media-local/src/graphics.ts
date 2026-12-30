/**
 * Marks that draw themselves and cards that move. Pure: a graphic becomes filled shapes and plain texts with times, and the
 * preview, the browser export and FFmpeg all draw that same list. The words of a card are the lines of its text.
 */
import { captionLayout, fontRuns, type FrameSize, runFontSize, type TextFont, type TextLook, textFont, titleLayout, wordsOf, wrapWords } from './frame-layout';

/** The same as the stored `TextGraphic`. */
export interface Graphic {
  id: string;
  color?: string;
  accent?: string;
  opacity?: number;
  thickness?: number;
  drawSeconds?: number;
  width?: number;
  height?: number;
  angle?: number;
  bullets?: string;
  times?: number[];
  countFrom?: number;
}

export interface GraphicTitle {
  startSeconds: number;
  durationSeconds: number;
  text: string;
  style?: TextLook;
  graphic: Graphic;
}
export const hasGraphic = <Title extends { graphic?: Graphic }>(title: Title): title is Title & { graphic: Graphic } => title.graphic !== undefined;

export const MARKS = [
  { id: 'arrow', label: 'Arrow', width: 380, height: 150 },
  { id: 'arrow_curved', label: 'Curved arrow', width: 340, height: 260 },
  { id: 'underline', label: 'Underline', width: 520, height: 30 },
  { id: 'circle', label: 'Circle', width: 460, height: 260 },
  { id: 'strike', label: 'Strike-through', width: 520, height: 40 },
  { id: 'tick', label: 'Tick', width: 220, height: 180 },
  { id: 'cross', label: 'Cross', width: 190, height: 190 },
  { id: 'brackets', label: 'Corner brackets', width: 560, height: 360 },
] as const;

/** `fields` names the lines of the text. A list has as many lines as it has items. */
export const CARDS = [
  { id: 'list', label: 'List', fields: null },
  { id: 'quote', label: 'Quote', fields: ['Words', 'Who said it'] },
  { id: 'counter', label: 'Counting number', fields: ['Number', 'Words under it'] },
  { id: 'compare', label: 'Before and after', fields: ['First label', 'First words', 'Second label', 'Second words'] },
  { id: 'step', label: 'Step', fields: ['Number', 'Words'] },
  { id: 'name', label: 'Name label', fields: ['Name', 'What they do'] },
] as const;

export const MOST_LIST_ITEMS = 7;
export const BULLETS = [
  { id: 'number', label: 'Numbers' },
  { id: 'tick', label: 'Ticks' },
  { id: 'cross', label: 'Crosses' },
  { id: 'none', label: 'Nothing' },
] as const;

export const markOfGraphic = (graphic: Pick<Graphic, 'id'>) => MARKS.find(({ id }) => id === graphic.id);
export const cardOfGraphic = (graphic: Pick<Graphic, 'id'>) => CARDS.find(({ id }) => id === graphic.id);

/** Width of a text in one font, for 1 em. */
type Measure = (text: string, font: TextFont) => number;

/** A filled shape. Every outline is a list of x and y, on the frame that `CaptionLayout` measures on. */
interface GraphicShape {
  kind: 'shape';
  outlines: number[][];
  color: string;
  opacity: number;
}
interface GraphicText {
  kind: 'text';
  text: string;
  look: TextLook;
}
/** Seconds are counted from the start of the graphic. An item fades in from `born`, and out with the whole graphic. */
export type GraphicItem = (GraphicShape | GraphicText) & { from: number; to: number; born: number };

/** How often a movement shows a new step. */
const STEP = 0.04;
const FADE = 0.25;
/** Long before the start, so an item is there at once. */
const AT_ONCE = -10;
const INK = '#17171c';

type Point = readonly [number, number];
type Line = Point[];

const mixed = (a: number, b: number, t: number) => a + (b - a) * t;
const eased = (t: number) => 1 - (1 - t) ** 3;
/** Goes a little too far and comes back. */
const springy = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const curve = (count: number, at: (t: number) => Point): Line => Array.from({ length: count + 1 }, (_, i) => at(i / count));

/** Dark letters on a light colour, light letters on a dark one. */
export function inkOn(color: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)) as [number, number, number];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? INK : '#ffffff';
}

/** The strokes of each mark, in the order they are drawn, around 0. Strokes in one group are drawn together. */
function strokes(id: string, w: number, h: number): Line[][] {
  const at = (points: Point[]): Line => points.map(([x, y]) => [x * w, y * h]);
  /** The head keeps its shape when the arrow is stretched. */
  const head = ([x, y]: Point, turn: number, size: number): Line[] =>
    [-1, 1].map((side) => [[x, y], [x - size * Math.cos(turn + side * 0.65), y - size * Math.sin(turn + side * 0.65)]]);
  switch (id) {
    case 'arrow':
      return [[curve(16, (t) => [mixed(-w, w, t), Math.sin(t * Math.PI) * -h * 0.12])], head([w, 0], 0.08, h * 0.95)];
    case 'arrow_curved': {
      const bend = curve(24, (t) => [(1 - t) ** 2 * -w + 2 * t * (1 - t) * -w * 0.75 + t * t * w, (1 - t) ** 2 * h + 2 * t * (1 - t) * -h * 1.1 + t * t * -h * 0.45]);
      const [a, b] = [bend.at(-2)!, bend.at(-1)!];
      return [[bend], head(b, Math.atan2(b[1] - a[1], b[0] - a[0]), Math.min(w, h) * 0.62)];
    }
    case 'underline':
      return [[curve(24, (t) => [mixed(-w, w, t), h * (0.5 - Math.sin(t * Math.PI) * 1.1 + t * 0.4)])]];
    case 'strike':
      return [[curve(16, (t) => [mixed(-w, w, t), h * (0.6 - t * 1.2 + Math.sin(t * Math.PI * 2) * 0.12)])]];
    case 'circle':
      // A hand does not end where it began.
      return [[curve(64, (t) => {
        const turn = -2 + t * Math.PI * 2.16;
        const far = 0.94 + 0.1 * t;
        return [Math.cos(turn) * w * far, Math.sin(turn) * h * far];
      })]];
    case 'tick':
      return [[at([[-1, 0.1], [-0.35, 0.95]])], [at([[-0.35, 0.95], [1, -0.95]])]];
    case 'cross':
      return [[at([[-1, -1], [1, 1]])], [at([[1, -1], [-1, 1]])]];
    case 'brackets': {
      const arm = Math.min(w, h) * 0.5;
      return [([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).flatMap(([x, y]): Line[] => [
        [[x * w, y * h], [x * (w - arm), y * h]],
        [[x * w, y * h], [x * w, y * (h - arm)]],
      ])];
    }
    default:
      return [];
  }
}

const lengthOf = (line: Line) => line.reduce((sum, [x, y], i) => (i === 0 ? 0 : sum + Math.hypot(x - line[i - 1]![0], y - line[i - 1]![1])), 0);

/** The first part of a line, up to a length. */
function partOf(line: Line, length: number): Line {
  const part: Line = [line[0]!];
  let left = length;
  for (let i = 1; i < line.length && left > 0; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const step = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const share = step === 0 ? 1 : Math.min(1, left / step);
    part.push([mixed(a[0], b[0], share), mixed(a[1], b[1], share)]);
    left -= step;
  }
  return part;
}

/** A line as a shape with round ends. All shapes turn the same way, so where two overlap both stay filled. */
function thick(line: Line, width: number): number[] {
  const r = width / 2;
  const turns = line.map((_, i) => {
    const [a, b] = [line[Math.max(0, i - 1)]!, line[Math.min(line.length - 1, i + 1)]!];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  });
  const outline: number[] = [];
  const add = ([x, y]: Point, turn: number) => outline.push(x + Math.cos(turn) * r, y + Math.sin(turn) * r);
  line.forEach((point, i) => add(point, turns[i]! - Math.PI / 2));
  for (let i = 1; i < 8; i++) add(line.at(-1)!, turns.at(-1)! - Math.PI / 2 + (Math.PI * i) / 8);
  for (let i = line.length - 1; i >= 0; i--) add(line[i]!, turns[i]! + Math.PI / 2);
  for (let i = 1; i < 8; i++) add(line[0]!, turns[0]! + Math.PI / 2 + (Math.PI * i) / 8);
  return outline;
}

/** The strokes of a mark when a share of it is drawn. */
function drawn(groups: Line[][], share: number, width: number): number[][] {
  const lengths = groups.map((group) => Math.max(...group.map(lengthOf)));
  let left = lengths.reduce((sum, length) => sum + length, 0) * share;
  return groups.flatMap((group, i) => {
    const part = Math.min(1, left / lengths[i]!);
    left -= lengths[i]!;
    return part > 1e-6 ? group.map((line) => thick(partOf(line, lengthOf(line) * part), width)) : [];
  });
}

function rounded(x: number, y: number, w: number, h: number, radius: number): number[] {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  return ([[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]] as const).flatMap(([cx, cy, quarter]) =>
    Array.from({ length: 9 }, (_, i) => (Math.PI / 2) * (quarter + i / 8)).flatMap((turn) => [cx + Math.cos(turn) * r, cy + Math.sin(turn) * r]),
  );
}

const moved = (outline: number[], by: (x: number, y: number) => Point): number[] => {
  const out: number[] = [];
  for (let i = 0; i < outline.length; i += 2) out.push(...by(outline[i]!, outline[i + 1]!));
  return out;
};

/** What a card is made of, before it moves. */
type Piece = { outlines: number[][]; color: string; opacity?: number } | { text: string; x: number; y: number; size: number; color: string };

function scaled(pieces: Piece[], by: number, [ax, ay]: Point): Piece[] {
  const put = (x: number, y: number): Point => [ax + (x - ax) * by, ay + (y - ay) * by];
  return pieces.map((piece) => {
    if ('outlines' in piece) return { ...piece, outlines: piece.outlines.map((outline) => moved(outline, put)) };
    const [x, y] = put(piece.x, piece.y);
    return { ...piece, x, y, size: piece.size * by };
  });
}

/** The number in a text such as `$1,250.50` or `3x`. */
const NUMBER = /-?\d[\d,]*(?:\.\d+)?/;
export function countedText(text: string, from: number, share: number): string {
  const found = NUMBER.exec(text)?.[0];
  if (!found || share >= 1) return text;
  const value = mixed(from, Number(found.replaceAll(',', '')), share);
  const shown = Math.abs(value).toFixed(found.split('.')[1]?.length ?? 0);
  const [whole, rest] = shown.split('.') as [string, string?];
  const grouped = found.includes(',') ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole;
  return text.replace(NUMBER, () => `${value < 0 && Number(shown) !== 0 ? '-' : ''}${grouped}${rest === undefined ? '' : `.${rest}`}`);
}

/** When each item of a list comes, for those without a time of their own. */
export function itemTimes(count: number, length: number, times: readonly number[] = []): number[] {
  const gap = Math.min(1, (length * 0.7) / Math.max(1, count));
  return Array.from({ length: count }, (_, i) => times[i] ?? 0.3 + i * gap);
}

/** Everything a graphic draws, in drawing order. An unknown one, from a newer version, draws nothing. */
export function graphicItems(title: GraphicTitle, frame: FrameSize, measure: Measure): GraphicItem[] {
  const { graphic, style = {} } = title;
  const length = title.durationSeconds;
  const plain = captionLayout('hormozi_pop', frame);
  const { frameWidth } = plain;
  /** Letters of size 1, whatever the shape of the frame. */
  const letters = plain.fontSize;
  const font = textFont(style.font);
  const layout = titleLayout(frame, { font: style.font });
  const unit = style.size ?? 1;
  const [cx, cy] = [(style.position?.x ?? 0.5) * frameWidth, (style.position?.y ?? 0.5) * plain.frameHeight];
  const room = frameWidth - 2 * plain.side;
  const items: GraphicItem[] = [];

  const widthOf = (text: string, size: number) => (fontRuns(text, font).reduce((sum, run) => sum + measure(run.text, run.font) * runFontSize(layout, run.font), 0) * size) / letters;
  /** Lines of a text that fit a width, in letters that are made smaller when one word does not. */
  const fitted = (text: string, size: number, width: number) => {
    const words = wordsOf(text);
    const own = size * Math.min(1, width / Math.max(1, ...words.map((word) => widthOf(word, size))));
    return { size: own, lines: words.length > 0 ? wrapWords(words, width + 0.01, (line) => widthOf(line.join(' '), own)).map((line) => line.join(' ')) : [] };
  };
  type Block = ReturnType<typeof fitted>;
  const tall = ({ size, lines }: Block) => size * 1.25 * lines.length;
  const wide = ({ size, lines }: Block) => Math.max(0, ...lines.map((line) => widthOf(line, size)));
  /** Lines under each other. `x` is their left side, or their middle. */
  const block = ({ size, lines }: Block, x: number, top: number, color: string, align: 'left' | 'middle' = 'left'): Piece[] =>
    lines.map((text, i) => ({ text, x: align === 'left' ? x + widthOf(text, size) / 2 : x, y: top + size * 1.25 * (i + 0.5), size, color }));

  const add = (pieces: Piece[], from: number, to = length, born = AT_ONCE) => {
    const time = { from, to: Math.min(to, length), born };
    if (time.to <= from) return;
    for (const piece of pieces) {
      if ('outlines' in piece) {
        if (piece.outlines.length > 0) items.push({ kind: 'shape', ...time, outlines: piece.outlines, color: piece.color, opacity: piece.opacity ?? 1 });
        continue;
      }
      // A box that cannot be seen takes away the edge and the shadow of the letters, which a card does not need.
      const look: TextLook = {
        ...(style.font ? { font: style.font } : {}),
        size: piece.size / letters,
        color: piece.color,
        box: { color: '#000000', opacity: 0 },
        position: { x: piece.x / frameWidth, y: piece.y / plain.frameHeight },
        animation: 'fade',
      };
      items.push({ kind: 'text', ...time, text: piece.text, look });
    }
  };
  /** Draws a movement in steps, and then how it ends. `t` goes from 0 to 1. */
  const move = (from: number, seconds: number, at: (t: number) => Piece[]) => {
    const steps = Math.max(1, Math.round(seconds / STEP));
    for (let i = 0; i < steps; i++) add(at(i / steps), from + i * STEP, from + (i + 1) * STEP);
    add(at(1), from + steps * STEP);
  };
  const pop = (pieces: Piece[], from: number, anchor: Point) => move(from, 0.32, (t) => scaled(pieces, mixed(0.4, 1, springy(t)), anchor));

  const mark = markOfGraphic(graphic);
  if (mark) {
    const groups = strokes(mark.id, (mark.width / 2) * unit * (graphic.width ?? 1), (mark.height / 2) * unit * (graphic.height ?? 1));
    const turn = ((graphic.angle ?? 0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const width = 16 * unit * (graphic.thickness ?? 1);
    move(0, Math.min(graphic.drawSeconds ?? 0.6, length), (t) => {
      const outlines = drawn(groups, 1 - (1 - t) ** 2, width).map((outline) => moved(outline, (x, y) => [cx + x * cos - y * sin, cy + x * sin + y * cos]));
      // Like the letters of a text, it has a shadow, to be seen on a picture of the same colour.
      const shade = outlines.map((outline) => moved(outline, (x, y) => [x + width * 0.14, y + width * 0.2]));
      return [{ outlines: shade, color: '#000000', opacity: 0.4 }, { outlines, color: graphic.color ?? '#ffe14d' }];
    });
    return items;
  }

  const written = (style.upperCase ? title.text.toUpperCase() : title.text).split('\n').map((line) => line.trim());
  const line = (i: number) => written[i] ?? '';
  const accent = graphic.accent ?? '#ffe14d';
  switch (graphic.id) {
    case 'list': {
      const panel = graphic.color ?? '#111111';
      const color = style.color ?? inkOn(panel);
      const bullets = graphic.bullets ?? 'number';
      const size = 46 * unit;
      const [padding, gap] = [40 * unit, 22 * unit];
      const width = Math.min(820 * unit * (graphic.width ?? 1), room);
      const column = bullets === 'none' ? 0 : 74 * unit;
      const rows = written.filter(Boolean).map((words) => fitted(words, size, width - 2 * padding - column));
      const height = rows.reduce((sum, row) => sum + tall(row), 2 * padding + gap * Math.max(0, rows.length - 1));
      const [left, top] = [cx - width / 2, cy - height / 2];
      add([{ outlines: [rounded(left, top, width, height, 28 * unit)], color: panel, opacity: graphic.opacity ?? 0.72 }], 0, length, 0);
      const times = itemTimes(rows.length, length, graphic.times);
      let y = top + padding;
      rows.forEach((row, i) => {
        const middle = y + row.size * 0.625;
        const at = times[i]!;
        // The numbers show from the start how many items will come.
        if (bullets === 'number') add([{ text: String(i + 1), x: left + padding + size * 0.45, y: middle, size, color: accent }], 0, length, 0);
        if (bullets === 'tick' || bullets === 'cross') {
          const groups = strokes(bullets, (bullets === 'tick' ? 21 : 16) * unit, 16 * unit);
          const px = left + padding + 22 * unit;
          move(at, 0.24, (t) => [{ outlines: drawn(groups, t, 9 * unit).map((outline) => moved(outline, (x, down) => [px + x, middle + down])), color: accent }]);
        }
        add(block(row, left + padding + column, y, color), at, length, at);
        y += tall(row) + gap;
      });
      break;
    }
    case 'quote': {
      const paper = graphic.color ?? '#ffffff';
      const color = style.color ?? inkOn(paper);
      const width = Math.min(760 * unit * (graphic.width ?? 1), room);
      const padding = 46 * unit;
      const words = fitted(line(0), 50 * unit, width - 2 * padding);
      const who = fitted(line(1), 32 * unit, width - 2 * padding - 34 * unit);
      const named = who.lines.length > 0;
      const height = 2 * padding + tall(words) + (named ? 20 * unit + tall(who) : 0);
      const [left, top] = [cx - width / 2, cy - height / 2];
      const foot = top + padding + tall(words) + 20 * unit;
      const tip: Point = [left + 48 * unit, top + height + 52 * unit];
      const base = top + height - unit;
      // It grows out of the point of the bubble.
      pop(
        [
          { outlines: [[left + 60 * unit, base, left + 130 * unit, base, ...tip], rounded(left, top, width, height, 34 * unit)], color: paper, opacity: graphic.opacity ?? 1 },
          ...block(words, left + padding, top + padding, color),
          ...(named ? [{ outlines: [rounded(left + padding, foot + 4 * unit, 10 * unit, tall(who) - 8 * unit, 5 * unit)], color: accent }] : []),
          ...block(who, left + padding + 34 * unit, foot, color),
        ],
        0,
        tip,
      );
      break;
    }
    case 'counter': {
      const panel = graphic.color ?? '#111111';
      const padding = 44 * unit;
      const most = room - 2 * padding;
      const full = line(0);
      const size = Math.min(150 * unit, (150 * unit * most) / Math.max(1, widthOf(full, 150 * unit)));
      const label = fitted(line(1), 44 * unit, Math.min(most, 700 * unit));
      const width = Math.min(room, Math.max(300 * unit, widthOf(full, size) * 1.06, wide(label)) + 2 * padding);
      const height = 2 * padding + size * 1.15 + tall(label);
      const top = cy - height / 2;
      add([{ outlines: [rounded(cx - width / 2, top, width, height, 28 * unit)], color: panel, opacity: graphic.opacity ?? 0.8 }], 0, length, 0);
      add(block(label, cx, top + padding + size * 1.15, style.color ?? inkOn(panel), 'middle'), 0, length, 0);
      move(0, Math.min(graphic.drawSeconds ?? 1.2, length), (t) => [{ text: countedText(full, graphic.countFrom ?? 0, eased(t)), x: cx, y: top + padding + size * 0.55, size, color: accent }]);
      break;
    }
    case 'compare': {
      const gap = 24 * unit;
      const half = (Math.min(960 * unit * (graphic.width ?? 1), room) - gap) / 2;
      const padding = 34 * unit;
      const times = [graphic.times?.[0] ?? 0, graphic.times?.[1] ?? 0.7];
      const papers = [graphic.color ?? '#3a3a42', accent];
      const texts = papers.map((_, i) => ({ label: fitted(line(2 * i), 34 * unit, half - 2 * padding), words: fitted(line(2 * i + 1), 52 * unit, half - 2 * padding) }));
      const height = 2 * padding + 14 * unit + Math.max(...texts.map(({ label, words }) => tall(label) + tall(words)));
      const top = cy - height / 2;
      papers.forEach((paper, i) => {
        const { label, words } = texts[i]!;
        const left = cx + (i === 0 ? -half - gap / 2 : gap / 2);
        const color = style.color ?? inkOn(paper);
        const pieces: Piece[] = [
          { outlines: [rounded(left, top, half, height, 26 * unit)], color: paper, opacity: graphic.opacity ?? 1 },
          ...block(label, left + padding, top + padding, color),
          ...block(words, left + padding, top + padding + tall(label) + 14 * unit, color),
        ];
        pop(pieces, times[i]!, [left + half / 2, cy]);
      });
      break;
    }
    case 'step': {
      const paper = graphic.color ?? '#ffffff';
      const words = fitted(line(1), 56 * unit, room - 260 * unit);
      const height = Math.max(120 * unit, tall(words) + 44 * unit);
      const r = 74 * unit;
      const bar = r + 24 * unit + wide(words) + 50 * unit;
      const left = cx - (bar + r) / 2;
      const hub: Point = [left + r, cy];
      const number = fitted(line(0), 72 * unit, r * 1.5);
      // The bar slides out of the circle, and its words come when there is room for them.
      move(0.2, 0.32, (t) => [{ outlines: [rounded(hub[0], cy - height / 2, Math.max(1, bar * eased(t)), height, 30 * unit)], color: paper, opacity: graphic.opacity ?? 1 }]);
      add(block(words, hub[0] + r + 24 * unit, cy - tall(words) / 2, style.color ?? inkOn(paper)), 0.4, length, 0.4);
      pop([{ outlines: [rounded(hub[0] - r, cy - r, 2 * r, 2 * r, r)], color: accent }, ...block(number, hub[0], cy - tall(number) / 2, inkOn(accent), 'middle')], 0, hub);
      break;
    }
    case 'name': {
      const paper = graphic.color ?? '#111111';
      const color = style.color ?? inkOn(paper);
      const name = fitted(line(0), 60 * unit, room - 120 * unit);
      const role = fitted(line(1), 36 * unit, room - 120 * unit);
      const width = Math.max(wide(name), wide(role)) + 86 * unit;
      const height = tall(name) + tall(role) + 44 * unit;
      const [left, top] = [cx - width / 2, cy - height / 2];
      const strip = 14 * unit;
      const inside = left + strip + 32 * unit;
      // The strip grows first, then the panel opens from it.
      move(0.2, 0.32, (t) => [{ outlines: [rounded(left + strip, top, Math.max(1, (width - strip) * eased(t)), height, 0)], color: paper, opacity: graphic.opacity ?? 0.85 }]);
      move(0, 0.24, (t) => {
        const part = height * Math.max(0.05, eased(t));
        return [{ outlines: [rounded(left, cy - part / 2, strip, part, 0)], color: accent }];
      });
      add([...block(name, inside, top + 22 * unit, color), ...block(role, inside, top + 22 * unit + tall(name), color)], 0.4, length, 0.4);
      break;
    }
  }
  return items;
}

/** When an item fades. The texts of a graphic do so by the same numbers, through the animation `fade`. */
export function graphicFade({ born }: GraphicItem, length: number): { born: number; end: number; fadeIn: number; fadeOut: number } {
  const fade = FADE * Math.min(1, (length - born) / 0.5);
  return { born, end: length, fadeIn: fade, fadeOut: fade };
}
