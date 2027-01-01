/**
 * The fonts that ship with the app. `ascent` and `descent` are the numbers FFmpeg sizes text by, for 1 em. `size` makes
 * letters of different fonts look about as large. `like` is the font that stands in for a missing letter.
 */
export const TEXT_FONTS = [
  { id: 'montserrat', label: 'Montserrat', family: 'Montserrat Black', file: 'Montserrat-Black.ttf', weight: 900, ascent: 2271 / 2048, descent: 928 / 2048, size: 1, like: 'andika' },
  { id: 'inter', label: 'Inter', family: 'Inter', file: 'Inter-Regular.ttf', weight: 400, ascent: 1984 / 2048, descent: 494 / 2048, size: 1, like: 'andika' },
  { id: 'tiktok', label: 'TikTok Sans', family: 'TikTok Sans ExtraBold', file: 'TikTokSans-ExtraBold.ttf', weight: 800, ascent: 1.118, descent: 0.242, size: 1.05, like: 'montserrat' },
  { id: 'poppins', label: 'Poppins', family: 'Poppins', file: 'Poppins-Bold.ttf', weight: 700, ascent: 1.135, descent: 0.627, size: 1, like: 'montserrat' },
  { id: 'roboto', label: 'Roboto', family: 'Roboto Bold', file: 'Roboto-Bold.ttf', weight: 700, ascent: 0.95, descent: 0.25, size: 1.05, like: 'andika' },
  { id: 'lato', label: 'Lato', family: 'Lato Black', file: 'Lato-Black.ttf', weight: 900, ascent: 1.117, descent: 0.2995, size: 1.05, like: 'montserrat' },
  { id: 'anton', label: 'Anton', family: 'Anton', file: 'Anton-Regular.ttf', weight: 400, ascent: 2876 / 2048, descent: 674 / 2048, size: 1.1, like: 'fira' },
  { id: 'bebas', label: 'Bebas Neue', family: 'Bebas Neue', file: 'BebasNeue-Regular.ttf', weight: 400, ascent: 0.95, descent: 0.35, size: 1.3, like: 'anton' },
  { id: 'oswald', label: 'Oswald', family: 'Oswald SemiBold', file: 'Oswald-SemiBold.ttf', weight: 600, ascent: 1.325, descent: 0.377, size: 1.1, like: 'fira' },
  { id: 'fira', label: 'Fira Condensed', family: 'Fira Sans Condensed ExtraBold', file: 'FiraSansCondensed-ExtraBold.ttf', weight: 800, ascent: 0.935, descent: 0.265, size: 1.15, like: 'anton' },
  { id: 'unbounded', label: 'Unbounded', family: 'Unbounded ExtraBold', file: 'Unbounded-ExtraBold.ttf', weight: 800, ascent: 1.262, descent: 0.286, size: 0.85, like: 'montserrat' },
  { id: 'bangers', label: 'Bangers', family: 'Bangers', file: 'Bangers-Regular.ttf', weight: 400, ascent: 1.401, descent: 0.356, size: 1.2, like: 'agbalumo' },
  { id: 'agbalumo', label: 'Agbalumo', family: 'Agbalumo', file: 'Agbalumo-Regular.ttf', weight: 400, ascent: 1.2, descent: 0.6, size: 1.1, like: 'andika' },
  // In Pacifico and Playpen the rule that changes letters by their neighbours (calt) is switched off, because spaced and bent text is drawn letter by letter.
  { id: 'pacifico', label: 'Pacifico', family: 'Pacifico', file: 'Pacifico-Regular.ttf', weight: 400, ascent: 1.478, descent: 0.457, size: 1.1, like: 'agbalumo' },
  { id: 'marker', label: 'Permanent Marker', family: 'Permanent Marker', file: 'PermanentMarker-Regular.ttf', weight: 400, ascent: 1.109, descent: 0.317, size: 1, like: 'playpen' },
  { id: 'playpen', label: 'Playpen', family: 'Playpen Sans Bold', file: 'PlaypenSans-Bold.ttf', weight: 700, ascent: 1.294, descent: 0.502, size: 1, like: 'andika' },
  { id: 'vibes', label: 'Great Vibes', family: 'Great Vibes', file: 'GreatVibes-Regular.ttf', weight: 400, ascent: 1.16, descent: 0.59, size: 1.4, like: 'garamond' },
  { id: 'playfair', label: 'Playfair Display', family: 'Playfair Display', file: 'PlayfairDisplay-Bold.ttf', weight: 700, ascent: 1.201, descent: 0.251, size: 1.1, like: 'serif' },
  { id: 'serif', label: 'Noto Serif', family: 'Noto Serif Display ExtraBold', file: 'NotoSerifDisplay-ExtraBold.ttf', weight: 800, ascent: 1.069, descent: 0.293, size: 1.1, like: 'andika' },
  { id: 'garamond', label: 'EB Garamond', family: 'EB Garamond Bold', file: 'EBGaramond-Bold.ttf', weight: 700, ascent: 1.047, descent: 0.39, size: 1.25, like: 'serif' },
  { id: 'mono', label: 'Noto Sans Mono', family: 'Noto Sans Mono SemiBold', file: 'NotoSansMono-SemiBold.ttf', weight: 600, ascent: 1.229, descent: 0.389, size: 0.95, like: 'andika' },
  { id: 'andika', label: 'Andika', family: 'Andika', file: 'Andika-Bold.ttf', weight: 700, ascent: 2500 / 2048, descent: 800 / 2048, size: 1, like: 'inter' },
  { id: 'distressed', label: 'Rubik Distressed', family: 'Rubik Distressed', file: 'RubikDistressed-Regular.ttf', weight: 400, ascent: 1.04, descent: 0.374, size: 1, like: 'montserrat' },
  { id: 'protest', label: 'Protest Revolution', family: 'Protest Revolution', file: 'ProtestRevolution-Regular.ttf', weight: 400, ascent: 1.254, descent: 0.303, size: 1.1, like: 'marker' },
  { id: 'rocksalt', label: 'Rock Salt', family: 'Rock Salt', file: 'RockSalt-Regular.ttf', weight: 400, ascent: 1623 / 1024, descent: 788 / 1024, size: 0.8, like: 'playpen' },
  { id: 'typewriter', label: 'Special Elite', family: 'Special Elite', file: 'SpecialElite-Regular.ttf', weight: 400, ascent: 1440 / 2048, descent: 608 / 2048, size: 1, like: 'mono' },
  { id: 'poppinsitalic', label: 'Poppins Italic', family: 'Poppins Bold Italic', file: 'Poppins-BoldItalic.ttf', weight: 700, ascent: 1.135, descent: 0.627, size: 1, like: 'poppins' },
  { id: 'dmserif', label: 'DM Serif Italic', family: 'DM Serif Display Italic', file: 'DMSerifDisplay-Italic.ttf', weight: 400, ascent: 1.036, descent: 0.335, size: 1.1, like: 'playfair' },
  { id: 'instrument', label: 'Instrument Serif Italic', family: 'Instrument Serif Italic', file: 'InstrumentSerif-Italic.ttf', weight: 400, ascent: 0.99, descent: 0.31, size: 1.25, like: 'garamond' },
  { id: 'italiana', label: 'Italiana', family: 'Italiana', file: 'Italiana-Regular.ttf', weight: 400, ascent: 0.928, descent: 0.25, size: 1.25, like: 'garamond' },
  { id: 'bodoni', label: 'Bodoni Moda', family: 'Bodoni Moda Medium', file: 'BodoniModa-Medium.ttf', weight: 500, ascent: 1.125, descent: 0.4, size: 1.15, like: 'playfair' },
  { id: 'cormorant', label: 'Cormorant', family: 'Cormorant SemiBold', file: 'Cormorant-SemiBold.ttf', weight: 600, ascent: 1.097, descent: 0.283, size: 1.35, like: 'garamond' },
  { id: 'allura', label: 'Allura', family: 'Allura', file: 'Allura-Regular.ttf', weight: 400, ascent: 1.105, descent: 0.615, size: 1.45, like: 'vibes' },
  { id: 'delafield', label: 'Mrs Saint Delafield', family: 'Mrs Saint Delafield', file: 'MrsSaintDelafield-Regular.ttf', weight: 400, ascent: 0.906, descent: 0.619, size: 1.7, like: 'vibes' },
  { id: 'shoulders', label: 'Big Shoulders', family: 'Big Shoulders ExtraBold', file: 'BigShoulders-ExtraBold.ttf', weight: 800, ascent: 1.307, descent: 0.365, size: 1.2, like: 'fira' },
] as const;
/** Draws emoji inside other text, so it is not in the list to choose from. Made by `scripts/make-emoji-font.py`. */
export const EMOJI_FONT = { id: 'emoji', label: 'Emoji', family: 'ClipAide Emoji', file: 'ClipAideEmoji-Regular.ttf', weight: 400, ascent: 475 / 512, descent: 125 / 512, size: 0.85, like: 'andika' } as const;
/** A font file of the user, checked by `own-font.ts`. */
export interface OwnFont {
  id: string;
  label: string;
  family: string;
  /** Where the exporter finds it. */
  file: string;
  weight: 400;
  ascent: number;
  descent: number;
  size: number;
  like: 'montserrat';
  /** Whether its letters can be cut out of a box. */
  outlines: boolean;
  /** Packed like `font-coverage.ts`. */
  characters: string;
}
export type TextFont = (typeof TEXT_FONTS)[number] | typeof EMOJI_FONT | OwnFont;

let own: readonly OwnFont[] = [];
/** Every process that draws or measures text is told the fonts of the user once. An unknown font is drawn as the usual one. */
export const setOwnFonts = (fonts: readonly OwnFont[]): void => void (own = fonts);
export const ownFonts = (): readonly OwnFont[] => own;
/** A font of the app or of the user. */
export const fontById = (id: string | undefined): TextFont | undefined => TEXT_FONTS.find((font) => font.id === id) ?? own.find((font) => font.id === id);
