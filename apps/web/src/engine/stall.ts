/** Start of the message of a job that stopped by itself. */
export const STUCK = 'The export stopped moving';
const TICK_MS = 5000;
/** One minute. Ticks are counted and not time, so a computer that slept or a frame that takes long to draw is no stall. */
const TICKS = 12;

/**
 * Ends work whose next step never comes. Decoders and encoders belong to the browser, and now and then one of them never
 * answers, which would leave an export waiting for ever.
 */
export async function withoutStall<T>(work: (step: (name: string) => void) => Promise<T>): Promise<T> {
  let doing = 'start';
  let quiet = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stalled = new Promise<never>((_, fail) => {
    timer = setInterval(() => {
      quiet += 1;
      if (quiet >= TICKS) fail(new Error(`${STUCK} and could not be finished (at: ${doing}). Close other tabs and programs, then export again.`));
    }, TICK_MS);
  });
  try {
    return await Promise.race([
      work((name) => {
        doing = name;
        quiet = 0;
      }),
      stalled,
    ]);
  } finally {
    clearInterval(timer);
  }
}
