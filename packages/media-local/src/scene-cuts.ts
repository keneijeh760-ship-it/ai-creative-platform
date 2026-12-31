/** Finds where one shot ends and the next begins. Pure: `look` gives a picture of a frame, small and in RGB. */
export const LOOK = { width: 32, height: 18 } as const;

/** How different two pictures are, from 0 to 1. */
export function difference(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length / 255;
}

/** Below this the picture did not change between two looks. */
const CHANGED = 0.03;
/** A cut changes the picture at least this much from one frame to the next, */
const LEAST = 0.04;
/** and this many times more than the movement just before and after it. */
const STANDS_OUT = 2.2;
/** A flash or a broken picture this short, with the same shot on both sides, is not a cut. */
const BLINK = 4;

/**
 * The first frame of every new shot. Looks at every `stride`th frame, and closer wherever the picture changed. Slow fades
 * from one shot to another have no frame where they happen, so they are not found.
 */
export async function findSceneCuts(frames: number, stride: number, look: (frame: number) => Promise<ArrayLike<number>>, onProgress: (share: number) => void = () => undefined): Promise<number[]> {
  const kept = new Map<number, Promise<ArrayLike<number>>>();
  const at = (frame: number) => {
    let found = kept.get(frame);
    if (!found) kept.set(frame, (found = look(frame)));
    return found;
  };
  const apart = async (a: number, b: number) => {
    const one = await at(a);
    return difference(one, await at(b));
  };
  const last = frames - 1;
  const inside = async (from: number, to: number): Promise<number[]> => {
    if (to <= from || (await apart(from, to)) < CHANGED) return [];
    let [low, high] = [from, to];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if ((await apart(low, middle)) >= (await apart(middle, high))) high = middle;
      else low = middle;
    }
    const step = await apart(low, high);
    // Two frames each way, because a film with fewer frames than the timeline shows some of them twice.
    const moving = Math.max(await apart(Math.max(0, low - 2), low), await apart(high, Math.min(last, high + 2)));
    if (step < LEAST || step < moving * STANDS_OUT) return [];
    return [...(await inside(from, low)), high, ...(await inside(high, to))];
  };
  const cuts: number[] = [];
  for (let from = 0; from < last; from += stride) {
    const to = Math.min(last, from + stride);
    cuts.push(...(await inside(from, to)));
    // Only what the next part can still ask for.
    for (const frame of kept.keys()) if (frame < to - 2 * BLINK) kept.delete(frame);
    onProgress(to / last);
  }
  const real: number[] = [];
  for (let i = 0; i < cuts.length; i++) {
    const [cut, next] = [cuts[i]!, cuts[i + 1]];
    if (next !== undefined && next - cut <= BLINK && (await apart(cut - 1, next)) < LEAST * 1.5) i += 1;
    else real.push(cut);
  }
  return real;
}
