/** Dresses a whole timeline in one step by fixed rules: what happens at each cut, movement, one color look and quiet sounds. Pure. */

export const STYLE_ENERGIES = ['calm', 'lively', 'big'] as const;
export type StyleEnergy = (typeof STYLE_ENERGIES)[number];

interface Effect {
  id: string;
  amount: number;
}
interface StyleLook {
  filter: { id: string; strength: number };
  effects: readonly Effect[];
}
/** One filter for the whole video, weak enough that skin stays skin. */
export const STYLE_LOOKS = {
  warm: { filter: { id: 'golden', strength: 0.4 }, effects: [] },
  fresh: { filter: { id: 'fresh', strength: 0.6 }, effects: [] },
  film: { filter: { id: 'cinema', strength: 0.5 }, effects: [{ id: 'grain', amount: 0.25 }, { id: 'vignette', amount: 0.3 }] },
  dreamy: { filter: { id: 'airy', strength: 0.5 }, effects: [{ id: 'glow', amount: 0.35 }] },
  retro: { filter: { id: 'vintage', strength: 0.6 }, effects: [{ id: 'grain', amount: 0.35 }] },
  night: { filter: { id: 'neon', strength: 0.3 }, effects: [{ id: 'glow', amount: 0.25 }] },
  mono: { filter: { id: 'silver', strength: 1 }, effects: [{ id: 'grain', amount: 0.2 }] },
} as const satisfies Record<string, StyleLook>;
export type StyleLookId = keyof typeof STYLE_LOOKS;
export const STYLE_LOOK_IDS = Object.keys(STYLE_LOOKS) as StyleLookId[];

interface Rules {
  /** Between what happens at two cuts, in seconds. */
  apart: number;
  /** Between two different clips. */
  transitions: readonly string[];
  seconds: number;
  /** At a cut inside one file. Both sides of a transition would show the same picture there. */
  accents: readonly { motion?: string; effect?: Effect }[];
  moves: readonly string[];
  /** Every so many shots gets a movement. */
  moveEvery: number;
  sounds: number;
}
const RULES: Record<StyleEnergy, Rules> = {
  calm: { apart: 5, transitions: ['dissolve', 'blur_through'], seconds: 0.45, accents: [{ effect: { id: 'focus_in', amount: 0.5 } }], moves: ['zoom_in', 'zoom_out'], moveEvery: 2, sounds: 0 },
  lively: {
    apart: 2.5,
    transitions: ['whip_left', 'blur_zoom', 'whip_right', 'zoom_through'],
    seconds: 0.35,
    accents: [{ motion: 'zoom_punch' }, { effect: { id: 'flash', amount: 0.45 } }, { motion: 'zoom_punch' }, { effect: { id: 'focus_in', amount: 0.6 } }],
    moves: ['zoom_in', 'pan_left', 'zoom_out', 'pan_right'],
    moveEvery: 2,
    sounds: 6,
  },
  big: {
    apart: 1.2,
    transitions: ['whip_left', 'spin', 'blur_zoom', 'cards_left', 'whip_up', 'zoom_through', 'whip_right'],
    seconds: 0.3,
    accents: [{ motion: 'zoom_punch' }, { effect: { id: 'flash', amount: 0.55 } }, { motion: 'zoom_shake' }, { motion: 'zoom_punch', effect: { id: 'split', amount: 0.5 } }],
    moves: ['zoom_in', 'zoom_shake', 'zoom_out', 'pan_left'],
    moveEvery: 1,
    sounds: 12,
  },
};

/** A clip of the main track, in the order of the timeline. Times are in seconds. */
export interface StyleClip {
  id: string;
  assetId: string;
  at: number;
  length: number;
  from: number;
  speed: number;
  /** What it has already stays as it is. */
  has: { transition?: boolean; motion?: boolean; look?: boolean; effects?: readonly Effect[] };
}
export interface StyleChoices {
  energy: StyleEnergy;
  transitions: boolean;
  /** One transition for all of them, when the user names it. */
  transition?: string;
  movement: boolean;
  look: StyleLookId | null;
  sounds: boolean;
}
export interface StylePiece {
  /** The piece that plays at this moment after the splits. */
  at: number;
  transitionIn?: { id: string; seconds: number };
  motion?: string;
  look?: { id: string; strength: number };
  videoEffects?: Effect[];
}
export interface StylePlan {
  splits: { clipId: string; times: number[] }[];
  pieces: StylePiece[];
  sounds: { soundId: string; at: number }[];
  counts: { shots: number; transitions: number; accents: number; moves: number };
}

