import type { Face } from './faces';
import { type FrameSize, fillScale } from './frame-layout';

/** A part of the picture, in its own pixels. */
export interface Region {
  x: number;
  y: number;
  size: number;
}

const middle = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));

/** Square parts that cover the picture, each `size` on a side and overlapping by at least a third. */
function squares({ width, height }: FrameSize, size: number): Region[] {
  const places = (length: number) => {
    const count = length <= size ? 1 : Math.ceil((length - size) / (size * (2 / 3))) + 1;
    return Array.from({ length: count }, (_, i) => (count === 1 ? (length - size) / 2 : (i * (length - size)) / (count - 1)));
  };
  return places(height).flatMap((y) => places(width).map((x) => ({ x, y, size })));
}

type Look = (region: Region) => Promise<Face[]>;

/** The faces in these parts, each one once, as shares of the picture. */
async function searchParts(look: Look, picture: FrameSize, regions: Region[]): Promise<Face[]> {
  const kept: Face[] = [];
  const answers = await Promise.all(regions.map(look));
  for (const [i, region] of regions.entries()) {
    for (const found of answers[i]!) {
      const face: Face = {
        x: (region.x + found.x * region.size) / picture.width,
        y: (region.y + found.y * region.size) / picture.height,
        width: (found.width * region.size) / picture.width,
        height: (found.height * region.size) / picture.height,
        sure: found.sure,
      };
      const same = kept.findIndex((other) => Math.abs(other.x - face.x) < (other.width + face.width) / 3 && Math.abs(other.y - face.y) < (other.height + face.height) / 3);
      if (same < 0) kept.push(face);
      else if (kept[same]!.sure < face.sure) kept[same] = face;
    }
  }
  return kept;
}

/** The part around a face, large enough for where it can be in the next picture. */
function around(face: Face, picture: FrameSize): Region {
  const short = Math.min(picture.width, picture.height);
  const size = middle(face.height * picture.height * 4, short / 3, short);
  return { x: face.x * picture.width - size / 2, y: face.y * picture.height - size / 2, size };
}

/**
 * Finds the faces in one picture. The model sees only faces that are large in what it is shown, so it is shown parts:
 * first where the face was, then the whole height, and with `deep` also parts half as large, for people further away.
 */
export async function searchFaces(look: Look, picture: FrameSize, last: Face | null, deep: boolean): Promise<Face[]> {
  const short = Math.min(picture.width, picture.height);
  if (last) {
    const near = await searchParts(look, picture, [around(last, picture)]);
    if (near.length > 0) return near;
  }
  const large = await searchParts(look, picture, squares(picture, short));
  return large.length > 0 || !deep ? large : searchParts(look, picture, squares(picture, short / 2));
}

/** Every face in one picture, for covering them: around the ones that were there before, and for `whole` and `deep` also everywhere, the latter for small faces. */
export function searchEveryFace(look: Look, picture: FrameSize, last: readonly Face[], whole: boolean, deep: boolean): Promise<Face[]> {
  const short = Math.min(picture.width, picture.height);
  return searchParts(look, picture, [...last.map((face) => around(face, picture)), ...(whole || deep ? squares(picture, short) : []), ...(deep ? squares(picture, short / 2) : [])]);
}

export interface FaceMoment {
  /** Since the start of the clip, on the timeline. */
  at: number;
  face: Face;
}

/** Which part of the picture the frame shows. The same three numbers as the saved zoom of a clip. */
export interface Framing {
  scale: number;
  x: number;
  y: number;
}

/** The face to keep in the frame: the one followed so far, or the largest at the start. */
export function pickFace(faces: readonly Face[], last: Face | null): Face | null {
  const score = (face: Face) => (last ? -Math.hypot(face.x - last.x, face.y - last.y) : face.width * face.height);
  return faces.reduce<Face | null>((best, face) => (best && score(best) >= score(face) ? best : face), null);
}

/** The face stands a little above the middle, where people expect it. */
const FACE_HEIGHT = 0.42;
/** How far the face may drift, as a share of what is shown, before the frame moves along. */
const CALM = 0.09;
const MOST_KEYS = 40;

/**
 * Where the frame should be, moment by moment. One entry means that it can stay still for the whole clip. A frame that
 * follows every small movement looks nervous, so it rests until the face has really moved.
 */
export function followFace(moments: readonly FaceMoment[], source: FrameSize, frame: FrameSize, zoom = 1): { at: number; framing: Framing }[] {
  const scale = Math.max(fillScale(source, frame), Math.min(4, zoom));
  const shown = 1 / scale;
  const fit = Math.min(frame.width / source.width, frame.height / source.height);
  const place = (share: number, sourceSize: number, frameSize: number, wanted: number) => {
    const size = (sourceSize * fit) / frameSize;
    const edge = (1 - size) / 2;
    const low = Math.min(edge, (1 - shown) / 2);
    return middle(edge + share * size - shown * wanted, low, 1 - shown - low);
  };
  const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;
  const raw = moments.map(({ at, face }) => ({ at, x: place(face.x, source.width, frame.width, 0.5), y: place(face.y, source.height, frame.height, FACE_HEIGHT) }));
  // One wrong look must not make the frame jump.
  const path = raw.map((point, i) => {
    const near = raw.slice(Math.max(0, i - 1), i + 2);
    return near.length < 3 ? point : { at: point.at, x: median(near.map((one) => one.x)), y: median(near.map((one) => one.y)) };
  });
  const framing = (x: number, y: number): Framing => {
    const share = (left: number) => (scale <= 1 ? 0.5 : Math.round(middle(left / (1 - shown), 0, 1) * 1e4) / 1e4);
    return { scale, x: share(x), y: share(y) };
  };
  for (let calm = CALM * shown; ; calm *= 1.5) {
    const rests: { from: number; to: number; x: [number, number]; y: [number, number] }[] = [];
    for (const { at, x, y } of path) {
      const rest = rests.at(-1);
      const wide = rest && { x: [Math.min(rest.x[0], x), Math.max(rest.x[1], x)] as [number, number], y: [Math.min(rest.y[0], y), Math.max(rest.y[1], y)] as [number, number] };
      if (rest && wide && wide.x[1] - wide.x[0] <= calm * 2 && wide.y[1] - wide.y[0] <= calm * 2) Object.assign(rest, wide, { to: at });
      else rests.push({ from: at, to: at, x: [x, x], y: [y, y] });
    }
    const places = rests.map((rest) => ({ ...rest, framing: framing((rest.x[0] + rest.x[1]) / 2, (rest.y[0] + rest.y[1]) / 2) }));
    if (places.length === 1) return [{ at: 0, framing: places[0]!.framing }];
    const keys = places.flatMap(({ from, to, framing }) => (to > from ? [{ at: from, framing }, { at: to, framing }] : [{ at: from, framing }]));
    if (keys.length <= MOST_KEYS) return keys;
  }
}

/** The best single place, for a clip whose frame cannot move. */
export function restOnFace(moments: readonly FaceMoment[], source: FrameSize, frame: FrameSize, zoom = 1): Framing {
  const middleOf = (key: 'x' | 'y') => {
    const list = moments.map(({ face }) => face[key]).sort((a, b) => a - b);
    return list[Math.floor(list.length / 2)]!;
  };
  const face = { ...moments[0]!.face, x: middleOf('x'), y: middleOf('y') };
  return followFace([{ at: 0, face }], source, frame, zoom)[0]!.framing;
}
