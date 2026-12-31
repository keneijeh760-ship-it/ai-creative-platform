import type { ClipEffects, TextStyle } from '@acp/contracts';
import { isKey, worksOnTop } from '../../../media-local/src/visual-effects';
import type { ClipLookEffects, LogoCorner } from './types';

/** What of a clip can be used on other clips too. Null when it has nothing of the kind. */
export function clipLook({ color, look, videoEffects, motion }: ClipEffects): ClipLookEffects | null {
  // Taking a green screen out only fits the clip that was filmed in front of one.
  const effects = videoEffects?.filter((item) => !isKey(item.id) && item.amount > 0);
  const found = {
    ...(color ? { color } : {}),
    ...(look && Object.keys(look).length > 0 ? { look } : {}),
    ...(effects?.length ? { videoEffects: effects } : {}),
    ...(motion ? { motion } : {}),
  };
  return Object.keys(found).length > 0 ? found : null;
}

/** Puts a saved look on a clip in place of its own look. The place, sound, words and cuts of the clip stay. */
export function withLook({ color: _color, look: _look, videoEffects, motion: _motion, ...rest }: ClipEffects, saved: ClipLookEffects): ClipEffects {
  const own = videoEffects?.filter((item) => isKey(item.id)) ?? [];
  // A picture on top has no movement, and not every effect.
  const added = (saved.videoEffects ?? []).filter((item) => !rest.layout || worksOnTop(item.id));
  const effects = [...own, ...added];
  return {
    ...rest,
    ...(saved.color ? { color: saved.color } : {}),
    ...(saved.look ? { look: saved.look } : {}),
    ...(effects.length ? { videoEffects: effects } : {}),
    ...(saved.motion && !rest.layout ? { motion: saved.motion } : {}),
  };
}

/** A saved style on a text that is there already. It stays where it was put. */
export function withTextStyle(now: TextStyle | undefined, { position: _position, ...saved }: TextStyle): TextStyle {
  return { ...saved, ...(now?.position ? { position: now.position } : {}) };
}

export const CORNERS: readonly { id: LogoCorner; label: string }[] = [
  { id: 'top-left', label: 'Top left' },
  { id: 'top-right', label: 'Top right' },
  { id: 'bottom-left', label: 'Bottom left' },
  { id: 'bottom-right', label: 'Bottom right' },
];
