/** Plain JavaScript, because only Vite knows this function and this package does not depend on Vite. */
export const STICKER_FILES = import.meta.glob('../../media-local/stickers/*.png', { query: '?url', import: 'default', eager: true });
