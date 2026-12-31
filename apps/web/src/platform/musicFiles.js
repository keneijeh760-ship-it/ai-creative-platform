/** Only the addresses. Each file is fetched when somebody plays or adds it. */
export const MUSIC_FILES = import.meta.glob('../../../../packages/media-local/music/*.mp3', { query: '?url', import: 'default', eager: true });
