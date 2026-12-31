import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_CHARACTERS } from './font-coverage';
import { readFont } from './font-file';
import { cleanFont } from './own-font';
import { TEXT_FONTS } from './text-fonts';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`../fonts/${name}`, import.meta.url)));
const rowOf = (data: Uint8Array, tag: string) => {
  for (let at = 12; at < 12 + 100 * 16; at += 16) if (String.fromCharCode(...data.subarray(at, at + 4)) === tag) return at;
  throw new Error(tag);
};
const startOf = (data: Uint8Array, tag: string) => new DataView(data.buffer).getUint32(rowOf(data, tag) + 8);

describe('a font file of the user', () => {
  it('comes back with the same letters and measures under a new name', () => {
    for (const font of TEXT_FONTS) {
      const before = readFont(Buffer.from(file(font.file)));
      const { data, ascent, descent, characters, label, outlines } = cleanFont(file(font.file), 'Own 1');
      const after = readFont(Buffer.from(data));
      expect([ascent, descent], font.id).toEqual([before.ascent, before.descent]);
      expect(characters, font.id).toBe(FONT_CHARACTERS[font.id]);
      const widths = (from: typeof after) => [...'Aß₦g'].map((letter) => from.advance(letter.codePointAt(0)!));
      expect(widths(after), font.id).toEqual(widths(before));
      expect(after.outline(after.glyph(0x41), (point) => point)).toBe(before.outline(before.glyph(0x41), (point) => point));
      expect(label.length).toBeGreaterThan(2);
      expect(outlines).toBe(true);
      // The sum of a whole font file is always this number.
      const view = new DataView(data.buffer);
      let sum = 0;
      for (let at = 0; at < data.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
      expect(sum).toBe(0xb1b0afba);
    }
  });

  it('is refused with a reason when it is something else', () => {
    const refused = (data: Uint8Array) => () => cleanFont(data, 'Own 1');
    expect(refused(new TextEncoder().encode('This is not a font at all'))).toThrow('TTF or OTF');
    expect(refused(new Uint8Array(3))).toThrow('TTF or OTF');
    expect(refused(new TextEncoder().encode('wOF2 and more bytes'))).toThrow('websites');
    expect(refused(new TextEncoder().encode('ttcf and more bytes'))).toThrow('several fonts');
    expect(refused(file('Anton-Regular.ttf').subarray(0, 20_000))).toThrow('damaged');
  });

  it('is refused when its maker does not allow embedding', () => {
    const data = file('Anton-Regular.ttf');
    new DataView(data.buffer).setUint16(startOf(data, 'OS/2') + 8, 2);
    expect(() => cleanFont(data, 'Own 1')).toThrow('does not allow');
  });

  it('never hangs or fails in another way on damaged bytes', () => {
    const good = file('BebasNeue-Regular.ttf');
    let seed = 7;
    const random = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most;
    const spots = ['cmap', 'head', 'hhea', 'maxp', 'OS/2', 'GSUB', 'name'].map((tag) => startOf(good, tag));
    for (let round = 0; round < 400; round++) {
      const data = good.slice();
      for (let i = 0; i < 6; i++) data[round % 4 === 0 ? random(400) : spots[random(spots.length)]! + random(200)] = random(256);
      try {
        cleanFont(data, 'Own 1');
      } catch (error) {
        expect((error as Error).constructor.name).toBe('FontError');
      }
    }
  });
});
