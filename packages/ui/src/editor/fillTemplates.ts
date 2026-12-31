import { ClipEffects, clipSpeed, type CompositionView, type TextGraphic, type TextStyle, TextTitles, type TextTitle } from '@acp/contracts';
import type { LocalMediaAsset, TimelineFill } from '../platform';
import { clipEnd, clipStart, framesPerSecond, normaliseEffects, toFrame, toTime } from './composition';

/** What a place gives to the clip that is put in it. */
export type PlaceEffects = Pick<ClipEffects, 'color' | 'look' | 'motion' | 'videoEffects' | 'transitionIn' | 'fadeInSeconds' | 'fadeOutSeconds'>;

export interface Place {
  seconds: number;
  /** What to put here, for the person who chooses. */
  hint?: string;
  effects?: PlaceEffects;
}

export interface PlacedText {
  /** The place it starts in. Below zero counts from the last one. */
  from: number;
  /** The place at the end of which it goes, when it has no length of its own. Left out, the one it starts in. */
  to?: number;
  after?: number;
  seconds?: number;
  text: string;
  style?: TextStyle;
  graphic?: TextGraphic;
  /** One line for each place, which fills in when that place begins. */
  linePerPlace?: boolean;
}

export interface FillTemplate {
  id: string;
  label: string;
  about: string;
  places: Place[];
  texts: PlacedText[];
  /** More clips than places go on in the same way. Otherwise only as many are used as there are places. */
  grows?: boolean;
}

export type FillAsset = Pick<LocalMediaAsset, 'id' | 'kind' | 'durationSeconds'>;

export interface FillMusic {
  assetId: string;
  durationSeconds: number;
  /** Seconds in the file. Empty when the cuts do not follow them. */
  beats: readonly number[];
  /** A cut on every beat, or on every second one. */
  every: 1 | 2;
}

export interface Filled {
  fill: TimelineFill;
  titles: TextTitle[];
  /** How many places got a clip, of how many. */
  filled: number;
  places: number;
  seconds: number;
}

export const MOST_PLACES = 60;
/** Shorter pictures than this only flicker. */
const SHORTEST = 0.2;
const SILENT_DB = -40;
const MUSIC_FADE_SECONDS = 1;
/** A picture that is still for longer than this moves slowly. */
const STILL_SECONDS = 1;

const white = { color: '#000000', width: 0.5 };
const small = (y: number): TextStyle => ({ font: 'poppins', size: 0.9, outline: white, position: { x: 0.5, y } });
const times = (count: number, place: Place): Place[] => Array.from({ length: count }, () => place);
const flash = { transitionIn: { id: 'dip_white', seconds: 0.2 } };

