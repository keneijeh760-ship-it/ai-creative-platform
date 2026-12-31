import { TEXT_ANIMATIONS, TEXT_FONTS, type TextLook } from './frame-layout';
import { SOUND_EFFECTS, type SoundEffect } from './sound-effects';
import type { PictureLayout } from './types';
import { FILTERS, MOTIONS, TRANSITIONS, VIDEO_EFFECTS } from './visual-effects';

/** The words people use for effects, sounds and text. The rule-based planner reads requests with these. */

type Named = readonly { id: string; label: string }[];

/** Other words for the same thing. The label itself always counts. */
const OTHER_WORDS: Record<'filter' | 'transition' | 'motion' | 'effect' | 'sound', Record<string, string>> = {
  filter: { monochrome: 'silver', cinematic: 'cinema', 'golden': 'golden' },
  transition: { crossfade: 'dissolve', 'cross fade': 'dissolve', 'cross dissolve': 'dissolve', 'fade through black': 'dip_black', 'dip to black': 'dip_black', 'dip to white': 'dip_white', 'flash': 'dip_white' },
  motion: { shaky: 'shake', shaking: 'shake', pulsing: 'pulse' },
  effect: { vignette: 'vignette', 'black bars': 'bars', letterbox: 'bars', 'blurry background': 'backdrop', 'blur the background': 'backdrop', 'background blur': 'backdrop', 'colour split': 'split', blurry: 'blur' },
  sound: {
    laugh: 'crowdlaugh', laughter: 'crowdlaugh', 'laugh track': 'sitcomlaugh', 'record scratch': 'scratch', buzzer: 'wrong', 'camera click': 'shutter', 'censor beep': 'bleep',
    clapping: 'applause', airhorn: 'horn', 'trombone': 'trombone', 'slide whistle': 'slide', 'magic sound': 'chime', 'drumroll': 'drumroll',
    'echo hit': 'echohit', 'suck in': 'suckin', crickets: 'crickets', heartbeats: 'heartbeat',
  },
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every item the text names, the longest names first, so that "bass drop" is not also "drop". */
function namesIn(text: string, items: Named, others: Record<string, string>): string[] {
  const words = [...items.map(({ id, label }) => [label.toLowerCase(), id] as const), ...Object.entries(others)].sort((a, b) => b[0].length - a[0].length);
  let rest = text;
  const found: { id: string; at: number }[] = [];
  for (const [word, id] of words) {
    const pattern = new RegExp(`(?<![\\w-])${escape(word).replace(/ /g, '[ -]')}(?:s|es)?(?![\\w-])`);
    const at = rest.search(pattern);
    if (at < 0) continue;
    if (!found.some((item) => item.id === id)) found.push({ id, at });
    rest = rest.replace(new RegExp(pattern, 'g'), (match) => '_'.repeat(match.length));
  }
  return found.sort((a, b) => a.at - b.at).map((item) => item.id);
}

export const filtersIn = (text: string): string[] => namesIn(text, FILTERS, OTHER_WORDS.filter);
export const transitionsIn = (text: string): string[] => namesIn(text, TRANSITIONS, OTHER_WORDS.transition);
export const motionsIn = (text: string): string[] => namesIn(text, MOTIONS, OTHER_WORDS.motion);
export const effectsIn = (text: string): string[] => namesIn(text, VIDEO_EFFECTS, OTHER_WORDS.effect);
export const soundsIn = (text: string): SoundEffect[] =>
  namesIn(text, SOUND_EFFECTS, OTHER_WORDS.sound).map((id) => SOUND_EFFECTS.find((sound) => sound.id === id)!);

export const labelOf = (items: Named, id: string): string => items.find((item) => item.id === id)?.label ?? id;
export const someLabels = (items: Named, count = 6): string => items.slice(0, count).map((item) => item.label).join(', ');

/** Takes the words that go on the screen out of a request, as they were typed. `#0#` stands in for them. */
export function takeQuotes(instruction: string, keep: (text: string) => boolean): { text: string; quotes: string[] } {
  const quotes: string[] = [];
  const text = instruction.replace(/[“”]/g, '"').replace(/"([^"]+)"|(?<=^|\s)['‘]([^'’\n]+)['’](?=$|[\s.,;!?])/g, (all, double?: string, single?: string) => {
    const words = (double ?? single ?? '').trim();
    return !words || keep(words) ? all : ` #${quotes.push(words) - 1}# `;
  });
  return { text, quotes };
}

