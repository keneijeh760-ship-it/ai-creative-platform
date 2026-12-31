import { packCharacters } from './font-file';

/** Checks a font file of the user and writes it again with only what is needed. Pure, because both apps use it. */

export const MAX_FONT_BYTES = 20 * 1024 * 1024;
/** More than any real font has, and few enough to list quickly. */
const MAX_CHARACTERS = 200_000;

export interface CleanFont {
  data: Uint8Array<ArrayBuffer>;
  /** The name inside the file, for the list of fonts. */
  label: string;
  /** Height of a line above and below its base, for 1 em, as FFmpeg reads them. */
  ascent: number;
  descent: number;
  /** Makes its letters look about as large as those of the fonts that ship. */
  size: number;
  /** Whether its letters can be cut out of a box. */
  outlines: boolean;
  /** Packed like `font-coverage.ts`. */
  characters: string;
}

export class FontError extends Error {}

const NEEDED = ['OS/2', 'cmap', 'head', 'hhea', 'hmtx', 'maxp'];
const KEPT = new Set([...NEEDED, 'CFF ', 'GDEF', 'GPOS', 'GSUB', 'cvt ', 'fpgm', 'gasp', 'glyf', 'loca', 'post', 'prep']);
const UNREADABLE = 'This font file could not be read. It may be damaged.';

/** `family` is the name that every engine finds the font by. */
export function cleanFont(file: Uint8Array, family: string): CleanFont {
  if (file.length > MAX_FONT_BYTES) throw new FontError('Choose a font file of up to 20 MB.');
  try {
    return clean(file, family);
  } catch (error) {
    // Reading past the end of a table is what a damaged file looks like.
    throw error instanceof FontError ? error : new FontError(UNREADABLE);
  }
}

const view = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);
const tagAt = (data: Uint8Array, at: number) => String.fromCharCode(...data.subarray(at, at + 4));

function clean(file: Uint8Array, family: string): CleanFont {
  const kind = file.length < 12 ? '' : tagAt(file, 0);
  if (kind === 'ttcf') throw new FontError('This file holds several fonts. Choose a file with one font.');
  if (kind === 'wOFF' || kind === 'wOF2') throw new FontError('This is a font for websites. Choose a TTF or OTF file.');
  if (kind !== '\0\x01\0\0' && kind !== 'true' && kind !== 'OTTO') throw new FontError('Choose a TTF or OTF font file.');
  const read = view(file);
  const tables = new Map<string, Uint8Array<ArrayBuffer>>();
  const count = read.getUint16(4);
  if (count > 100) throw new FontError(UNREADABLE);
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const [start, length] = [read.getUint32(at + 8), read.getUint32(at + 12)];
    if (start + length > file.length) throw new FontError(UNREADABLE);
    // A font with a range of weights keeps its usual one, because the tables for the others are left out.
    if (KEPT.has(tagAt(file, at))) tables.set(tagAt(file, at), file.slice(start, start + length));
  }
  const outlines = tables.has('glyf') && tables.has('loca');
  if (NEEDED.some((name) => !tables.has(name)) || (!outlines && !tables.has('CFF '))) throw new FontError('This kind of font cannot be used. Choose another TTF or OTF file.');

  const [os2, head, hhea, maxp] = ['OS/2', 'head', 'hhea', 'maxp'].map((name) => view(tables.get(name)!)) as [DataView, DataView, DataView, DataView];
  // What the maker of the font allows: 2 is no embedding at all, 0x200 is only pictures of letters.
  const rights = os2.getUint16(8);
  if ((rights & 0xf) === 2 || rights & 0x200) throw new FontError('The maker of this font does not allow it to be used inside other files.');
  const perEm = head.getUint16(18);
  const glyphs = maxp.getUint16(4);
  const wide = hhea.getUint16(34);
  if (perEm < 16 || perEm > 16_384 || glyphs === 0 || wide === 0 || wide > glyphs) throw new FontError(UNREADABLE);
  if (tables.get('hmtx')!.length < wide * 4 + (glyphs - wide) * 2) throw new FontError(UNREADABLE);
  if (outlines && tables.get('loca')!.length < (glyphs + 1) * (head.getUint16(50) === 1 ? 4 : 2)) throw new FontError(UNREADABLE);

  const characters = charactersIn(tables.get('cmap')!, glyphs);
  if (characters.size === 0) throw new FontError('No letters were found in this font.');

  // Both engines size lines by these two numbers, so odd ones are brought back to what a line can be.
  const within = (value: number, least: number, most: number) => Math.round(Math.min(most, Math.max(least, value / perEm)) * perEm);
  const [ascent, descent] = [within(os2.getUint16(74), 0.5, 3), within(os2.getUint16(76), 0, 2)];
  os2.setUint16(74, ascent);
  os2.setUint16(76, descent);
  // The name is the only thing it is found by. A weight or slant of its own would make an engine add another.
  os2.setUint16(4, 400);
  os2.setUint16(62, (os2.getUint16(62) & ~0x61) | 0x40);
  head.setUint16(44, 0);
  const small = os2.getUint16(0) >= 2 && os2.byteLength >= 90 ? os2.getInt16(86) / perEm : 0;
  switchOff(tables.get('GSUB'), 'calt');

  const label = nameIn(file, read, count);
  tables.set('name', nameTable(family));
  return {
    data: build(kind, tables),
    label,
    ascent: ascent / perEm,
    descent: descent / perEm,
    size: small > 0.2 && small < 1.2 ? Math.round(Math.min(1.6, Math.max(0.7, 0.54 / small)) * 20) / 20 : 1,
    outlines,
    characters: packCharacters(characters),
  };
}

