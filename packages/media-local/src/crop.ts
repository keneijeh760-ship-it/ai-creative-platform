/** What is cut off each side of the source picture, as shares of it. */
export interface Crop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/** What shows around a clip that does not fill the frame. */
export type Background = { color: string } | { assetId: string };

/** The picture around a clip, when it is a file of the project. */
export const backgroundFile = (effects: { background?: Background | null; layout?: unknown } | null | undefined): string | undefined =>
  effects?.background && 'assetId' in effects.background && !effects.layout ? effects.background.assetId : undefined;

interface Size {
  width: number;
  height: number;
}
/** Shares of a picture. */
export interface Part extends Size {
  x: number;
  y: number;
}

/** At least this much of a picture stays. */
export const LEAST_LEFT = 0.05;
const WHOLE: Part = { x: 0, y: 0, width: 1, height: 1 };

const along = (size: number, before: number, after: number): [number, number] => {
  const even = (value: number) => 2 * Math.round(value / 2);
  const most = 2 * Math.floor(size / 2);
  const start = Math.max(0, Math.min(even(before * size), most - 2));
  return [start, Math.max(2, Math.min(even((1 - after) * size), most) - start)];
};

/** The pixels that stay. Even numbers, because video keeps its colours in steps of two pixels. */
export function cropBox({ width, height }: Size, crop: Crop | null | undefined): Part {
  if (!crop) return { x: 0, y: 0, width, height };
  const [x, wide] = along(width, crop.left, crop.right);
  const [y, high] = along(height, crop.top, crop.bottom);
  return { x, y, width: wide, height: high };
}

/** The same as shares, for a picture that is drawn at another size. */
export function cropPart(size: Size, crop: Crop | null | undefined): Part {
  if (!crop || !size.width || !size.height) return WHOLE;
  const { x, y, width, height } = cropBox(size, crop);
  return { x: x / size.width, y: y / size.height, width: width / size.width, height: height / size.height };
}

export const isCropped = (crop: Crop | null | undefined): crop is Crop => Boolean(crop && (crop.left > 0 || crop.top > 0 || crop.right > 0 || crop.bottom > 0));

/** The largest part in the middle of what is kept now that has this shape. The shape is width divided by height. */
export function cropToShape(size: Size, shape: number, middle = { x: 0.5, y: 0.5 }): Crop {
  const own = size.width / size.height;
  const [width, height] = shape < own ? [shape / own, 1] : [1, own / shape];
  const place = (share: number, at: number) => Math.max(0, Math.min(1 - share, at - share / 2));
  const [left, top] = [place(width, middle.x), place(height, middle.y)];
  const tidy = (value: number) => Math.max(0, Math.round(value * 1e4) / 1e4);
  return { left: tidy(left), top: tidy(top), right: tidy(1 - width - left), bottom: tidy(1 - height - top) };
}

/** Moves sides of a crop by shares of the picture. All four at once move the crop itself, which then keeps its size. */
export function dragCrop(crop: Crop, sides: readonly (keyof Crop)[], dx: number, dy: number): Crop {
  const limit = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));
  if (sides.length === 4) {
    const x = limit(dx, -crop.left, crop.right);
    const y = limit(dy, -crop.top, crop.bottom);
    return { left: crop.left + x, right: crop.right - x, top: crop.top + y, bottom: crop.bottom - y };
  }
  const next = { ...crop };
  if (sides.includes('left')) next.left = limit(crop.left + dx, 0, 1 - LEAST_LEFT - crop.right);
  if (sides.includes('right')) next.right = limit(crop.right - dx, 0, 1 - LEAST_LEFT - crop.left);
  if (sides.includes('top')) next.top = limit(crop.top + dy, 0, 1 - LEAST_LEFT - crop.bottom);
  if (sides.includes('bottom')) next.bottom = limit(crop.bottom - dy, 0, 1 - LEAST_LEFT - crop.top);
  return next;
}
