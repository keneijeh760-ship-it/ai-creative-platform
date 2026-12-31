import type { ClipEffects } from '@acp/contracts';
import { isKey } from '../../../media-local/src/visual-effects';
import { fullFrameLayout } from './keyframes';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Changes in `target` only what changed between two versions of something with named parts. */
function carry<T extends object>(target: T | undefined, before: T | undefined, after: T | undefined): T | undefined {
  const next: Record<string, unknown> = { ...target };
  const [was, is] = [(before ?? {}) as Record<string, unknown>, (after ?? {}) as Record<string, unknown>];
  for (const key of new Set([...Object.keys(was), ...Object.keys(is)])) {
    if (same(was[key], is[key])) continue;
    if (is[key] === undefined) delete next[key];
    else next[key] = is[key];
  }
  return Object.keys(next).length > 0 ? (next as T) : undefined;
}

/**
 * The same change of color, effects and movement for another clip. What was not touched stays as that clip had it.
 * Null when nothing changed that clips can have in common.
 */
export function sharedChange(before: ClipEffects, after: ClipEffects): ((target: ClipEffects) => ClipEffects) | null {
  const amounts = (effects: ClipEffects) => Object.fromEntries((effects.videoEffects ?? []).map((item) => [item.id, item.amount]));
  const changed = (['color', 'look', 'videoEffects', 'motion', 'moves', 'fadeInSeconds', 'fadeOutSeconds'] as const).filter((key) => !same(before[key], after[key]));
  if (changed.length === 0) return null;
  return (target) => {
    const next = { ...target };
    const put = <K extends keyof ClipEffects>(key: K, value: ClipEffects[K] | undefined) => {
      if (value === undefined) delete next[key];
      else next[key] = value;
    };
    for (const key of changed) {
      if (key === 'color') put(key, carry(target.color, before.color, after.color));
      else if (key === 'look') put(key, carry(target.look, before.look, after.look));
      else if (key === 'moves') {
        put(key, carry(target.moves, before.moves, after.moves));
        if (next.moves && !next.layout) next.layout = fullFrameLayout(target.transform);
      } else if (key === 'videoEffects') {
        const all = carry<Record<string, number>>(amounts(target), amounts(before), amounts(after)) ?? {};
        // Taking a screen out only makes sense with something behind the clip.
        const list = Object.entries(all).flatMap(([id, amount]) => (amount > 0 && (target.layout || !isKey(id)) ? [{ id, amount }] : []));
        put(key, list.length > 0 ? list : undefined);
      } else if (key === 'motion') {
        if (!target.layout) put(key, after.motion);
      } else put(key, after[key]);
    }
    return next;
  };
}
