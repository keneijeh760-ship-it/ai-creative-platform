import { expect, it } from 'vitest';
import { FREE_FONT_KINDS, freeFonts, freeFontUrl } from './free-fonts';

it('lists thousands of fonts, each once, and only gives the address of one of them', () => {
  const fonts = freeFonts();
  expect(fonts.length).toBeGreaterThan(3000);
  expect(new Set(fonts.map(({ id }) => id)).size).toBe(fonts.length);
  for (const { family, kind, weights } of fonts) {
    expect(family.length).toBeGreaterThan(0);
    expect(FREE_FONT_KINDS.some(({ id }) => id === kind)).toBe(true);
    expect(weights.length > 0 && weights.every((weight) => weight >= 100 && weight <= 900)).toBe(true);
  }
  expect(freeFontUrl('italiana', 400)).toBe('https://cdn.jsdelivr.net/fontsource/fonts/italiana@latest/latin-400-normal.ttf');
  for (const [id, weight] of [['../x', 400], ['italiana', 450], [null, 400], ['italiana', '400/../x']]) expect(freeFontUrl(id, weight)).toBeNull();
});
