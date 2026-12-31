import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FONT_CHARACTERS } from './font-coverage';
import { captionMeasure } from './caption-fonts';
import { packCharacters, readFont } from './font-file';
import { captionLayout, fontRuns, lettersOf, TEXT_FONTS, textFont } from './frame-layout';
import { EMOJI_FONT } from './text-fonts';
import { MUSIC, musicFileName, musicKey, musicOf } from './music';
import { SOUND_EFFECTS } from './sound-effects';

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));

describe('files that ship with the app', () => {
  it.each(TEXT_FONTS.map((font) => [font.id, font] as const))('%s: every letter is drawn with a font that ships and has it, and the sizes are those the layout expects', (id, font) => {
    const own = readFont(file(`fonts/${font.file}`));
    // If this fails, run scripts/make-font-coverage.mjs.
    expect(FONT_CHARACTERS[id]).toBe(packCharacters(own.characters));

    const texts = ["Hello, 5 o'clock!", 'ọ́ ẹ̀ ṣé ₦5,000', 'Ẹ káàárọ̀, Ṅụrụ ịkwụ, ɓarna ɗaki ƙarfe ƴan', 'O\u0323\u0301 S\u0323', '₵€£$ éçñü “a” ‘b’…', 'Привет Ελλάδα', 'Tiếng Việt', 'Łódź Żółć ğüşiöç'];
    for (const text of texts) {
      const runs = fontRuns(text, font);
      expect(runs.map((run) => run.text).join('')).toBe(text);
      for (const run of runs) {
        const { characters } = readFont(file(`fonts/${run.font.file}`));
        expect([...run.text].filter((letter) => !characters.has(letter.codePointAt(0)!)).join(''), `${run.text} in ${run.font.id}`).toBe('');
      }
    }
    // Plain words never change their font.
    expect(fontRuns(texts[0]!, font)).toEqual([{ text: texts[0], font }]);

    // FFmpeg sizes text by these two numbers.
    expect(font.ascent).toBeCloseTo(own.ascent, 3);
    expect(font.descent).toBeCloseTo(own.descent, 3);
    const layout = captionLayout('hormozi_pop', { width: 1920, height: 1080 }, { font: id });
    expect(layout.fontSize / layout.lineHeight).toBeCloseTo(1 / (font.ascent + font.descent), 3);
  });

  it('leaves writing that no font has, and lines from right to left, in one piece', () => {
    const font = TEXT_FONTS[0];
    expect(fontRuns('สวัสดี', font)).toEqual([{ text: 'สวัสดี', font }]);
    expect(fontRuns('नमस्ते', font)).toEqual([{ text: 'नमस्ते', font: textFont('poppins') }]);
    expect(fontRuns('שלום ₦5', textFont('poppins'))).toEqual([{ text: 'שלום ₦5', font: textFont('poppins') }]);
  });

  it('draws every emoji as one picture of its own font, and plain signs with the font of the text', async () => {
    const own = readFont(file(`fonts/${EMOJI_FONT.file}`));
    expect(FONT_CHARACTERS.emoji).toBe(packCharacters(own.characters));
    expect([own.ascent, own.descent]).toEqual([EMOJI_FONT.ascent, EMOJI_FONT.descent]);
    const measure = await captionMeasure(new Set([EMOJI_FONT.family]));
    for (const emoji of ['😂', '❤️', '👍🏾', '👩🏽‍🚀', '👨‍👩‍👧‍👦', '🇳🇬', '🇧🇷', '1️⃣', '❤️‍🔥', '🏳️‍🌈', '🏴󠁧󠁢󠁥󠁮󠁧󠁿']) {
      expect(lettersOf(emoji), emoji).toHaveLength(1);
      const runs = fontRuns(emoji, TEXT_FONTS[0]);
      expect(runs.map((run) => run.font.id), emoji).toEqual(['emoji']);
      const drawn = measure.file!(EMOJI_FONT)!.emoji(runs[0]!.text);
      expect(drawn, emoji).toHaveLength(1);
      expect(drawn[0]!.layers.length, emoji).toBeGreaterThan(0);
      expect(own.outline(drawn[0]!.layers[0]!.glyph, (point) => point), emoji).toMatch(/^m [\d.-]+ [\d.-]+ [lb] /);
    }
    expect(fontRuns('5 # © 2026', textFont('inter')).map((run) => run.font.id)).toEqual(['inter']);
  });

  it('ships a licence for every font', () => {
    const files = readdirSync(new URL('../fonts', import.meta.url));
    expect(files.filter((name) => name.endsWith('.ttf')).sort()).toEqual([...TEXT_FONTS, EMOJI_FONT].map((font) => font.file).sort());
    const shown = readFileSync(new URL('../../../apps/web/public/font-licences.txt', import.meta.url), 'utf8');
    for (const { file: name } of [...TEXT_FONTS, EMOJI_FONT]) {
      const licence = files.find((path) => new RegExp(`^${name.split('-')[0]}-(OFL|Apache)\\.txt$`).test(path));
      expect(licence, name).toBeDefined();
      expect(shown).toContain(file(`fonts/${licence}`).toString('utf8').split(/\r?\n/)[0]);
    }
  });

  it('has a sound for every entry of the list, with the length it states', () => {
    expect(readdirSync(new URL('../sounds', import.meta.url)).sort()).toEqual(SOUND_EFFECTS.map((sound) => `${sound.id}.wav`).sort());
    for (const sound of SOUND_EFFECTS) {
      const wav = file(`sounds/${sound.id}.wav`);
      expect(wav.toString('latin1', 0, 4)).toBe('RIFF');
      expect((wav.length - 44) / wav.readUInt32LE(28)).toBeCloseTo(sound.seconds, 2);
    }
  });

  it('has a file, a source and a licence text for every track of music', () => {
    expect(readdirSync(new URL('../music', import.meta.url)).sort()).toEqual(MUSIC.map((track) => `${track.id}.mp3`).sort());
    const sources = file('music-sources.md').toString('utf8').split(/\r?\n/);
    const shown = readFileSync(new URL('../../../apps/web/public/music-licences.txt', import.meta.url), 'utf8').replaceAll('\r', '');
    expect(new Set(MUSIC.map(musicFileName)).size).toBe(MUSIC.length);
    for (const track of MUSIC) {
      expect(musicOf(musicKey(track))).toBe(track);
      const row = sources.find((line) => line.startsWith(`| \`${track.id}.mp3\` |`));
      expect(row, track.id).toContain(track.page);
      expect(row, track.id).toContain('CC0');
      expect(shown).toContain(`${track.label}, by ${track.by}\n${track.page}`);
      // All have 160 kbit/s, so a file that was cut off or swapped would not fit its length.
      const mp3 = file(`music/${track.id}.mp3`);
      expect(mp3.toString('latin1', 0, 3)).toBe('ID3');
      expect((mp3.length * 8) / 160_000 / track.seconds, track.id).toBeCloseTo(1, 1);
    }
    expect(musicOf('music:../secret')).toBeUndefined();
  });
});
