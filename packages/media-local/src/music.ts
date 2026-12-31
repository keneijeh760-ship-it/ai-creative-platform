/**
 * The music that ships with the app. Pure, with no imports, because the panel, the desktop app and the browser all read
 * it. The files are in `packages/media-local/music`. Every track is in the public domain (CC0 1.0); `music-sources.md`
 * says where each one comes from and when its page was read.
 */
export const MUSIC = [
  { id: 'raspberry-jam', label: 'Raspberry Jam', by: 'congusbongus', mood: 'Funky', seconds: 174.5, page: 'https://opengameart.org/content/raspberry-jam' },
  { id: 'wednesday-night', label: 'Wednesday Night', by: 'Zane Little Music', mood: 'Funky', seconds: 176.6, page: 'https://opengameart.org/content/wednesday-night-funk-fusion' },
  { id: 'funky-house', label: 'Funky House', by: 'Of Far Different Nature', mood: 'Dance', seconds: 68.7, page: 'https://opengameart.org/content/funky-house' },
  { id: 'party-sector', label: 'Party Sector', by: 'Joth', mood: 'Dance', seconds: 96.0, page: 'https://opengameart.org/content/party-sector' },
  { id: 'awake', label: 'Awake!', by: 'cynicmusic', mood: 'Energetic', seconds: 57.3, page: 'https://opengameart.org/content/awake-megawall-10' },
  { id: 'play-now', label: 'Anime-esque Intro', by: 'CleytonKauffman', mood: 'Energetic', seconds: 34.1, page: 'https://opengameart.org/content/anime-esque-intro-outro-theme' },
  { id: 'midnight-cruiser', label: 'Midnight Cruiser', by: 'Zane Little Music', mood: 'Energetic', seconds: 144.4, page: 'https://opengameart.org/content/midnight-cruiser' },
  { id: 'the-rush', label: 'The Rush', by: 'tebruno99', mood: 'Energetic', seconds: 139.6, page: 'https://opengameart.org/content/the-rush' },
  { id: 'battle-theme', label: 'Battle Theme A', by: 'cynicmusic', mood: 'Epic', seconds: 95.9, page: 'https://opengameart.org/content/battle-theme-a' },
  { id: 'trailer-music', label: 'Generic Trailer Music', by: 'Emma_MA', mood: 'Epic', seconds: 164.3, page: 'https://opengameart.org/content/generic-trailer-music' },
  { id: 'field-of-dreams', label: 'The Field of Dreams', by: 'pauliuw', mood: 'Cinematic', seconds: 84.6, page: 'https://opengameart.org/content/the-field-of-dreams' },
  { id: 'beautiful-forest', label: 'Beautiful Forest', by: 'nene', mood: 'Cinematic', seconds: 70.0, page: 'https://opengameart.org/content/beautiful-forest-orchestra' },
  { id: 'apple-cider', label: 'Apple Cider', by: 'Zane Little Music', mood: 'Cozy', seconds: 199.8, page: 'https://opengameart.org/content/apple-cider' },
  { id: 'buy-something', label: 'Shop Theme (Buy Something!)', by: 'CleytonKauffman', mood: 'Cozy', seconds: 88.0, page: 'https://opengameart.org/content/shop-theme' },
  { id: 'new-shoes', label: 'New Shoes', by: 'HoliznaCC0', mood: 'Lo-fi', seconds: 156.0, page: 'https://freemusicarchive.org/music/holiznacc0/lo-fi-and-chill/new-shoes/' },
  { id: 'blue-skies', label: 'Blue Skies', by: 'HoliznaCC0', mood: 'Lo-fi', seconds: 175.6, page: 'https://freemusicarchive.org/music/holiznacc0/lazy-summer-lofi-1/blue-skiesmp3/' },
  { id: 'clouds', label: 'Clouds', by: 'HoliznaCC0', mood: 'Lo-fi', seconds: 229.7, page: 'https://freemusicarchive.org/music/holiznacc0/lo-fi-and-chill/clouds-6/' },
  { id: 'autumn', label: 'Autumn', by: 'HoliznaCC0', mood: 'Lo-fi', seconds: 169.8, page: 'https://freemusicarchive.org/music/holiznacc0/lo-fi-and-chill/autumn/' },
  { id: 'dream-pop', label: 'Dream Pop', by: 'HoliznaCC0', mood: 'Calm', seconds: 241.7, page: 'https://freemusicarchive.org/music/holiznacc0/only-in-the-milky-way-part-3/dream-pop/' },
  { id: 'night-driving', label: 'Night Driving', by: 'HoliznaCC0', mood: 'Calm', seconds: 131.3, page: 'https://freemusicarchive.org/music/holiznacc0/only-in-the-milky-way-part-3/night-driving/' },
] as const;

export type MusicTrack = (typeof MUSIC)[number];

export const MUSIC_MOODS = [...new Set(MUSIC.map((track) => track.mood))];

/** What a track is called when it is brought into a project, next to sounds and stickers. */
export const musicKey = (track: MusicTrack) => `music:${track.id}` as const;
/** The name the track has in a project. */
export const musicFileName = (track: MusicTrack): string => `${track.label.replace(/[^\w '().-]/g, '')}.mp3`;

export function musicOf(key: unknown): MusicTrack | undefined {
  return MUSIC.find((track) => musicKey(track) === key);
}
