import { expect, it } from 'vitest';
import { soundEffect } from './sound-effects';
import { planStyle, STYLE_ENERGIES, STYLE_LOOKS, type StyleClip } from './style-plan';
import { FILTERS, motionOf, transitionOf, VIDEO_EFFECTS } from './visual-effects';

const clip = (i: number, over: Partial<StyleClip> = {}): StyleClip => ({ id: `c${i}`, assetId: `a${i}`, at: i * 2, length: 2, from: 0, speed: 1, has: {}, ...over });
const all = { transitions: true, movement: true, look: 'film', sounds: true } as const;

it('uses only names that the app knows', () => {
  const clips = Array.from({ length: 60 }, (_, i) => clip(i));
  const seen = (ids: string[], known: (id: string) => unknown) => ids.forEach((id) => expect(known(id), id).toBeTruthy());
  for (const energy of STYLE_ENERGIES) {
    for (const plan of [planStyle(clips, new Map(), { energy, ...all }), planStyle([clip(0, { length: 90 })], new Map([['a0', Array.from({ length: 60 }, (_, i) => i * 1.4 + 1)]]), { energy, ...all })]) {
      seen(plan.pieces.flatMap(({ transitionIn }) => transitionIn?.id ?? []), transitionOf);
      seen(plan.pieces.flatMap(({ motion }) => motion ?? []), motionOf);
      seen(plan.pieces.flatMap(({ videoEffects }) => videoEffects?.map(({ id }) => id) ?? []), (id) => VIDEO_EFFECTS.some((effect) => effect.id === id));
      seen(plan.sounds.map(({ soundId }) => soundId), soundEffect);
      expect(plan.counts.transitions + plan.counts.accents).toBeGreaterThan(3);
    }
  }
  seen(Object.values(STYLE_LOOKS).map(({ filter }) => filter.id), (id) => FILTERS.some((filter) => filter.id === id));
});

it('puts transitions between clips and accents at the cuts inside one file, never on a tiny shot', () => {
  const between = planStyle([clip(0), clip(1), clip(2), clip(3)], new Map(), { energy: 'big', ...all, look: null });
  expect(between.pieces.filter(({ transitionIn }) => transitionIn).map(({ at }) => at)).toEqual([2, 4, 6]);
  const inside = planStyle([clip(0, { length: 10, from: 5 })], new Map([['a0', [2, 6, 6.1, 8, 14.9, 40]]]), { energy: 'big', ...all, look: null });
  expect(inside.splits).toEqual([{ clipId: 'c0', times: [1, 3] }]);
  expect(inside.pieces.every(({ transitionIn }) => !transitionIn)).toBe(true);
  expect(inside.counts.accents).toBe(2);
  const tiny = planStyle(Array.from({ length: 20 }, (_, i) => clip(i, { at: i * 0.1, length: 0.1 })), new Map(), { energy: 'big', ...all, look: null });
  expect(tiny.pieces).toEqual([]);
});

it('leaves jump cuts of a talking video and what a clip has already alone, and uses the transition that was asked for', () => {
  const talk = planStyle([clip(0, { assetId: 'a' }), clip(1, { assetId: 'a', from: 9 })], new Map(), { energy: 'big', ...all, movement: false, look: null });
  expect(talk.pieces).toEqual([]);
  const own = planStyle([clip(0, { has: { look: true, effects: [{ id: 'grain', amount: 0.9 }] } })], new Map(), { energy: 'calm', ...all, movement: false });
  expect(own.pieces).toEqual([{ at: 0, videoEffects: [{ id: 'grain', amount: 0.9 }, { id: 'vignette', amount: 0.3 }] }]);
  const named = planStyle([clip(0), clip(1), clip(2)], new Map(), { energy: 'calm', ...all, transition: 'spin', movement: false, look: null });
  expect(named.pieces.map(({ transitionIn }) => transitionIn?.id)).toEqual(['spin', 'spin']);
});