/** Our own, mostly plain cuts. The words are only there to be replaced. The lengths come from STYLE_RULES.md. */
export const FILL_TEMPLATES: readonly FillTemplate[] = [
  {
    id: 'quick',
    label: 'Quick montage',
    about: 'Short shots, one flash and big words at the start',
    grows: true,
    places: [{ seconds: 1.2, hint: 'Your best shot' }, ...times(5, { seconds: 0.6 }), { seconds: 1.2, effects: flash }, ...times(4, { seconds: 0.6 }), { seconds: 1.4, hint: 'How it ends', effects: { fadeOutSeconds: 0.3 } }],
    texts: [{ from: 0, text: 'YOUR TITLE', style: { font: 'anton', size: 2.6, outline: white, animation: 'pop' } }],
  },
  {
    id: 'vlog',
    label: 'Day vlog',
    about: 'Calm shots in the order of the day',
    grows: true,
    places: [{ seconds: 2.5, hint: 'How the day starts' }, ...times(6, { seconds: 2 }), { seconds: 2.5, hint: 'How the day ends', effects: { fadeOutSeconds: 0.4 } }],
    texts: [
      { from: 0, text: 'A day with me', style: { font: 'instrument', size: 1.9, outline: white, animation: 'fade' } },
      { from: 1, seconds: 1.5, text: 'Morning', style: small(0.8) },
      { from: -1, seconds: 1.5, text: 'Evening', style: small(0.8) },
    ],
  },
  {
    id: 'voice',
    label: 'Story with a voice',
    about: 'Quick shots first, then room for you to talk over',
    grows: true,
    places: [...times(5, { seconds: 0.7, hint: 'A moment from later' }), ...times(8, { seconds: 1.6 })],
    texts: [{ from: 0, to: 4, text: 'What this is about', style: { font: 'poppins', size: 1.6, outline: white } }],
  },
  {
    id: 'tips',
    label: 'List of tips',
    about: 'A list that fills in with every clip',
    places: [{ seconds: 2.5, hint: 'You, or what it is about' }, { seconds: 3, hint: 'First tip' }, { seconds: 3, hint: 'Second tip' }, { seconds: 3, hint: 'Third tip' }, { seconds: 2, hint: 'The end' }],
    texts: [
      { from: 0, text: '3 tips for you', style: { font: 'poppins', size: 1.7, outline: white, position: { x: 0.5, y: 0.25 }, animation: 'pop' } },
      { from: 1, to: 3, text: 'First tip\nSecond tip\nThird tip', style: { font: 'poppins', position: { x: 0.5, y: 0.25 } }, graphic: { id: 'list' }, linePerPlace: true },
      { from: 4, text: 'Save this for later', style: { font: 'poppins', size: 1.3, outline: white, position: { x: 0.5, y: 0.25 } } },
    ],
  },
  {
    id: 'steps',
    label: 'Step by step',
    about: 'The result first, then each step with its number',
    places: [{ seconds: 1.5, hint: 'The result' }, ...['First', 'Second', 'Third'].map((name) => ({ seconds: 3, hint: `${name} step` })), { seconds: 2.5, hint: 'The result again' }],
    texts: [
      { from: 0, text: 'How to make it', style: { font: 'poppins', size: 1.7, outline: white, position: { x: 0.5, y: 0.25 } } },
      ...['What to do first', 'What to do next', 'What to do last'].map((text, i): PlacedText => ({ from: i + 1, text: `${i + 1}\n${text}`, style: { font: 'poppins', position: { x: 0.5, y: 0.2 } }, graphic: { id: 'step' } })),
    ],
  },
  {
    id: 'before_after',
    label: 'Before and after',
    about: 'One flash between how it was and how it is now',
    places: [{ seconds: 1.5, hint: 'Before' }, { seconds: 1.5, hint: 'Before' }, { seconds: 1.8, hint: 'After', effects: flash }, { seconds: 1.8, hint: 'After' }, { seconds: 2.4, hint: 'After, the best one' }],
    texts: [
      { from: 0, to: 1, text: 'Before', style: { font: 'poppins', size: 1.4, box: { color: '#111111', opacity: 0.85 }, position: { x: 0.5, y: 0.2 } } },
      { from: 2, to: 4, text: 'After', style: { font: 'poppins', size: 1.4, color: '#111111', box: { color: '#5cf08a', opacity: 1 }, position: { x: 0.5, y: 0.2 }, animation: 'pop' } },
    ],
  },
  {
    id: 'showcase',
    label: 'Show a product',
    about: 'Close shots, what is good about it, and how to get it',
    places: [{ seconds: 1.6, hint: 'The whole product' }, { seconds: 1.4, hint: 'Up close' }, { seconds: 1.4, hint: 'In use' }, { seconds: 1.4, hint: 'Another side' }, { seconds: 2.4, hint: 'The whole product' }],
    texts: [
      { from: 0, text: 'Product name', style: { font: 'poppins', size: 1.8, outline: white, position: { x: 0.5, y: 0.2 }, animation: 'pop' } },
      ...['First good thing', 'Second good thing', 'Third good thing'].map((text, i): PlacedText => ({ from: i + 1, text, style: { font: 'poppins', size: 1.1, box: { color: '#111111', opacity: 0.85 }, position: { x: 0.5, y: 0.8 } } })),
      { from: 4, text: 'How to get it', style: { font: 'poppins', size: 1.5, color: '#111111', box: { color: '#ffffff', opacity: 1 }, position: { x: 0.5, y: 0.8 }, animation: 'pop' } },
    ],
  },
  {
    id: 'outfit',
    label: 'Outfit',
    about: 'Each piece, then the whole look',
    places: [{ seconds: 1.8, hint: 'Before you dress' }, ...['First', 'Second', 'Third'].map((name) => ({ seconds: 1.6, hint: `${name} piece` })), { seconds: 2.6, hint: 'The whole look', effects: flash }],
    texts: [
      { from: 0, text: 'Outfit of the day', style: { font: 'playfair', size: 1.8, outline: white, animation: 'fade' } },
      ...['First piece', 'Second piece', 'Third piece'].map((text, i): PlacedText => ({ from: i + 1, text, style: small(0.8) })),
    ],
  },
];

