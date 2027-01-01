/* global fetch */
/** Writes `src/free-fonts.ts`: the free fonts that the app can download when somebody chooses one. Run it again to add new ones. */
import { writeFileSync } from 'node:fs';

/** All of them allow use in videos and in paid apps. */
const LICENCES = new Set(['OFL-1.1', 'Apache-2.0', 'UFL-1.0', 'MIT', 'CC0-1.0']);
const KINDS = { 'sans-serif': 's', serif: 'f', display: 'd', handwriting: 'h', monospace: 'm' };
const response = await fetch('https://api.fontsource.org/v1/fonts');
if (!response.ok) throw new Error(`The list could not be read (${response.status}).`);
const rows = (await response.json())
  .filter((font) => LICENCES.has(font.license) && font.subsets.includes('latin') && KINDS[font.category] && /^[a-z0-9-]{1,80}$/.test(font.id) && !/[|\n`$\\]/.test(font.family))
  .sort((a, b) => (a.id < b.id ? -1 : 1))
  .map((font) => ({ ...font, weights: font.weights.filter((weight) => weight % 100 === 0 && weight >= 100 && weight <= 900) }))
  .filter((font) => font.weights.length > 0)
  .map((font) => `${font.id}|${font.family}|${KINDS[font.category]}|${font.weights.map((weight) => weight / 100).join('')}`);
writeFileSync(
  new URL('../src/free-fonts.ts', import.meta.url),
  `/** Made by \`scripts/make-free-fonts.mjs\` from the list of Fontsource. Only fonts that may be used in videos and in paid apps. Pure. */

export const FREE_FONT_KINDS = [
  { id: 's', label: 'Clean' },
  { id: 'f', label: 'Elegant' },
  { id: 'd', label: 'Title' },
  { id: 'h', label: 'Handwriting' },
  { id: 'm', label: 'Typewriter' },
] as const;
export type FreeFontKind = (typeof FREE_FONT_KINDS)[number]['id'];

export interface FreeFont {
  id: string;
  family: string;
  kind: FreeFontKind;
  /** 100 is thin, 400 is usual and 900 is the heaviest. */
  weights: number[];
}

/** Id, name, kind and weights in hundreds. */
const LIST = \`${rows.join('\n')}\`;

let all: FreeFont[] | null = null;
export const freeFonts = (): readonly FreeFont[] =>
  (all ??= LIST.split('\\n').map((row) => {
    const [id, family, kind, weights] = row.split('|') as [string, string, FreeFontKind, string];
    return { id, family, kind, weights: [...weights].map((digit) => Number(digit) * 100) };
  }));

/** Where its file is, or null for a font that is not in the list. The address is never made from anything else. */
export function freeFontUrl(id: unknown, weight: unknown): string | null {
  const font = freeFonts().find((item) => item.id === id);
  return font && font.weights.includes(weight as number) ? \`https://cdn.jsdelivr.net/fontsource/fonts/\${font.id}@latest/latin-\${String(weight)}-normal.ttf\` : null;
}
`,
);
console.warn(`${rows.length} fonts`);
