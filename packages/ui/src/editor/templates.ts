import type { ClipEffects, ClipView, CompositionView, TextStyle, TextTitle } from '@acp/contracts';
import { clipEnd, clipStart, normaliseEffects } from './composition';
import type { VisualsChange } from './useLocalEditor';

interface TemplateText {
  /** At the start or the end of the video. */
  at: 'start' | 'end';
  seconds: number;
  text: string;
  style: TextStyle;
}

export interface Template {
  id: string;
  label: string;
  /** What it does, for the person who chooses. */
  about: string;
  filter?: { id: string; strength?: number };
  videoEffects?: { id: string; amount: number }[];
  /** Used in turn, so that no two clips next to each other move the same way. */
  motions?: string[];
  transition?: { id: string; seconds: number };
  captions?: TextStyle;
  texts: TemplateText[];
}

/** Our own combinations of looks that are in the app. Every part can be changed afterwards. */
export const TEMPLATES: readonly Template[] = [
  {
    id: 'clean',
    label: 'Clean',
    about: 'Soft changes, slow zooms and a simple title',
    motions: ['zoom_in', 'zoom_out'],
    transition: { id: 'dissolve', seconds: 0.5 },
    captions: { font: 'inter', animation: 'fade' },
    texts: [
      { at: 'start', seconds: 3, text: 'Your title', style: { size: 1.8, animation: 'fade' } },
      { at: 'end', seconds: 2.5, text: 'Thanks for watching', style: { font: 'inter', size: 1.2, animation: 'fade' } },
    ],
  },
  {
    id: 'hype',
    label: 'High energy',
    about: 'Punches, zooms and big words',
    filter: { id: 'vivid', strength: 0.8 },
    motions: ['zoom_punch', 'zoom_beat'],
    transition: { id: 'zoom_through', seconds: 0.3 },
    captions: { font: 'anton', highlight: '#ffe14d', upperCase: true, animation: 'pop' },
    texts: [
      { at: 'start', seconds: 2, text: 'Watch this', style: { font: 'anton', size: 2.6, upperCase: true, color: '#ffe14d', outline: { color: '#111111', width: 1.5 }, animation: 'stomp' } },
      { at: 'end', seconds: 2, text: 'Follow for more', style: { font: 'anton', size: 1.7, upperCase: true, animation: 'pop' } },
    ],
  },
  {
    id: 'film',
    label: 'Film',
    about: 'Cinema bars, dark edges and slow changes',
    filter: { id: 'cinema', strength: 0.8 },
    videoEffects: [{ id: 'bars', amount: 0.6 }, { id: 'vignette', amount: 0.4 }],
    motions: ['zoom_in', 'pan_right'],
    transition: { id: 'dip_black', seconds: 0.8 },
    captions: { font: 'garamond', animation: 'fade' },
    texts: [
      { at: 'start', seconds: 4, text: 'A short film', style: { font: 'playfair', size: 1.8, outline: { color: '#000000', width: 0 }, animation: 'fade' } },
      { at: 'end', seconds: 3, text: 'The end', style: { font: 'playfair', size: 1.5, outline: { color: '#000000', width: 0 }, animation: 'fade' } },
    ],
  },
  {
    id: 'retro',
    label: 'Camcorder',
    about: 'Old camera colors and typed words',
    filter: { id: 'camcorder' },
    videoEffects: [{ id: 'split', amount: 0.25 }, { id: 'vignette', amount: 0.35 }],
    transition: { id: 'dip_white', seconds: 0.3 },
    captions: { font: 'mono', animation: 'typewriter' },
    texts: [{ at: 'start', seconds: 3, text: 'Day one', style: { font: 'mono', size: 1.2, outline: { color: '#000000', width: 0.5 }, position: { x: 0.25, y: 0.85 }, animation: 'typewriter' } }],
  },
  {
    id: 'product',
    label: 'Product',
    about: 'Bright cuts, a label and a call to buy',
    filter: { id: 'vivid', strength: 0.4 },
    motions: ['zoom_in', 'pan_left', 'zoom_out'],
    transition: { id: 'push_left', seconds: 0.35 },
    captions: { font: 'poppins', box: { color: '#111111', opacity: 0.85 } },
    texts: [
      { at: 'start', seconds: 3, text: 'New in', style: { font: 'poppins', size: 1.4, color: '#111111', box: { color: '#ffffff', opacity: 1 }, position: { x: 0.5, y: 0.2 }, animation: 'pop' } },
      { at: 'end', seconds: 3, text: 'Order today', style: { font: 'poppins', size: 1.6, box: { color: '#ef4b4b', opacity: 1 }, position: { x: 0.5, y: 0.8 }, animation: 'pop' } },
    ],
  },
  {
    id: 'travel',
    label: 'Travel',
    about: 'Warm colors, moving pictures and handwriting',
    filter: { id: 'golden', strength: 0.7 },
    motions: ['pan_right', 'zoom_in', 'pan_left'],
    transition: { id: 'slide_left', seconds: 0.45 },
    captions: { font: 'playpen', outline: { color: '#000000', width: 0.6 } },
    texts: [{ at: 'start', seconds: 3.5, text: 'Somewhere new', style: { font: 'pacifico', size: 1.9, outline: { color: '#000000', width: 0.5 }, animation: 'fade' } }],
  },
  {
    id: 'explain',
    label: 'Explainer',
    about: 'Plain cuts, a name tag and boxed captions',
    captions: { font: 'roboto', box: { color: '#111111', opacity: 0.85 } },
    texts: [
      { at: 'start', seconds: 3, text: '3 things to know', style: { font: 'roboto', size: 1.7, box: { color: '#3b82f6', opacity: 1 }, position: { x: 0.5, y: 0.2 }, animation: 'slide' } },
      { at: 'end', seconds: 3, text: 'Save this for later', style: { font: 'roboto', size: 1.3, box: { color: '#111111', opacity: 0.85 }, animation: 'slide' } },
    ],
  },
  {
    id: 'party',
    label: 'Party',
    about: 'Flashes, bright colors and changes in color',
    filter: { id: 'party', strength: 0.8 },
    videoEffects: [{ id: 'flash_beat', amount: 0.35 }],
    motions: ['pulse', 'zoom_beat'],
    transition: { id: 'dip_pink', seconds: 0.4 },
    captions: { font: 'bangers', highlight: '#e0218a', animation: 'pop' },
    texts: [{ at: 'start', seconds: 2.5, text: "Let's go", style: { font: 'bangers', size: 2.5, outline: { color: '#e0218a', width: 1.8 }, animation: 'pop' } }],
  },
];

