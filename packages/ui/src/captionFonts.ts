/** The caption fonts of `frame-layout`, for a page or a worker. FFmpeg reads the same files. */
const FONTS = [
  { family: 'Montserrat Black', weight: '900', url: () => new URL('../../media-local/fonts/Montserrat-Black.ttf', import.meta.url).href },
  { family: 'Inter', weight: '400', url: () => new URL('../../media-local/fonts/Inter-Regular.ttf', import.meta.url).href },
];

const loading = new WeakMap<FontFaceSet, Promise<void>>();

/** Text must be measured with the real font, or lines break in other places. Loads once for each page or worker. */
export function loadCaptionFonts(fonts: FontFaceSet): Promise<void> {
  let ready = loading.get(fonts);
  if (!ready) {
    ready = Promise.all(
      FONTS.map(async ({ family, weight, url }) => {
        fonts.add(await new FontFace(family, `url("${url()}")`, { weight }).load());
      }),
    ).then(() => undefined);
    // A failed download may be tried again.
    ready.catch(() => loading.delete(fonts));
    loading.set(fonts, ready);
  }
  return ready;
}