/** The place that the picture with this number goes in. The first and the last place stay where they are. */
function placeOf(template: FillTemplate, index: number, count: number): Place {
  const { places } = template;
  if (count <= places.length || index < places.length - 1) return places[index]!;
  if (index === count - 1) return places[places.length - 1]!;
  return places[1 + ((index - 1) % Math.max(1, places.length - 2))] ?? places[0]!;
}

/**
 * Puts the chosen clips in the places. A clip that is too short makes its place shorter and the rest moves up. With fewer
 * clips than places, videos are used again for as long as they have something that was not shown yet; then it ends there.
 */
export function fillTemplate(
  template: FillTemplate,
  chosen: readonly FillAsset[],
  composition: CompositionView,
  { music, replace, keepSound = true, newId = () => crypto.randomUUID() }: { music?: FillMusic | null; replace: boolean; keepSound?: boolean; newId?: () => string },
): Filled | null {
  const assets = chosen.filter((asset) => asset.kind === 'IMAGE' || (asset.kind === 'VIDEO' && (asset.durationSeconds ?? 0) >= SHORTEST));
  const planned = template.places.length;
  const count = Math.min(MOST_PLACES, template.grows ? Math.max(planned, assets.length) : planned);
  if (assets.length === 0 || count === 0) return null;
  const fps = framesPerSecond(composition);
  const kept = replace ? [] : composition.tracks.flatMap((track) => track.clips);
  const base = toFrame(Math.max(0, ...kept.map(clipEnd)), fps);

  // The music starts on its first beat, so that the first cut is on one too.
  const firstBeat = music?.beats[0] ?? 0;
  const cuts = (music?.beats ?? []).filter((_, i) => i > 0 && i % music!.every === 0).map((beat) => toFrame(beat - firstBeat, fps));
  const own = new Set(template.texts.map(({ from }) => (from < 0 ? count + from : from)));
  const endOf = (index: number, start: number): number => {
    const { seconds } = placeOf(template, index, count);
    const later = cuts.filter((cut) => cut >= start + SHORTEST);
    if (later.length === 0) return toFrame(start + seconds, fps);
    // A place with words of its own keeps about its length, so that they can be read.
    return own.has(index) ? later.reduce((best, cut) => (Math.abs(cut - start - seconds) < Math.abs(best - start - seconds) ? cut : best)) : later[0]!;
  };

  const used = new Map<string, { times: number; longest: number }>();
  const placed: { asset: FillAsset; start: number; end: number; turn: number }[] = [];
  let next = 0;
  for (let index = 0; index < count; index++) {
    const start = placed.at(-1)?.end ?? 0;
    const end = endOf(index, start);
    const fits = (asset: FillAsset) => {
      const before = used.get(asset.id);
      return !before || (asset.kind === 'VIDEO' && (before.times + 1) * Math.max(before.longest, end - start) <= asset.durationSeconds!);
    };
    // Everything once in the chosen order, and then round again.
    const step = index < assets.length ? 0 : assets.findIndex((_, i) => fits(assets[(next + i) % assets.length]!));
    if (step < 0) break;
    next = (next + step) % assets.length;
    const asset = assets[next]!;
    next++;
    const before = used.get(asset.id) ?? { times: 0, longest: 0 };
    const available = asset.kind === 'VIDEO' ? Math.floor(asset.durationSeconds! * fps + 1e-6) / fps : Infinity;
    const length = Math.min(end - start, available);
    placed.push({ asset, start, end: toFrame(start + length, fps), turn: before.times });
    used.set(asset.id, { times: before.times + 1, longest: Math.max(before.longest, length) });
  }

  const seconds = placed.at(-1)!.end;
  const { fadeOutSeconds } = template.places.at(-1)!.effects ?? {};
  const ending = fadeOutSeconds ? { fadeOutSeconds } : {};
  const clips: TimelineFill['clips'] = placed.map(({ asset, start, end, turn }, index) => {
    // With fewer clips than places, the video still ends the way the template does.
    const effects = { ...placeOf(template, index, count).effects, ...(index === placed.length - 1 ? ending : {}) };
    const length = end - start;
    const share = (asset.durationSeconds ?? 0) / used.get(asset.id)!.times;
    const { transitionIn, ...look } = effects;
    const next: ClipEffects = { ...look };
    if (transitionIn && index > 0) next.transitionIn = { ...transitionIn, seconds: Math.max(0.1, Math.min(transitionIn.seconds, length / 3)) };
    if (asset.kind === 'IMAGE' && length >= STILL_SECONDS && !next.motion) next.motion = index % 2 ? 'zoom_out' : 'zoom_in';
    if (asset.kind === 'VIDEO' && !keepSound) next.audio = { gainDb: SILENT_DB };
    return {
      assetId: asset.id,
      trackKind: 'VIDEO',
      start: toTime(base + start, fps),
      duration: toTime(length, fps),
      // The middle of the part of the video that belongs to this place: people start and stop filming with a shaking hand.
      inPoint: toTime(asset.kind === 'VIDEO' ? Math.floor((turn * share + Math.max(0, share - length) / 2) * fps) / fps : 0, fps),
      effects: normaliseEffects(next),
    };
  });
  if (music) {
    const length = Math.min(seconds, Math.floor((music.durationSeconds - firstBeat) * fps) / fps);
    if (length > 0)
      clips.push({
        assetId: music.assetId,
        trackKind: 'AUDIO',
        start: toTime(base, fps),
        duration: toTime(length, fps),
        inPoint: toTime(firstBeat, fps),
        effects: length > 3 * MUSIC_FADE_SECONDS ? { audio: { fadeOutSeconds: MUSIC_FADE_SECONDS } } : null,
      });
  }

  const titles = template.texts.flatMap((text): TextTitle[] => {
    const index = (at: number) => (at < 0 ? count + at : at);
    const first = index(text.from);
    const last = Math.min(placed.length - 1, index(text.to ?? text.from));
    if (first < 0 || first >= placed.length) return [];
    const start = Math.min(placed[first]!.start + (text.after ?? 0), placed[last]!.end - 0.1);
    const end = Math.min(seconds, text.seconds ? start + text.seconds : placed[last]!.end);
    if (start < 0 || end - start < 0.1) return [];
    const lines = text.linePerPlace ? text.text.split('\n').slice(0, last - first + 1).join('\n') : text.text;
    const graphic = text.graphic && text.linePerPlace ? { ...text.graphic, times: placed.slice(first, last + 1).map((place) => Math.round((place.start - start) * 1000) / 1000) } : text.graphic;
    return [{ id: newId(), startSeconds: base + start, durationSeconds: end - start, text: lines, ...(text.style ? { style: text.style } : {}), ...(graphic ? { graphic } : {}) }];
  });
  return { fill: { replace, clips }, titles: [...(replace ? [] : (composition.titles ?? [])), ...titles], filled: placed.length, places: count, seconds };
}