const same = (a: TextStyle, b: TextStyle) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
/** Words that a template put there and nobody changed. The next template replaces them. */
const untouched = (title: TextTitle) => TEMPLATES.some(({ texts }) => texts.some(({ text, style }) => text === title.text && same(style, title.style ?? {})));

/** The main pictures: those that fill the frame. Pictures on top keep their own look. */
function mainClips(composition: CompositionView): ClipView[] {
  const tracks = composition.tracks.filter((track) => track.kind === 'VIDEO' && !track.locked);
  const main = tracks.find((track) => track.role === 'PRIMARY_VIDEO' && track.clips.length > 0) ?? tracks.find((track) => track.clips.length > 0);
  return [...(main?.clips ?? [])].filter((clip) => !clip.effects?.layout).sort((a, b) => clipStart(a) - clipStart(b));
}

/** One edit that gives every main clip the look of the template. Sound, speed, zoom, colors and words of captions stay. */
export function templateChange(template: Template, composition: CompositionView, newId: () => string = () => crypto.randomUUID()): VisualsChange | null {
  const clips = mainClips(composition);
  if (clips.length === 0) return null;
  const end = Math.max(...composition.tracks.flatMap((track) => track.clips).map(clipEnd));
  const { filter, motions, transition, videoEffects = [], captions } = template;
  return {
    clips: clips.map((clip, i) => {
      const { look, motion: _motion, transitionIn: _transition, videoEffects: _effects, ...rest } = clip.effects ?? {};
      const touches = i > 0 && Math.abs(clipEnd(clips[i - 1]!) - clipStart(clip)) < 0.02;
      const length = clipEnd(clip) - clipStart(clip);
      const { id: _id, strength: _strength, ...levels } = look ?? {};
      const effects: ClipEffects = { ...rest, videoEffects, look: { ...levels, ...filter } };
      if (motions) effects.motion = motions[i % motions.length]!;
      // A short clip still has to be seen between its two transitions.
      if (transition && touches) effects.transitionIn = { id: transition.id, seconds: Math.max(0.1, Math.min(transition.seconds, length / 3)) };
      if (captions && rest.captions) effects.captions = { ...rest.captions, style: { ...captions, ...(rest.captions.style?.position ? { position: rest.captions.style.position } : {}) } };
      return { clipId: clip.id, effects: normaliseEffects(effects) };
    }),
    titles: [
      ...(composition.titles ?? []).filter((title) => !untouched(title)),
      // The words at the end need a video that is long enough for both.
      ...template.texts
        .filter(({ at, seconds }) => at === 'start' || end >= seconds + 3)
        .map(({ at, seconds, text, style }): TextTitle => {
          const durationSeconds = Math.min(seconds, end);
          return { id: newId(), startSeconds: at === 'start' ? 0 : end - durationSeconds, durationSeconds, text, style };
        }),
    ],
  };
}