const COLORS: Record<string, string> = {
  white: '#ffffff', black: '#111111', yellow: '#ffe14d', orange: '#f5943c', red: '#ef4b4b', pink: '#e0218a', purple: '#8b5cf6', blue: '#3b82f6', teal: '#22c7c7', turquoise: '#22c7c7', green: '#5cf08a',
};
const COLOR = Object.keys(COLORS).join('|');

export function textLookIn(request: string): TextLook {
  const look: TextLook = {};
  let text = request;
  const box = new RegExp(`\\b(?:on|in|with) (?:an? )?(?:(${COLOR}) )?(?:box|background)\\b`).exec(text);
  if (box) {
    look.box = { color: COLORS[box[1] ?? 'black']!, opacity: 0.85 };
    text = text.replace(box[0], ' ');
  }
  const outline = new RegExp(`\\bwith (?:an? )?(?:(${COLOR}) )?outline\\b`).exec(text);
  if (outline) {
    look.outline = { color: COLORS[outline[1] ?? 'black']!, width: 1.6 };
    text = text.replace(outline[0], ' ');
  }
  const color = new RegExp(`\\b(${COLOR})\\b`).exec(text)?.[1];
  if (color) look.color = COLORS[color];
  else if (look.box && ['#ffffff', '#ffe14d', '#5cf08a'].includes(look.box.color)) look.color = '#111111';
  const font = [...TEXT_FONTS].find(({ id, label }) => new RegExp(`\\b(?:${escape(label.toLowerCase())}|${id})\\b`).test(text));
  if (font) look.font = font.id;
  const heading = /\b(?:title|headline|heading)\b/.test(text);
  const base = heading ? 1.8 : 1.2;
  look.size = /\b(?:big|bigger|large|huge)\b/.test(text) ? 2.4 : /\b(?:small|smaller|tiny)\b/.test(text) ? 0.8 : base;
  if (/\b(?:capitals|caps|upper ?case)\b/.test(text)) look.upperCase = true;
  const animation = TEXT_ANIMATIONS.find(({ label }) => text.includes(label.toLowerCase()))?.id ?? (/\bfad(?:es?|ing)\b/.test(text) ? 'fade' : /\bris(?:es?|ing)\b/.test(text) ? 'rise' : undefined);
  if (animation) look.animation = animation;
  const lowerThird = /\b(?:lower third|name tag)\b/.test(text);
  const place = placeIn(text);
  if (lowerThird) {
    look.position = { x: 0.25, y: 0.8 };
    look.size = 1;
    look.box ??= { color: '#111111', opacity: 0.85 };
  } else if (place) look.position = { x: place.x ?? 0.5, y: place.y ?? 0.5 };
  return look;
}

function placeIn(text: string): { x?: number; y?: number } | null {
  const y = /\b(?:top|upper)\b/.test(text) ? 0.15 : /\b(?:bottom|lower)\b/.test(text) ? 0.85 : undefined;
  const x = /\bleft\b/.test(text) ? 0.25 : /\bright\b/.test(text) ? 0.75 : undefined;
  const middle = /\b(?:middle|cent(?:er|re))\b/.test(text);
  return x === undefined && y === undefined && !middle ? null : { x, y };
}

/** Where a picture on top goes. Top right when the request does not say. */
export function layoutIn(request: string): PictureLayout {
  const text = request.replace(/\bon top\b/g, ' ');
  const place = placeIn(text);
  const percent = /(\d+(?:\.\d+)?) ?(?:%|percent)/.exec(text)?.[1];
  const scale = percent ? Math.min(4, Math.max(0.05, Number(percent) / 100)) : /\b(?:small|smaller|tiny)\b/.test(text) ? 0.25 : /\b(?:big|bigger|large)\b/.test(text) ? 0.6 : 0.4;
  // A little inside the edge, whatever the size.
  const edge = Math.min(0.5, scale / 2 + 0.04);
  const side = (value: number | undefined) => (value === undefined || value === 0.5 ? 0.5 : value < 0.5 ? edge : 1 - edge);
  const { x, y } = place ?? { x: 0.75, y: 0.15 };
  return { x: Math.round(side(x) * 1000) / 1000, y: Math.round(side(y) * 1000) / 1000, scale };
}
