import { ownFonts } from '../../media-local/src/text-fonts';

/** The fonts of `frame-layout`, for a page or a worker. FFmpeg reads the same files. Written out, so the build finds each file. */
const FONTS = [
  { family: 'Montserrat Black', weight: '900', url: () => new URL('../../media-local/fonts/Montserrat-Black.ttf', import.meta.url).href },
  { family: 'Inter', weight: '400', url: () => new URL('../../media-local/fonts/Inter-Regular.ttf', import.meta.url).href },
  { family: 'TikTok Sans ExtraBold', weight: '800', url: () => new URL('../../media-local/fonts/TikTokSans-ExtraBold.ttf', import.meta.url).href },
  { family: 'Poppins', weight: '700', url: () => new URL('../../media-local/fonts/Poppins-Bold.ttf', import.meta.url).href },
  { family: 'Roboto Bold', weight: '700', url: () => new URL('../../media-local/fonts/Roboto-Bold.ttf', import.meta.url).href },
  { family: 'Lato Black', weight: '900', url: () => new URL('../../media-local/fonts/Lato-Black.ttf', import.meta.url).href },
  { family: 'Anton', weight: '400', url: () => new URL('../../media-local/fonts/Anton-Regular.ttf', import.meta.url).href },
  { family: 'Bebas Neue', weight: '400', url: () => new URL('../../media-local/fonts/BebasNeue-Regular.ttf', import.meta.url).href },
  { family: 'Oswald SemiBold', weight: '600', url: () => new URL('../../media-local/fonts/Oswald-SemiBold.ttf', import.meta.url).href },
  { family: 'Fira Sans Condensed ExtraBold', weight: '800', url: () => new URL('../../media-local/fonts/FiraSansCondensed-ExtraBold.ttf', import.meta.url).href },
  { family: 'Unbounded ExtraBold', weight: '800', url: () => new URL('../../media-local/fonts/Unbounded-ExtraBold.ttf', import.meta.url).href },
  { family: 'Bangers', weight: '400', url: () => new URL('../../media-local/fonts/Bangers-Regular.ttf', import.meta.url).href },
  { family: 'Agbalumo', weight: '400', url: () => new URL('../../media-local/fonts/Agbalumo-Regular.ttf', import.meta.url).href },
  { family: 'Pacifico', weight: '400', url: () => new URL('../../media-local/fonts/Pacifico-Regular.ttf', import.meta.url).href },
  { family: 'Permanent Marker', weight: '400', url: () => new URL('../../media-local/fonts/PermanentMarker-Regular.ttf', import.meta.url).href },
  { family: 'Playpen Sans Bold', weight: '700', url: () => new URL('../../media-local/fonts/PlaypenSans-Bold.ttf', import.meta.url).href },
  { family: 'Great Vibes', weight: '400', url: () => new URL('../../media-local/fonts/GreatVibes-Regular.ttf', import.meta.url).href },
  { family: 'Playfair Display', weight: '700', url: () => new URL('../../media-local/fonts/PlayfairDisplay-Bold.ttf', import.meta.url).href },
  { family: 'Noto Serif Display ExtraBold', weight: '800', url: () => new URL('../../media-local/fonts/NotoSerifDisplay-ExtraBold.ttf', import.meta.url).href },
  { family: 'EB Garamond Bold', weight: '700', url: () => new URL('../../media-local/fonts/EBGaramond-Bold.ttf', import.meta.url).href },
  { family: 'Noto Sans Mono SemiBold', weight: '600', url: () => new URL('../../media-local/fonts/NotoSansMono-SemiBold.ttf', import.meta.url).href },
  { family: 'Andika', weight: '700', url: () => new URL('../../media-local/fonts/Andika-Bold.ttf', import.meta.url).href },
  { family: 'Rubik Distressed', weight: '400', url: () => new URL('../../media-local/fonts/RubikDistressed-Regular.ttf', import.meta.url).href },
  { family: 'Protest Revolution', weight: '400', url: () => new URL('../../media-local/fonts/ProtestRevolution-Regular.ttf', import.meta.url).href },
  { family: 'Rock Salt', weight: '400', url: () => new URL('../../media-local/fonts/RockSalt-Regular.ttf', import.meta.url).href },
  { family: 'Special Elite', weight: '400', url: () => new URL('../../media-local/fonts/SpecialElite-Regular.ttf', import.meta.url).href },
  { family: 'Poppins Bold Italic', weight: '700', url: () => new URL('../../media-local/fonts/Poppins-BoldItalic.ttf', import.meta.url).href },
  { family: 'DM Serif Display Italic', weight: '400', url: () => new URL('../../media-local/fonts/DMSerifDisplay-Italic.ttf', import.meta.url).href },
  { family: 'Instrument Serif Italic', weight: '400', url: () => new URL('../../media-local/fonts/InstrumentSerif-Italic.ttf', import.meta.url).href },
  { family: 'Italiana', weight: '400', url: () => new URL('../../media-local/fonts/Italiana-Regular.ttf', import.meta.url).href },
  { family: 'Bodoni Moda Medium', weight: '500', url: () => new URL('../../media-local/fonts/BodoniModa-Medium.ttf', import.meta.url).href },
  { family: 'Cormorant SemiBold', weight: '600', url: () => new URL('../../media-local/fonts/Cormorant-SemiBold.ttf', import.meta.url).href },
  { family: 'Allura', weight: '400', url: () => new URL('../../media-local/fonts/Allura-Regular.ttf', import.meta.url).href },
  { family: 'Mrs Saint Delafield', weight: '400', url: () => new URL('../../media-local/fonts/MrsSaintDelafield-Regular.ttf', import.meta.url).href },
  { family: 'Big Shoulders ExtraBold', weight: '800', url: () => new URL('../../media-local/fonts/BigShoulders-ExtraBold.ttf', import.meta.url).href },
  { family: 'ClipAide Emoji', weight: '400', url: () => new URL('../../media-local/fonts/ClipAideEmoji-Regular.ttf', import.meta.url).href },
];

let ownFile: ((id: string) => Promise<Uint8Array<ArrayBuffer>>) | null = null;
/** Where a page or a worker gets the font files of the user. */
export const setOwnFontFiles = (read: typeof ownFile): void => void (ownFile = read);
export const ownFontFile = (id: string): Promise<Uint8Array<ArrayBuffer>> => (ownFile ? ownFile(id) : Promise.reject(new Error('This font is not here.')));

const loading = new WeakMap<FontFaceSet, Map<string, Promise<void>>>();

/** Text must be measured with the real font, or lines break in other places. Each font loads once for a page or worker. */
export async function loadCaptionFonts(fonts: FontFaceSet, families: Iterable<string>): Promise<void> {
  let known = loading.get(fonts);
  if (!known) loading.set(fonts, (known = new Map()));
  const loads = known;
  await Promise.all(
    [...new Set(families)].map((wanted) => {
      const font = FONTS.find(({ family }) => family === wanted);
      const own = font ? undefined : ownFonts().find(({ family }) => family === wanted);
      if (!font && !own) return undefined;
      let ready = loads.get(wanted);
      if (!ready) {
        const face = font ? Promise.resolve(new FontFace(font.family, `url("${font.url()}")`, { weight: font.weight })) : ownFontFile(own!.id).then((data) => new FontFace(own!.family, data, { weight: '400' }));
        ready = face.then((found) => found.load()).then((found) => void fonts.add(found));
        // A failed download may be tried again.
        ready.catch(() => loads.delete(wanted));
        loads.set(wanted, ready);
      }
      return ready;
    }),
  );
}
