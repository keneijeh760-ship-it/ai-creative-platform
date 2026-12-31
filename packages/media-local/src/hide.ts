import type { Face } from './faces';

/**
 * Covers over faces or fixed areas. Pure, because the preview and both exports must cover the same points. Places are
 * shares of the picture of the source and times are seconds of the source file, so that cutting, trimming, moving or
 * another speed never uncovers anything. When in doubt, a cover is larger rather than gone.
 */
export const HIDE_STYLES = [
  { id: 'blur', label: 'Blur' },
  { id: 'blocks', label: 'Blocks' },
  { id: 'solid', label: 'Black' },
] as const;
export type HideStyle = (typeof HIDE_STYLES)[number]['id'];

/** Second of the source, then left, top, width and height. */
export type CoverKey = [at: number, x: number, y: number, width: number, height: number];
export interface Cover {
  id: string;
  /** `face` follows a face. `area` stays where it is and has one key. */
  kind: 'face' | 'area';
  keys: CoverKey[];
}
export interface Hide {
  style: HideStyle;
  /** The file the times and places are of. */
  assetId: string;
  covers: Cover[];
}
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MOST_COVER_KEYS = 2000;
export const MOST_COVERS = 40;

const boxOf = ([, x, y, width, height]: CoverKey): Box => ({ x, y, width, height });

function union(...boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, width: Math.max(...boxes.map((box) => box.x + box.width)) - x, height: Math.max(...boxes.map((box) => box.y + box.height)) - y };
}

const grown = ({ x, y, width, height }: Box, by: number): Box => ({ x: x - (width * (by - 1)) / 2, y: y - (height * (by - 1)) / 2, width: width * by, height: height * by });

function inside({ x, y, width, height }: Box): Box {
  const [left, top] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
  return { x: left, y: top, width: Math.max(0, Math.min(1, x + width) - left), height: Math.max(0, Math.min(1, y + height) - top) };
}

/** Outside the part that was searched for faces, a cover is this much larger. */
const UNSEARCHED = 1.6;

function boxAt(keys: readonly CoverKey[], at: number): Box {
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;
  if (keys.length === 1) return boxOf(first);
  if (at < first[0] - 0.05) return grown(boxOf(first), UNSEARCHED);
  if (at > last[0] + 0.05) return grown(boxOf(last), UNSEARCHED);
  let [low, high] = [0, keys.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (keys[middle]![0] <= at) low = middle;
    else high = middle;
  }
  const [a, b] = [keys[low]!, keys[high]!];
  const p = Math.min(1, Math.max(0, (at - a[0]) / (b[0] - a[0] || 1)));
  const mix = (i: 1 | 2 | 3 | 4) => a[i] + (b[i] - a[i]) * p;
  return { x: mix(1), y: mix(2), width: mix(3), height: mix(4) };
}

/**
 * What is covered at a second of the source. The clip can show another file than the one that was searched, such as a copy
 * that plays backwards. Its times say nothing about this one, so a face is then covered everywhere it ever was.
 */
export function coversAt(hide: Hide | null | undefined, assetId: string, at: number): Box[] {
  return hide ? coverBoxes(hide, assetId, at).filter((box) => box.width > 0 && box.height > 0) : [];
}

/** One for each cover, also for one that is outside the picture and has no size. */
export function coverBoxes(hide: Hide, assetId: string, at: number): Box[] {
  return hide.covers.map(({ kind, keys }) => {
    if (assetId === hide.assetId || kind === 'area') return inside(boxAt(keys, at));
    return inside(grown(union(...keys.map(boxOf)), UNSEARCHED));
  });
}

/** The picture is averaged in this many columns and rows, which is all that is left of it under a cover. */
export function coverGrid(hide: Hide, picture: { width: number; height: number }): { columns: number; rows: number } {
  const sides = hide.covers.flatMap(({ keys }) => keys.map((key) => Math.min(key[3] * picture.width, key[4] * picture.height)));
  // Five averages over the largest face are too few to know somebody by.
  const cell = Math.max(8, Math.max(0, ...sides) / 5);
  return { columns: Math.max(1, Math.round(picture.width / cell)), rows: Math.max(1, Math.round(picture.height / cell)) };
}

/** In whole pixels, outwards to even ones, which is where the colours of a video lie. */
export function coverPixels(box: Box, { width, height }: { width: number; height: number }): Box {
  const x = Math.max(0, Math.floor((box.x * width) / 2) * 2);
  const y = Math.max(0, Math.floor((box.y * height) / 2) * 2);
  return { x, y, width: Math.min(width, Math.ceil(((box.x + box.width) * width) / 2) * 2) - x, height: Math.min(height, Math.ceil(((box.y + box.height) * height) / 2) * 2) - y };
}

/** Second of the source that a clip shows. A still picture has only one moment. */
export const hideSecond = (still: boolean, inPoint: number, seconds: number, speed: number) => (still ? 0 : inPoint + seconds * speed);

export interface FaceLook {
  /** Second of the source. */
  at: number;
  faces: Face[];
}

