/** Plain JavaScript, because only Vite knows this function and this package does not depend on Vite. */
export const SOUND_FILES = import.meta.glob('../../media-local/sounds/*.wav', { query: '?inline', import: 'default' });
