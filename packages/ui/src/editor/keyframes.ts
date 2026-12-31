import type { ClipEffects, ClipKeyframe, ClipLayout, ClipTransform } from '@acp/contracts';
import { DEFAULT_MOVE_SECONDS } from '../../../media-local/src/moves';
import { layoutAt } from '../../../media-local/src/visual-effects';

/** A key this close to the playhead is the one being changed. Half a frame at 30 frames a second. */
const TOUCH_SECONDS = 1 / 60 + 1e-4;
export const MOST_KEYS = 60;

/** The place of a clip that fills the frame, as a picture on top that looks the same. */
export function fullFrameLayout(transform: ClipTransform | undefined): ClipLayout {
  const { scale, x, y } = transform && transform.scale > 1 ? transform : { scale: 1, x: 0.5, y: 0.5 };
  return { x: 0.5 + (0.5 - x) * (scale - 1), y: 0.5 + (0.5 - y) * (scale - 1), scale };
}

export function keyNear(keys: readonly ClipKeyframe[] | undefined, seconds: number): ClipKeyframe | undefined {
  return keys?.find((key) => Math.abs(key.at - seconds) <= TOUCH_SECONDS);
}

/** Puts a key at this moment, or changes the one that is there. Everything not given stays as it is at that moment. */
export function withKey(effects: ClipEffects, seconds: number, part: Partial<Omit<ClipKeyframe, 'at'>> = {}): ClipEffects {
  const layout = effects.layout ?? fullFrameLayout(effects.transform);
  const keys = effects.keyframes ?? [];
  const here = keyNear(keys, seconds);
  if (!here && keys.length >= MOST_KEYS) return effects;
  const { x, y, scale, opacity = 1 } = here ?? layoutAt(layout, keys, seconds);
  const added = { at: here?.at ?? Math.max(0, Math.round(seconds * 1e4) / 1e4), x, y, scale, opacity, ...part };
  return { ...effects, layout, keyframes: [...keys.filter((key) => key !== here), added].sort((a, b) => a.at - b.at) };
}

/** Without its last key the picture stays where that key had it. */
export function withoutKey(effects: ClipEffects, seconds: number): ClipEffects {
  const here = keyNear(effects.keyframes, seconds);
  if (!here) return effects;
  if (effects.keyframes!.length === 1) return withoutKeys(effects, seconds);
  return { ...effects, keyframes: effects.keyframes!.filter((key) => key !== here) };
}

export function withoutKeys({ keyframes, ...effects }: ClipEffects, seconds: number): ClipEffects {
  return effects.layout ? { ...effects, layout: layoutAt(effects.layout, keyframes, seconds) } : effects;
}

/** Gives a clip a way to come in, go out or keep moving, or takes it away. A clip that fills the frame becomes a picture on top that looks the same. */
export function withMove(effects: ClipEffects, part: 'in' | 'out' | 'loop', id: string | null): ClipEffects {
  const { [part]: before, ...others } = effects.moves ?? {};
  if (!id) {
    const { moves: _moves, ...rest } = effects;
    return Object.keys(others).length > 0 ? { ...rest, moves: others } : rest;
  }
  const seconds = typeof before === 'object' ? before.seconds : DEFAULT_MOVE_SECONDS;
  return { ...effects, layout: effects.layout ?? fullFrameLayout(effects.transform), moves: { ...others, [part]: part === 'loop' ? id : { id, seconds } } };
}