/** What the finder returns goes from the brows to the chin. The cover also takes the hair, the ears and quick movements. */
function wide(face: Face): Box {
  const [width, height] = [face.width * 1.7, face.height * 2];
  return { x: face.x - width / 2, y: face.y - height * 0.56, width, height };
}

/** Larger than this many face sizes in one step is another face. */
const REACH = 1.5;
const LOST = 1.3;
const LOST_LONG = 1.7;
const EPSILON = 0.001;
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** The same movement with fewer keys. Each cover that is left out lies within the line between its neighbours, give or take `slack`. */
function simpler(keys: CoverKey[], slack: number): CoverKey[] {
  if (keys.length < 3) return keys;
  const [first, last] = [keys[0]!, keys[keys.length - 1]!];
  let worst = 0;
  let at = 0;
  for (let i = 1; i < keys.length - 1; i++) {
    const key = keys[i]!;
    const line = boxAt([first, last], key[0]);
    const off = Math.max(line.x - key[1], line.y - key[2], key[1] + key[3] - line.x - line.width, key[2] + key[4] - line.y - line.height, (line.width - key[3]) / 3, (line.height - key[4]) / 3);
    if (off > worst) [worst, at] = [off, i];
  }
  return worst <= slack ? [first, last] : [...simpler(keys.slice(0, at + 1), slack).slice(0, -1), ...simpler(keys.slice(at), slack)];
}

/**
 * Follows every face through the pictures that were looked at. A face that is lost stays covered, larger, over the whole way
 * to where it is found again, and to both ends of the searched part.
 */
export function followCovers(looks: readonly FaceLook[], createId: () => string): Cover[] {
  if (looks.length === 0) return [];
  const tracks: { found: { look: number; face: Face }[] }[] = [];
  looks.forEach(({ faces }, look) => {
    const free = new Set(faces);
    const pairs = tracks
      .flatMap((track) => faces.map((face) => ({ track, face, last: track.found.at(-1)! })))
      .map((pair) => ({ ...pair, away: Math.hypot((pair.face.x - pair.last.face.x) / pair.last.face.width, (pair.face.y - pair.last.face.y) / pair.last.face.height) }))
      .sort((a, b) => a.away - b.away);
    const taken = new Set<object>();
    const take = (near: boolean) => {
      for (const { track, face, last, away } of pairs) {
        if (taken.has(track) || !free.has(face)) continue;
        // One that was lost can come back anywhere.
        if (near ? away > REACH : last.look === look - 1) continue;
        track.found.push({ look, face });
        taken.add(track);
        free.delete(face);
      }
    };
    take(true);
    take(false);
    for (const face of free) tracks.push({ found: [{ look, face }] });
  });

  const [start, end] = [looks[0]!.at, looks[looks.length - 1]!.at];
  return tracks
    .sort((a, b) => b.found.length - a.found.length)
    .map(({ found }) => {
      const key = (at: number, box: Box): CoverKey => [round(at), round(box.x), round(box.y), round(box.width), round(box.height)];
      const keys: CoverKey[] = [];
      const first = found[0]!;
      const last = found[found.length - 1]!;
      if (first.look > 0) {
        const held = grown(wide(first.face), LOST_LONG);
        keys.push(key(start, held), key(looks[first.look]!.at - EPSILON, held));
      }
      found.forEach(({ look, face }, i) => {
        const [before, after] = [found[i - 1], found[i + 1]];
        // Over this face and its neighbours, so that a movement between two looks stays covered whatever way it went.
        const near = [before, after].flatMap((other) => (other && Math.abs(other.look - look) === 1 ? [wide(other.face)] : []));
        keys.push(key(looks[look]!.at, union(wide(face), ...near)));
        if (after && after.look > look + 1) {
          const gap = grown(union(wide(face), wide(after.face)), LOST);
          keys.push(key(looks[look]!.at + EPSILON, gap), key(looks[after.look]!.at - EPSILON, gap));
        }
      });
      if (last.look < looks.length - 1) {
        const held = grown(wide(last.face), LOST_LONG);
        keys.push(key(looks[last.look]!.at + EPSILON, held), key(end, held));
      }
      let slack = 0.004;
      let less = simpler(keys, slack);
      while (less.length > MOST_COVER_KEYS) less = simpler(keys, (slack *= 1.6));
      // What the shorter list may leave out is added on every side.
      return { id: createId(), kind: 'face' as const, keys: less.map(([at, x, y, width, height]): CoverKey => [at, round(x - slack), round(y - slack), round(width + 2 * slack), round(height + 2 * slack)]) };
    });
}

/** Whether a clip shows a part of the file where nobody looked for faces, or another file. */
export function needsNewSearch(hide: Hide | null | undefined, assetId: string, from: number, to: number): boolean {
  return (hide?.covers ?? []).some(({ kind, keys }) => kind === 'face' && (assetId !== hide!.assetId || (keys.length > 1 && (from < keys[0]![0] - 0.05 || to > keys[keys.length - 1]![0] + 0.15))));
}