/** Every character that has a letter. */
function charactersIn(cmap: Uint8Array, glyphs: number): Set<number> {
  const all = view(cmap);
  const found = new Set<number>();
  let seen = 0;
  const range = (start: number, end: number, glyphOf: (code: number) => number) => {
    if (end < start || end > 0x10ffff) throw new FontError(UNREADABLE);
    seen += end - start + 1;
    if (seen > 2 * MAX_CHARACTERS) throw new FontError(UNREADABLE);
    for (let code = start; code <= end; code++) {
      const glyph = glyphOf(code);
      if (glyph > 0 && glyph < glyphs) found.add(code);
    }
  };
  const parts = new Set<number>();
  for (let i = 0; i < Math.min(64, all.getUint16(2)); i++) {
    // Only Unicode: 0, and 3 with 1 or 10. Symbol fonts keep their pictures under other numbers.
    const [platform, coding] = [all.getUint16(4 + i * 8), all.getUint16(6 + i * 8)];
    if (platform === 0 || (platform === 3 && (coding === 1 || coding === 10))) parts.add(all.getUint32(8 + i * 8));
  }
  for (const at of parts) {
    const part = view(cmap.subarray(at));
    const format = part.getUint16(0);
    if (format === 12) {
      for (let s = 0; s < part.getUint32(12); s++) {
        const [start, end, first] = [16, 20, 24].map((offset) => part.getUint32(offset + s * 12)) as [number, number, number];
        range(start, end, (code) => first + code - start);
      }
    } else if (format === 4) {
      const size = part.getUint16(6);
      for (let s = 0; s < size; s += 2) {
        const [end, start, delta] = [part.getUint16(14 + s), part.getUint16(16 + size + s), part.getUint16(16 + size * 2 + s)];
        const offsetAt = 16 + size * 3 + s;
        const offset = part.getUint16(offsetAt);
        if (start === 0xffff) continue;
        range(start, Math.min(end, 0xfffe), (code) => {
          const glyph = offset === 0 ? code : part.getUint16(offsetAt + offset + (code - start) * 2);
          return glyph === 0 && offset !== 0 ? 0 : (glyph + delta) & 0xffff;
        });
      }
    }
  }
  return found;
}

