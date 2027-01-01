/** Draws public/img/share.jpg, the picture shown when someone shares a link. Run it again after changing the name or the film. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const files = join(import.meta.dirname, '../public');
const data = (path, type) => `data:${type};base64,${readFileSync(join(files, path)).toString('base64')}`;
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>
  @font-face { font-family: Archivo; src: url(${data('fonts/archivo.woff2', 'font/woff2')}); font-weight: 400 800; font-stretch: 100% 125% }
  body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #f5c451; color: #1b1504; font-family: Archivo }
  p { display: flex; align-items: center; gap: 14px; margin: 44px 64px 0; font-size: 30px; font-weight: 700; font-stretch: 112% }
  p img { width: 44px }
  h1 { margin: 44px 64px 34px; font-size: 74px; line-height: .98; letter-spacing: -.035em; font-weight: 750; font-stretch: 116% }
  b { position: absolute; left: 64px; bottom: 76px; z-index: 1; width: 560px; padding: 24px 28px; border-radius: 14px; background: #fff; font-size: 34px; font-weight: 600; box-shadow: 0 12px 30px rgb(27 21 4 / .22) }
  .shot { position: absolute; right: 84px; top: 46px; width: 318px; border: 7px solid #161617; border-radius: 34px }
</style><p><img src="${data('favicon.svg', 'image/svg+xml')}">ClipAide</p><h1>Type three words.<br>Get a first cut.</h1><b>make this good</b><img class="shot" src="${data('film/cut.webp', 'image/webp')}">`);
await page.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((image) => image.decode()));
});
await page.screenshot({ path: join(files, 'img/share.jpg'), type: 'jpeg', quality: 86 });
await browser.close();