/** The lengths, looks and words of the main track. Clips, captions, sound and pictures on top are not part of it. */
export function templateFrom(composition: CompositionView, label: string, id: string): FillTemplate | null {
  const track = composition.tracks.find((item) => item.role === 'PRIMARY_VIDEO' && item.clips.length > 0) ?? composition.tracks.find((item) => item.kind === 'VIDEO' && item.clips.length > 0);
  const clips = [...(track?.clips ?? [])].sort((a, b) => clipStart(a) - clipStart(b));
  if (clips.length === 0 || clips.length > MOST_PLACES) return null;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const at = (seconds: number) => Math.max(0, clips.findLastIndex((clip) => clipStart(clip) <= seconds + 1e-3));
  return {
    id,
    label,
    about: `${clips.length} ${clips.length === 1 ? 'place' : 'places'}, made by you`,
    places: clips.map((clip) => {
      const { color, look, motion, videoEffects, transitionIn, fadeInSeconds, fadeOutSeconds } = clip.effects ?? {};
      const effects = normaliseEffects({ color, look, motion, videoEffects, transitionIn, fadeInSeconds, fadeOutSeconds });
      return { seconds: round(clipEnd(clip) - clipStart(clip)), ...(effects ? { effects } : {}), ...(clipSpeed(clip) === 0 ? { hint: 'A still picture' } : {}) };
    }),
    texts: (composition.titles ?? []).slice(0, 40).map(({ startSeconds, durationSeconds, text, style, graphic }) => {
      const from = at(startSeconds);
      const to = at(startSeconds + durationSeconds - 0.01);
      return { from, after: round(Math.max(0, startSeconds - clipStart(clips[from]!))), ...(to > from ? { to } : { seconds: durationSeconds }), text, ...(style ? { style } : {}), ...(graphic ? { graphic } : {}) };
    }),
  };
}

