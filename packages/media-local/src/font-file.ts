/** Reads what we need from a font file: which characters it can draw, how wide they are, and how tall its lines are. */
export interface FontFile {
  characters: ReadonlySet<number>;
  ascent: number;
  descent: number;
  /** Width of a character for 1 em. */
  advance(code: number): number;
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
  return {
    characters: new Set(glyphs.keys()),
    ascent: lines.readUInt16BE(74) / perEm,
    descent: lines.readUInt16BE(76) / perEm,
    advance: (code) => metrics.readUInt16BE(Math.min(glyphs.get(code) ?? 0, measured - 1) * 4) / perEm,
  };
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
