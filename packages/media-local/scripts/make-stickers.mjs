// Draws the stickers that ship with the app, from our own shapes. Needs Edge, through the Playwright of apps/web:
// node packages/media-local/scripts/make-stickers.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { STICKERS } from '../src/stickers.ts';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const { chromium } = createRequire(here('../../../apps/web/package.json'))('@playwright/test');
const font = (name) => readFileSync(here(`../fonts/${name}`)).toString('base64');

const RED = '#ff4d4d';
const YELLOW = '#ffd83d';
const GREEN = '#2fcf7f';
const BLUE = '#3d8bff';
const PINK = '#ff5fa8';
const INK = '#17171c';

/** A white rim and a dark line keep a sticker visible on any picture. */
const cut = (shape, fill, extra = '') =>
  [['#fff', 46], [INK, 22]].map(([color, width]) => shape(`fill="${color}" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`)).join('') + shape(`fill="${fill}"`) + extra;
const path = (d) => (style) => `<path d="${d}" ${style}/>`;
/** A line with a rim, for things that are drawn and not filled. */
const line = (d, color, width) =>
  [['#fff', width + 34], [INK, width + 14], [color, width]].map(([stroke, w]) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
const points = (count, outer, inner, turn = 0) =>
  `M${Array.from({ length: count * 2 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI * i) / count - Math.PI / 2 + turn;
    return `${(256 + r * Math.cos(a)).toFixed(1)} ${(256 + r * Math.sin(a)).toFixed(1)}`;
  }).join('L')}Z`;
const words = (text, size, color = '#fff', x = 256) =>
  `<text x="${x}" y="256" font-family="Sticker" font-size="${size}" fill="${color}" text-anchor="middle" dominant-baseline="central">${text}</text>`;
const badge = (shape, fill, text, size, color, x) => cut(shape, fill, words(text, size, color, x));
const pill = (style) => `<rect x="50" y="156" width="412" height="200" rx="100" ${style}/>`;
const tag = path('M60 170H350L452 256L350 342H60Z');
const disc = (style) => `<circle cx="256" cy="256" r="190" ${style}/>`;
const bubble = 'M110 80H402Q450 80 450 128V290Q450 338 402 338H250L160 430V338H110Q62 338 62 290V128Q62 80 110 80Z';

const DRAWN = {
  arrow: cut(path('M60 206H270V110L450 256L270 402V306H60Z'), RED),
  arrow_down: cut(path('M206 60H306V270H402L256 450L110 270H206Z'), YELLOW),
  arrow_curved: line('M90 380C90 200 210 130 380 170M300 90L390 172L300 262', RED, 34),
  ring: line('M250 96C120 96 60 180 66 262C74 370 170 424 276 416C390 408 452 330 444 240C436 150 350 84 210 104', RED, 24),
  underline: line('M50 230C180 200 330 196 462 214C330 232 210 252 130 290C240 268 330 264 410 274', YELLOW, 24),
  highlight: `<path d="M40 190L468 170L474 330L46 346Z" fill="${YELLOW}" opacity="0.55"/>`,
  tick: cut(path('M70 268L134 204L212 282L384 104L446 166L212 408Z'), GREEN),
  cross: cut(path('M150 88L256 194L362 88L424 150L318 256L424 362L362 424L256 318L150 424L88 362L194 256L88 150Z'), RED),
  star: cut(path(points(5, 200, 92)), YELLOW),
  heart: cut(path('M256 430C80 310 60 210 86 150C116 84 210 76 256 156C302 76 396 84 426 150C452 210 432 310 256 430Z'), PINK),
  sparkle: cut(path('M256 60Q276 236 452 256Q276 276 256 452Q236 276 60 256Q236 236 256 60Z'), YELLOW),
  bolt: cut(path('M300 50L110 290H236L196 462L402 206H272Z'), YELLOW),
  pin: cut(path('M256 460C160 330 110 270 110 196A146 146 0 0 1 402 196C402 270 352 330 256 460Z'), RED, '<circle cx="256" cy="196" r="58" fill="#fff"/>'),
  bubble: cut(path(bubble), '#fff'),
  dots: cut(path(bubble), BLUE, [160, 256, 352].map((x) => `<circle cx="${x}" cy="209" r="30" fill="#fff"/>`).join('')),
  question: badge(disc, BLUE, '?', 300),
  exclamation: badge(disc, RED, '!', 300),
  one: badge(disc, INK, '1', 260),
  two: badge(disc, INK, '2', 260),
  three: badge(disc, INK, '3', 260),
  burst: cut(path(points(14, 200, 160)), RED),
  new: badge(path(points(14, 200, 160)), RED, 'NEW', 112),
  sale: badge(tag, RED, 'SALE', 112, '#fff', 226),
  wow: badge(path(points(12, 206, 150, 0.1)), YELLOW, 'WOW', 84, INK),
  yes: badge(pill, GREEN, 'YES', 140),
  no: badge(pill, RED, 'NO', 140),
  tip: badge(pill, BLUE, 'TIP', 140),
};

mkdirSync(here('../stickers'), { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
for (const { id } of STICKERS) {
  await page.setContent(
    `<style>@font-face{font-family:Sticker;src:url(data:font/ttf;base64,${font('Montserrat-Black.ttf')})}body{margin:0}</style><svg width="512" height="512" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">${DRAWN[id]}</svg>`,
  );
  await page.evaluate(() => document.fonts.load('20px Sticker').then(() => document.fonts.ready));
  await page.screenshot({ path: here(`../stickers/${id}.png`), omitBackground: true });
}
await browser.close();
