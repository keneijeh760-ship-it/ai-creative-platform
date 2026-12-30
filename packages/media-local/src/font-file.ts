type Point = readonly [x: number, y: number];

/** A glyph of an emoji: its width for 1 em, and its shapes from back to front. */
export interface ColorGlyph {
  advance: number;
  layers: { glyph: number; color: string; opacity: number }[];
}

/** Reads what we need from a font file: which characters it can draw, how wide they are, and how tall its lines are. */
export interface FontFile {
  characters: ReadonlySet<number>;
  ascent: number;
  descent: number;
  /** Width of a character for 1 em. */
  advance(code: number): number;
  glyph(code: number): number;
  /** The outline of a glyph in the drawing language of ASS. `place` gets points for 1 em, with y upwards. */
  outline(glyph: number, place: (point: Point) => Point): string;
  /** The emoji that a text is drawn with. */
  emoji(text: string): ColorGlyph[];
}

export function readFont(font: Buffer): FontFile {
  const table = (name: string): Buffer => {
    for (let i = 0; i < font.readUInt16BE(4); i++) {
      const at = 12 + i * 16;
      if (font.toString('latin1', at, at + 4) === name) return font.subarray(font.readUInt32BE(at + 8), font.readUInt32BE(at + 8) + font.readUInt32BE(at + 12));
    }
    throw new Error(`No ${name} table`);
  };
  const cmap = table('cmap');
  const glyphs = new Map<number, number>();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const part = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    if (part.readUInt16BE(0) === 12) {
      for (let s = 0; s < part.readUInt32BE(12); s++) {
        const [start, end, first] = [0, 4, 8].map((at) => part.readUInt32BE(16 + s * 12 + at));
        for (let code = start!; code <= end!; code++) glyphs.set(code, first! + code - start!);
      }
    }
    if (part.readUInt16BE(0) !== 4) continue;
    const size = part.readUInt16BE(6);
    for (let s = 0; s < size; s += 2) {
      const end = part.readUInt16BE(14 + s);
      const start = part.readUInt16BE(16 + size + s);
      const delta = part.readUInt16BE(16 + size * 2 + s);
      const offsetAt = 16 + size * 3 + s;
      const offset = part.readUInt16BE(offsetAt);
      for (let code = start; code <= end && code < 0xffff; code++) {
        const found = offset === 0 ? code : part.readUInt16BE(offsetAt + offset + (code - start) * 2);
        const glyph = found === 0 ? 0 : (found + delta) & 0xffff;
        if (glyph !== 0) glyphs.set(code, glyph);
      }
    }
  }
  const perEm = table('head').readUInt16BE(18);
  const metrics = table('hmtx');
  const measured = table('hhea').readUInt16BE(34);
  const lines = table('OS/2');
  const width = (glyph: number) => metrics.readUInt16BE(Math.min(glyph, measured - 1) * 4) / perEm;
  let sequences: Sequences | null = null;
  return {
    characters: new Set(glyphs.keys()),
    ascent: lines.readUInt16BE(74) / perEm,
    descent: lines.readUInt16BE(76) / perEm,
    advance: (code) => width(glyphs.get(code) ?? 0),
    glyph: (code) => glyphs.get(code) ?? 0,
    outline: (glyph, place) => contours({ glyf: table('glyf'), loca: table('loca'), long: table('head').readUInt16BE(50) === 1 }, glyph).map((points) => drawn(points, (point) => place([point[0] / perEm, point[1] / perEm]))).join(' '),
    emoji: (text) => {
      sequences ??= readSequences(table('GSUB'));
      const parts = [...text].map((letter) => glyphs.get(letter.codePointAt(0)!) ?? 0);
      const found: ColorGlyph[] = [];
      for (let at = 0; at < parts.length; ) {
        const longest = sequences.get(parts[at]!)?.find(({ rest }) => rest.every((glyph, i) => parts[at + 1 + i] === glyph));
        const glyph = longest?.glyph ?? parts[at]!;
        found.push({ advance: width(glyph), layers: colorLayers(table('COLR'), table('CPAL'), glyph) });
        at += 1 + (longest?.rest.length ?? 0);
      }
      return found;
    },
  };
}

