import type { ClipCrop, ClipLayout, LocalTimelineEditAction, RationalTime } from '@acp/contracts';
import { cropBox, cropToShape, isCropped } from '../../../media-local/src/crop';

export const MOST_IN_GRID = 4;
const GAP = 0.02;

/** Rows of a grid, as how many pictures each has. */
function rowsFor(count: number, ratio: number): number[] {
  if (count === 4) return [2, 2];
  if (ratio > 1.2) return [count];
  if (ratio < 0.7 || count === 2) return Array<number>(count).fill(1);
  return [1, 2];
}

/** Places for 2 to 4 pictures next to each other. Each fills its part of the frame, and what sticks out is cut off evenly. */
export function gridLayouts(sizes: readonly { width: number; height: number }[], frame: { width: number; height: number }): { layout: ClipLayout; crop?: ClipCrop }[] {
  const rows = rowsFor(sizes.length, frame.width / frame.height);
  const gap = GAP * Math.min(frame.width, frame.height);
  let next = 0;
  return rows.flatMap((columns, row) =>
    Array.from({ length: columns }, (_, column) => {
      const size = sizes[next++]!;
      const place = { width: frame.width / columns - gap, height: frame.height / rows.length - gap };
      const crop = cropToShape(size, place.width / place.height);
      const { width, height } = cropBox(size, crop);
      const whole = Math.min(frame.width / width, frame.height / height);
      const part = Math.min(place.width / width, place.height / height);
      const layout = { x: (column + 0.5) / columns, y: (row + 0.5) / rows.length, scale: Math.max(0.02, part / whole) };
      return { layout, ...(isCropped(crop) ? { crop } : {}) };
    }),
  );
}

const ZERO: RationalTime = { numerator: 0, denominator: 1 };

export function gridActions(
  assets: readonly { id: string; width: number | null; height: number | null }[],
  frame: { width: number; height: number },
  start: RationalTime,
  length: RationalTime,
): LocalTimelineEditAction[] {
  const layouts = gridLayouts(assets.map(({ width, height }) => ({ width: width || frame.width, height: height || frame.height })), frame);
  return assets.map(({ id }, i) => ({ type: 'InsertOnTop', assetId: id, start, inPoint: ZERO, outPoint: length, ...layouts[i]! }));
}