/** Empties a rule that changes letters by their neighbours. Spaced and bent text is drawn letter by letter, without it. */
function switchOff(gsub: Uint8Array | undefined, feature: string): void {
  if (!gsub) return;
  const data = view(gsub);
  const list = data.getUint16(6);
  for (let i = 0; i < data.getUint16(list); i++) {
    const at = list + 2 + i * 6;
    if (tagAt(gsub, at) === feature) data.setUint16(list + data.getUint16(at + 4) + 2, 0);
  }
}

/** The full name in the file, without anything that is not text. */
function nameIn(file: Uint8Array, read: DataView, count: number): string {
  const row = Array.from({ length: count }, (_, i) => 12 + i * 16).find((at) => tagAt(file, at) === 'name');
  if (row === undefined) return 'My font';
  const table = file.subarray(read.getUint32(row + 8), read.getUint32(row + 8) + read.getUint32(row + 12));
  const names = view(table);
  const texts = Array.from({ length: Math.min(500, names.getUint16(2)) }, (_, i) => 6 + i * 12)
    .filter((at) => names.getUint16(at) === 3 && [1, 4].includes(names.getUint16(at + 6)))
    .sort((a, b) => names.getUint16(b + 6) - names.getUint16(a + 6) || Number(names.getUint16(b + 4) === 0x409) - Number(names.getUint16(a + 4) === 0x409))
    .map((at) => {
      const start = names.getUint16(4) + names.getUint16(at + 10);
      return new TextDecoder('utf-16be').decode(table.subarray(start, start + names.getUint16(at + 8))).replace(/[\p{C}\s]+/gu, ' ').trim();
    });
  return (texts.find(Boolean) ?? 'My font').slice(0, 60);
}

function nameTable(family: string): Uint8Array<ArrayBuffer> {
  const names = [[1, family], [2, 'Regular'], [4, family], [6, family.replace(/[^A-Za-z0-9-]/g, '')]] as const;
  const length = names.reduce((sum, [, text]) => sum + text.length * 2, 0);
  const table = new Uint8Array(6 + names.length * 12 + length);
  const write = view(table);
  write.setUint16(2, names.length);
  write.setUint16(4, 6 + names.length * 12);
  let at = 0;
  names.forEach(([id, text], i) => {
    [3, 1, 0x409, id, text.length * 2, at].forEach((value, n) => write.setUint16(6 + i * 12 + n * 2, value));
    [...text].forEach((letter, n) => write.setUint16(6 + names.length * 12 + at + n * 2, letter.charCodeAt(0)));
    at += text.length * 2;
  });
  return table;
}

function build(kind: string, tables: ReadonlyMap<string, Uint8Array>): Uint8Array<ArrayBuffer> {
  const names = [...tables.keys()].sort((a, b) => (a < b ? -1 : 1));
  const padded = (length: number) => (length + 3) & ~3;
  const file = new Uint8Array(12 + names.length * 16 + names.reduce((sum, name) => sum + padded(tables.get(name)!.length), 0));
  const write = view(file);
  const sum = (from: number, length: number) => {
    let total = 0;
    for (let at = from; at < from + padded(length); at += 4) total = (total + write.getUint32(at)) >>> 0;
    return total;
  };
  const power = 2 ** Math.floor(Math.log2(names.length));
  [...(kind === 'OTTO' ? 'OTTO' : '\0\x01\0\0')].forEach((letter, i) => write.setUint8(i, letter.charCodeAt(0)));
  [names.length, power * 16, Math.log2(power), (names.length - power) * 16].forEach((value, i) => write.setUint16(4 + i * 2, value));
  let at = 12 + names.length * 16;
  let head = 0;
  names.forEach((name, i) => {
    const table = tables.get(name)!;
    const row = 12 + i * 16;
    file.set(table, at);
    if (name === 'head') write.setUint32((head = at) + 8, 0);
    [...name].forEach((letter, n) => write.setUint8(row + n, letter.charCodeAt(0)));
    [sum(at, table.length), at, table.length].forEach((value, n) => write.setUint32(row + 4 + n * 4, value));
    at += padded(table.length);
  });
  write.setUint32(head + 8, (0xb1b0afba - sum(0, file.length)) >>> 0);
  return file;
}