interface CurvePoint {
  x: number;
  y: number;
  on: boolean;
}

/** The outlines of a glyph in font units. A glyph can be put together from others. */
function contours(font: { glyf: Buffer; loca: Buffer; long: boolean }, glyph: number): CurvePoint[][] {
  const start = (index: number) => (font.long ? font.loca.readUInt32BE(index * 4) : font.loca.readUInt16BE(index * 2) * 2);
  const data = font.glyf.subarray(start(glyph), start(glyph + 1));
  if (data.length === 0) return [];
  const count = data.readInt16BE(0);
  let at = 10;
  if (count < 0) {
    const all: CurvePoint[][] = [];
    for (let flags = 0x20; flags & 0x20; ) {
      flags = data.readUInt16BE(at);
      const part = data.readUInt16BE(at + 2);
      const [dx, dy] = flags & 1 ? [data.readInt16BE(at + 4), data.readInt16BE(at + 6)] : [data.readInt8(at + 4), data.readInt8(at + 5)];
      at += flags & 1 ? 8 : 6;
      const next = () => data.readInt16BE((at += 2) - 2) / 16_384;
      let [a, b, c, d] = [1, 0, 0, 1];
      if (flags & 0x08) a = d = next();
      else if (flags & 0x40) [a, d] = [next(), next()];
      else if (flags & 0x80) [a, b, c, d] = [next(), next(), next(), next()];
      all.push(...contours(font, part).map((points) => points.map(({ x, y, on }) => ({ x: a * x + c * y + dx, y: b * x + d * y + dy, on }))));
    }
    return all;
  }
  const ends = Array.from({ length: count }, (_, i) => data.readUInt16BE(at + i * 2));
  at += count * 2;
  at += 2 + data.readUInt16BE(at);
  const total = (ends.at(-1) ?? -1) + 1;
  const flags: number[] = [];
  while (flags.length < total) {
    const flag = data[at++]!;
    const times = flag & 8 ? data[at++]! + 1 : 1;
    for (let i = 0; i < times; i++) flags.push(flag);
  }
  const axis = (short: number, same: number) => {
    let value = 0;
    return flags.map((flag) => {
      if (flag & short) value += flag & same ? data[at++]! : -data[at++]!;
      else if (!(flag & same)) value += data.readInt16BE((at += 2) - 2);
      return value;
    });
  };
  const xs = axis(2, 16);
  const ys = axis(4, 32);
  return ends.map((end, i) => flags.slice((ends[i - 1] ?? -1) + 1, end + 1).map((flag, n) => ({ x: xs[(ends[i - 1] ?? -1) + 1 + n]!, y: ys[(ends[i - 1] ?? -1) + 1 + n]!, on: (flag & 1) === 1 })));
}

/** One closed curve for ASS, which only knows curves with two control points. */
function drawn(points: readonly CurvePoint[], place: (point: Point) => Point): string {
  const between = (a: CurvePoint, b: CurvePoint): CurvePoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true });
  const full = points.flatMap((point, i) => {
    const next = points[(i + 1) % points.length]!;
    return point.on || next.on ? [point] : [point, between(point, next)];
  });
  const first = full.findIndex((point) => point.on);
  const ring = [...full.slice(first), ...full.slice(0, first), full[first]!];
  const write = (x: number, y: number) => place([x, y]).map((value) => Number(value.toFixed(2))).join(' ');
  let out = `m ${write(ring[0]!.x, ring[0]!.y)}`;
  let from = ring[0]!;
  for (let i = 1; i < ring.length; i++) {
    const point = ring[i]!;
    if (point.on) out += ` l ${write(point.x, point.y)}`;
    else {
      const to = ring[++i]!;
      const third = (end: CurvePoint) => write(end.x + ((point.x - end.x) * 2) / 3, end.y + ((point.y - end.y) * 2) / 3);
      out += ` b ${third(from)} ${third(to)} ${write(to.x, to.y)}`;
      from = to;
      continue;
    }
    from = point;
  }
  return out;
}

