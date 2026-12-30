/**
 * The stickers that ship with the app. Pure, because the panel, the desktop app and the browser all read it. The files are
 * in `packages/media-local/stickers`. `scripts/make-stickers.mjs` draws them from our own shapes.
 */
export const STICKERS = [
  { id: 'arrow', label: 'Arrow', group: 'Point' },
  { id: 'arrow_down', label: 'Arrow down', group: 'Point' },
  { id: 'arrow_curved', label: 'Curved arrow', group: 'Point' },
  { id: 'ring', label: 'Drawn circle', group: 'Point' },
  { id: 'underline', label: 'Underline', group: 'Point' },
  { id: 'highlight', label: 'Highlighter', group: 'Point' },
  { id: 'pin', label: 'Place pin', group: 'Point' },
  { id: 'tick', label: 'Tick', group: 'Signs' },
  { id: 'cross', label: 'Cross', group: 'Signs' },
  { id: 'question', label: 'Question', group: 'Signs' },
  { id: 'exclamation', label: 'Attention', group: 'Signs' },
  { id: 'one', label: 'Number 1', group: 'Signs' },
  { id: 'two', label: 'Number 2', group: 'Signs' },
  { id: 'three', label: 'Number 3', group: 'Signs' },
  { id: 'star', label: 'Star', group: 'Shapes' },
  { id: 'heart', label: 'Heart', group: 'Shapes' },
  { id: 'sparkle', label: 'Sparkle', group: 'Shapes' },
  { id: 'bolt', label: 'Lightning', group: 'Shapes' },
  { id: 'bubble', label: 'Speech bubble', group: 'Shapes' },
  { id: 'dots', label: 'Typing bubble', group: 'Shapes' },
  { id: 'burst', label: 'Burst', group: 'Shapes' },
  { id: 'new', label: 'New', group: 'Words' },
  { id: 'sale', label: 'Sale', group: 'Words' },
  { id: 'wow', label: 'Wow', group: 'Words' },
  { id: 'yes', label: 'Yes', group: 'Words' },
  { id: 'no', label: 'No', group: 'Words' },
  { id: 'tip', label: 'Tip', group: 'Words' },
] as const;
export type Sticker = (typeof STICKERS)[number];

/** Stickers travel the same way as sounds, so their name says which of the two it is. */
export const stickerKey = (sticker: Sticker) => `sticker:${sticker.id}` as const;
export const stickerFileName = (sticker: Sticker) => `${sticker.label} sticker.png`;

export function stickerOf(key: unknown): Sticker | undefined {
  return STICKERS.find((sticker) => stickerKey(sticker) === key);
}
