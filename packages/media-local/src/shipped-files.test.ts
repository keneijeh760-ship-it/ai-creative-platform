import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captionLayout, TEXT_FONTS } from './frame-layout';
import { SOUND_EFFECTS } from './sound-effects';

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));

function table(font: Buffer, name: string): Buffer {
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    if (font.toString('latin1', at, at + 4) === name) return font.subarray(font.readUInt32BE(at + 8), font.readUInt32BE(at + 8) + font.readUInt32BE(at + 12));
  }
  throw new Error(`No ${name} table`);
}

/** Characters of the basic plane that have a drawing in the font. */
function characters(font: Buffer): Set<number> {
  const cmap = table(font, 'cmap');
  const found = new Set<number>();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const part = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    if (part.readUInt16BE(0) !== 4) continue;
    const count = part.readUInt16BE(6) / 2;
    for (let s = 0; s < count; s++) {
      const end = part.readUInt16BE(14 + s * 2);
      const start = part.readUInt16BE(16 + count * 2 + s * 2);
      for (let code = start; code <= end && code < 0xffff; code++) found.add(code);
    }
  }
  return found;
}

/** Signs a font lacks. The preview and FFmpeg then take them from a font of the computer. */
const LACKS: Record<string, string> = { fira: '₵', playpen: '₵' };

describe('files that ship with the app', () => {
  it.each(TEXT_FONTS.map((font) => [font.id, font] as const))('%s: the font has every letter our customers write, and the sizes the layout expects', (id, { file: name, ascent, descent }) => {
    const font = file(`fonts/${name}`);
    const has = characters(font);
    // Yoruba, Igbo and Hausa, with the dots and tone marks, and the signs for money.
    const wanted = 'ẹọṣẸỌṢịụṅỊỤṄɓɗƙƴƁƊƘƳńǹáàéèíìóòúùÁÀÉÈÍÌÓÒÚÙ₦₵€£$éçñü“”‘’…' + '\u0300\u0301\u0304\u0323';
    expect([...wanted].filter((letter) => !has.has(letter.codePointAt(0)!)).join('')).toBe(LACKS[id] ?? '');

    // FFmpeg sizes text by these two numbers.
    const perEm = table(font, 'head').readUInt16BE(18);
    expect(ascent).toBeCloseTo(table(font, 'OS/2').readUInt16BE(74) / perEm, 3);
    expect(descent).toBeCloseTo(table(font, 'OS/2').readUInt16BE(76) / perEm, 3);
    const layout = captionLayout('hormozi_pop', { width: 1920, height: 1080 }, { font: id });
    expect(layout.fontSize / layout.lineHeight).toBeCloseTo(1 / (ascent + descent), 3);
  });

  it('ships a licence for every font', () => {
    const files = readdirSync(new URL('../fonts', import.meta.url));
    expect(files.filter((name) => name.endsWith('.ttf')).sort()).toEqual(TEXT_FONTS.map((font) => font.file).sort());
    for (const { file: name } of TEXT_FONTS) expect(files).toContain(`${name.split('-')[0]}-OFL.txt`);
  });

  it('has a sound for every entry of the list, with the length it states', () => {
    expect(readdirSync(new URL('../sounds', import.meta.url)).sort()).toEqual(SOUND_EFFECTS.map((sound) => `${sound.id}.wav`).sort());
    for (const sound of SOUND_EFFECTS) {
      const wav = file(`sounds/${sound.id}.wav`);
      expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
      expect((wav.length - 44) / wav.readUInt32LE(28)).toBeCloseTo(sound.seconds, 2);
    }
  });
});
