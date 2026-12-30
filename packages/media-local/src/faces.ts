import { readPictureModel } from './tflite';

/** Middle and size of a face, as shares of the picture. */
export interface Face {
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0 to 1. */
  sure: number;
}

/** The model looks at a square picture of this many pixels on a side. */
export const FACE_PICTURE = 128;
const SURE = 0.6;
const SAME_FACE = 0.3;

/** Where the model expects faces: two in every cell of a 16 by 16 grid, then six in every cell of an 8 by 8 one. */
const ANCHORS = [
  { cells: 16, each: 2 },
  { cells: 8, each: 6 },
].flatMap(({ cells, each }) => Array.from({ length: cells * cells * each }, (_, i) => {
  const cell = Math.floor(i / each);
  return { x: ((cell % cells) + 0.5) / cells, y: (Math.floor(cell / cells) + 0.5) / cells };
}));

/** Where a picture of this shape lands inside the square, as shares of the square. */
export function faceInset(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const long = Math.max(width, height);
  return { x: (1 - width / long) / 2, y: (1 - height / long) / 2, width: width / long, height: height / long };
}

function overlap(a: Face, b: Face): number {
  const side = (one: number, oneSize: number, two: number, twoSize: number) =>
    Math.max(0, Math.min(one + oneSize / 2, two + twoSize / 2) - Math.max(one - oneSize / 2, two - twoSize / 2));
  const shared = side(a.x, a.width, b.x, b.width) * side(a.y, a.height, b.y, b.height);
  return shared / (a.width * a.height + b.width * b.height - shared);
}

export interface FaceFinder {
  /** `pixels` is the square picture in RGBA, with the picture in the middle as `faceInset` says and black around it. */
  find(pixels: ArrayLike<number>, picture: { width: number; height: number }): Face[];
}

/** Finds faces that look towards the camera. It cannot tell who somebody is. */
export function faceFinder(file: ArrayBuffer): FaceFinder {
  const model = readPictureModel(file);
  return {
    find(pixels, picture) {
      const input = new Float32Array(FACE_PICTURE * FACE_PICTURE * 3);
      for (let i = 0, p = 0; i < input.length; i += 3, p += 4) for (let c = 0; c < 3; c++) input[i + c] = pixels[p + c]! / 127.5 - 1;
      const outputs = model.run(input);
      const scores = outputs.find((list) => list.length === ANCHORS.length);
      const boxes = outputs.find((list) => list.length === ANCHORS.length * 16);
      if (!scores || !boxes) throw new Error('This is not the face model the app was made for.');
      const inset = faceInset(picture.width, picture.height);
      const found: Face[] = [];
      ANCHORS.forEach((anchor, i) => {
        const sure = 1 / (1 + Math.exp(-scores[i]!));
        if (sure < SURE) return;
        const [x, y, width, height] = [0, 1, 2, 3].map((n) => boxes[i * 16 + n]! / FACE_PICTURE) as [number, number, number, number];
        found.push({ x: (anchor.x + x - inset.x) / inset.width, y: (anchor.y + y - inset.y) / inset.height, width: width / inset.width, height: height / inset.height, sure });
      });
      const kept: Face[] = [];
      for (const face of found.sort((a, b) => b.sure - a.sure)) if (kept.every((other) => overlap(face, other) < SAME_FACE)) kept.push(face);
      return kept;
    },
  };
}