/** For the first glyph of a sequence, what can follow it and which glyph they make together. Longest first. */
type Sequences = Map<number, { rest: number[]; glyph: number }[]>;

/** Only what `make-emoji-font.py` writes: plain ligatures. */
function readSequences(gsub: Buffer): Sequences {
  const found: Sequences = new Map();
  const lookups = gsub.subarray(gsub.readUInt16BE(8));
  for (let l = 0; l < lookups.readUInt16BE(0); l++) {
    const lookup = lookups.subarray(lookups.readUInt16BE(2 + l * 2));
    for (let s = 0; s < lookup.readUInt16BE(4); s++) {
      let table = lookup.subarray(lookup.readUInt16BE(6 + s * 2));
      let kind = lookup.readUInt16BE(0);
      if (kind === 7) [kind, table] = [table.readUInt16BE(2), table.subarray(table.readUInt32BE(4))];
      if (kind !== 4) continue;
      const coverage = table.subarray(table.readUInt16BE(2));
      const firsts: number[] = [];
      for (let i = 0; i < coverage.readUInt16BE(2); i++) {
        if (coverage.readUInt16BE(0) === 1) firsts.push(coverage.readUInt16BE(4 + i * 2));
        else for (let glyph = coverage.readUInt16BE(4 + i * 6); glyph <= coverage.readUInt16BE(6 + i * 6); glyph++) firsts.push(glyph);
      }
      firsts.forEach((first, i) => {
        const set = table.subarray(table.readUInt16BE(6 + i * 2));
        const list = found.get(first) ?? [];
        for (let n = 0; n < set.readUInt16BE(0); n++) {
          const one = set.subarray(set.readUInt16BE(2 + n * 2));
          list.push({ glyph: one.readUInt16BE(0), rest: Array.from({ length: one.readUInt16BE(2) - 1 }, (_, k) => one.readUInt16BE(4 + k * 2)) });
        }
        found.set(first, list);
      });
    }
  }
  for (const list of found.values()) list.sort((a, b) => b.rest.length - a.rest.length);
  return found;
}

function colorLayers(colr: Buffer, cpal: Buffer, glyph: number): ColorGlyph['layers'] {
  const base = colr.readUInt32BE(4);
  let [low, high] = [0, colr.readUInt16BE(2) - 1];
  while (low <= high) {
    const middle = (low + high) >> 1;
    const at = base + middle * 6;
    const found = colr.readUInt16BE(at);
    if (found < glyph) low = middle + 1;
    else if (found > glyph) high = middle - 1;
    else {
      const colors = cpal.readUInt32BE(8);
      return Array.from({ length: colr.readUInt16BE(at + 4) }, (_, i) => {
        const layer = colr.readUInt32BE(8) + (colr.readUInt16BE(at + 2) + i) * 4;
        // Blue comes first.
        const [blue, green, red, alpha] = cpal.subarray(colors + colr.readUInt16BE(layer + 2) * 4);
        return { glyph: colr.readUInt16BE(layer), color: `#${[red!, green!, blue!].map((part) => part.toString(16).padStart(2, '0')).join('')}`, opacity: alpha! / 255 };
      });
    }
  }
  return [];
}

/** Characters as pairs in base 36: how many to skip, and how many follow. */
export function packCharacters(characters: ReadonlySet<number>): string {
  const codes = [...characters].filter((code) => code >= 0x20).sort((a, b) => a - b);
  const parts: string[] = [];
  let last = 0;
  for (let i = 0; i < codes.length; ) {
    let count = 1;
    while (codes[i + count] === codes[i]! + count) count += 1;
    parts.push((codes[i]! - last).toString(36), count.toString(36));
    last = codes[i]! + count;
    i += count;
  }
  return parts.join(' ');
}