/** Shorter shots are part of a fast opening, which is busy enough. */
const TINY = 0.45;
const STILL_ENOUGH = 0.8;

/** `cuts` are the moments in each file where its picture changes, in seconds of that file. */
export function planStyle(clips: readonly StyleClip[], cuts: ReadonlyMap<string, readonly number[]>, choices: StyleChoices): StylePlan {
  const rules = RULES[choices.energy];
  const look = choices.look ? STYLE_LOOKS[choices.look] : null;
  const splits: StylePlan['splits'] = [];
  const shots: { clip: StyleClip; at: number; end: number; first: boolean; sameFile: boolean }[] = [];
  for (const [index, clip] of clips.entries()) {
    const end = clip.at + clip.length;
    const times: number[] = [];
    if (choices.transitions || choices.movement) {
      for (const cut of cuts.get(clip.assetId) ?? []) {
        const at = clip.at + (cut - clip.from) / clip.speed;
        if (at - (times.at(-1) ?? clip.at) >= TINY && end - at >= TINY) times.push(at);
      }
    }
    if (times.length > 0) splits.push({ clipId: clip.id, times });
    const before = clips[index - 1];
    const sameFile = Boolean(before && before.assetId === clip.assetId);
    [clip.at, ...times].forEach((at, i) => shots.push({ clip, at, end: times[i] ?? end, first: i === 0, sameFile: i > 0 || sameFile }));
  }

  const pieces: StylePiece[] = [];
  const sounds: StylePlan['sounds'] = [];
  const counts = { shots: shots.length, transitions: 0, accents: 0, moves: 0 };
  let last = Number.NEGATIVE_INFINITY;
  let quietShots = 0;
  for (const [index, { clip, at, end, first, sameFile }] of shots.entries()) {
    const length = end - at;
    const before = shots[index - 1];
    const piece: StylePiece = { at };
    const effects: Effect[] = [...(look?.effects ?? [])];
    const room = before ? Math.min(length, before.end - before.at) : 0;
    const joins = before !== undefined && Math.abs(before.end - at) < 0.02;
    // Where a talking file was cut by words the picture hardly changes, so only cuts that were seen count inside one file.
    const jump = first && sameFile;
    if (choices.transitions && joins && !jump && room >= TINY && at - last >= (choices.transition ? 0 : rules.apart) && !(first && clip.has.transition)) {
      if (!sameFile) {
        piece.transitionIn = { id: choices.transition ?? rules.transitions[counts.transitions % rules.transitions.length]!, seconds: Math.round(Math.min(rules.seconds, room / 2) * 100) / 100 };
        counts.transitions += 1;
      } else {
        const accent = rules.accents[counts.accents % rules.accents.length]!;
        if (accent.motion && !clip.has.motion) piece.motion = accent.motion;
        if (accent.effect) effects.push(accent.effect);
        counts.accents += 1;
      }
      last = at;
      if (choices.sounds && sounds.length < rules.sounds) sounds.push({ soundId: sounds.length % 2 === 0 ? 'swish' : 'whoosh', at: Math.max(0, at - 0.1) });
    } else if (choices.movement && length >= STILL_ENOUGH && !clip.has.motion) {
      quietShots += 1;
      if (quietShots % rules.moveEvery === 0) {
        piece.motion = rules.moves[counts.moves % rules.moves.length]!;
        counts.moves += 1;
      }
    }
    if (look && !clip.has.look) piece.look = { ...look.filter };
    const own = clip.has.effects ?? [];
    const added = effects.filter((effect) => !own.some(({ id }) => id === effect.id));
    if (added.length > 0) piece.videoEffects = [...own, ...added].slice(0, 12);
    if (Object.keys(piece).length > 1) pieces.push(piece);
  }
  // A split that got nothing is still harmless, but one in a clip with no new piece at all only makes the timeline busy.
  const used = splits.filter(({ clipId, times }) => {
    const clip = clips.find(({ id }) => id === clipId)!;
    return pieces.some(({ at, motion, videoEffects }) => at >= clip.at && at < clip.at + clip.length && (motion || videoEffects) && (times.includes(at) || motion));
  });
  return { splits: used, pieces, sounds, counts };
}
