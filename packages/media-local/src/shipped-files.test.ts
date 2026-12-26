import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { captionLayout } from './frame-layout';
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

const FONTS = { hormozi_pop: 'Montserrat-Black.ttf', clean_lower: 'Inter-Regular.ttf' } as const;

describe('files that ship with the app', () => {
  it.each(Object.entries(FONTS))('%s: the font has every letter our customers write, and the sizes the layout expects', (preset, name) => {
    const font = file(`fonts/${name}`);
    const has = characters(font);
    // Yoruba, Igbo and Hausa, with the dots and tone marks, and the signs for money.
    const wanted = 'ẹọṣẸỌṢịụṅỊỤṄɓɗƙƴƁƊƘƳńǹáàéèíìóòúùÁÀÉÈÍÌÓÒÚÙ₦₵€£$éçñü“”‘’…' + '\u0300\u0301\u0304\u0323';
    expect([...wanted].filter((letter) => !has.has(letter.codePointAt(0)!))).toEqual([]);

    // FFmpeg sizes text by these two numbers.
    const perEm = table(font, 'head').readUInt16BE(18);
    const [ascent, descent] = [table(font, 'OS/2').readUInt16BE(74), table(font, 'OS/2').readUInt16BE(76)];
    const layout = captionLayout(preset as keyof typeof FONTS, { width: 1920, height: 1080 });
    expect(layout.ascent / layout.lineHeight).toBeCloseTo(ascent / (ascent + descent), 3);
    expect(layout.fontSize / layout.lineHeight).toBeCloseTo(perEm / (ascent + descent), 3);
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