const STORE = 'clipaide.templates';
export const MOST_SAVED = 20;

function readTemplate(value: unknown): FillTemplate | null {
  const { id, label, about, places, texts } = (value ?? {}) as Partial<FillTemplate>;
  if (typeof id !== 'string' || typeof label !== 'string' || typeof about !== 'string' || !Array.isArray(places) || !Array.isArray(texts)) return null;
  if (places.length === 0 || places.length > MOST_PLACES || !places.every((place) => place?.seconds > 0 && place.seconds <= 3600 && ClipEffects.safeParse(place.effects ?? {}).success)) return null;
  const whole = (item: number | undefined) => item === undefined || Number.isInteger(item);
  const length = (item: number | undefined) => item === undefined || (Number.isFinite(item) && item >= 0);
  if (!texts.every((text) => Number.isInteger(text?.from) && whole(text.to) && length(text.after) && length(text.seconds))) return null;
  const words = texts.map(({ text, style, graphic }, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, startSeconds: 0, durationSeconds: 1, text, style, graphic }));
  return TextTitles.safeParse(words).success ? { id, label, about, places, texts } : null;
}

/** Templates of this person, on this computer. One that cannot be read is left out. */
export function savedTemplates(storage: Pick<Storage, 'getItem'> = localStorage): FillTemplate[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(STORE) ?? '[]');
    return Array.isArray(value) ? value.flatMap((item) => readTemplate(item) ?? []).slice(0, MOST_SAVED) : [];
  } catch {
    return [];
  }
}

/** False when this computer has no room for it. */
export function saveTemplates(templates: readonly FillTemplate[], storage: Pick<Storage, 'setItem'> = localStorage): boolean {
  try {
    storage.setItem(STORE, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}
