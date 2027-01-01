/** A recap: many tiny pieces first, then every clip in its order under one voice. Pure, and in frames of 30 a second. */
export const RECAP_FPS = 30;

export interface RecapPicture {
  assetId: string;
  /** Null for a still picture. */
  seconds: number | null;
  /** The part that shows something, in seconds, without a dark start or end card. Only the opening keeps to it. */
  lit?: { from: number; to: number };
}

export interface RecapPiece {
  assetId: string;
  at: number;
  from: number;
  length: number;
}

export interface RecapPlan {
  opening: RecapPiece[];
  main: RecapPiece[];
  end: number;
  /** The clips were too short for the voice, so they start again after this many seconds. */
  repeatsAfter: number | null;
}

/** Uneven on purpose: pieces of one length look like a machine made them. */
const TINY = [3, 2, 3, 4, 2, 3, 2, 3];
const STILL = 3 * RECAP_FPS;
/** Shorter than this, nobody sees what a clip shows. */
const SHORTEST = 15;

/** Shares `room` out evenly. What a short clip cannot fill goes to the longer ones. */
function share(caps: number[], room: number): number[] {
  const given = caps.map(() => 0);
  let open = caps.map((_, i) => i);
  let left = room;
  while (left > 0 && open.length > 0) {
    const each = Math.floor(left / open.length);
    const extra = left - each * open.length;
    open.forEach((i, nth) => {
      const more = Math.min(caps[i]! - given[i]!, each + (nth < extra ? 1 : 0));
      given[i]! += more;
      left -= more;
    });
    open = open.filter((i) => given[i]! < caps[i]!);
  }
  return given;
}

/** With `voice` from the only picture itself, that video runs on after the opening, so lips and words stay together. */
export function planRecap(pictures: readonly RecapPicture[], voice: { assetId: string; seconds: number } | null, openingSeconds: number): RecapPlan {
  const clips = pictures
    .map(({ assetId, seconds, lit }) => {
      const cap = seconds === null ? STILL : Math.floor(seconds * RECAP_FPS);
      const first = Math.ceil((lit?.from ?? 0) * RECAP_FPS);
      const last = Math.min(cap, Math.floor((lit?.to ?? Infinity) * RECAP_FPS));
      return { assetId, still: seconds === null, cap, ...(last - first > TINY[0]! ? { first, shown: last - first } : { first: 0, shown: cap }) };
    })
    .filter(({ cap }) => cap > TINY[0]!);
  if (clips.length === 0) throw new Error('None of those clips is long enough.');
  const all = clips.reduce((sum, { cap }) => sum + cap, 0);
  const shown = clips.reduce((sum, clip) => sum + clip.shown, 0);
  const opening = Math.round(openingSeconds * RECAP_FPS);
  const end = voice ? Math.floor(voice.seconds * RECAP_FPS) : opening + Math.min(all, 60 * RECAP_FPS);
  if (end < opening + 2 * RECAP_FPS) throw new Error('The voice is too short for a fast opening.');

  const lengths: number[] = [];
  for (let at = 0; at < opening; ) {
    const left = opening - at;
    const length = left <= 4 ? left : TINY[lengths.length % TINY.length]!;
    lengths.push(length);
    at += length;
  }
  let at = 0;
  const pieces = lengths.map((length, i): RecapPiece => {
    let place = ((i + 0.5) / lengths.length) * shown;
    const clip = clips.find((item) => (place < item.shown ? true : ((place -= item.shown), false))) ?? clips.at(-1)!;
    const piece = { assetId: clip.assetId, at, from: clip.still ? 0 : clip.first + Math.max(0, Math.min(clip.shown - length, Math.round(place))), length };
    at += length;
    return piece;
  });

  const room = end - opening;
  const only = clips[0]!;
  if (voice && clips.length === 1 && only.assetId === voice.assetId) return { opening: pieces, main: [{ assetId: only.assetId, at: opening, from: opening, length: room }], end, repeatsAfter: null };
  const main: RecapPiece[] = [];
  let now = opening;
  let repeatsAfter: number | null = null;
  while (now < end) {
    const left = end - now;
    const most = Math.max(1, Math.floor(left / SHORTEST));
    // Too many clips for the time: some are left out, evenly, so the order and the days stay.
    const used = clips.length <= most ? clips : Array.from({ length: most }, (_, i) => clips[Math.floor(((i + 0.5) * clips.length) / most)]!);
    const caps = used.map(({ cap }) => cap);
    // What stays over for the next round must not be so short that it only flickers.
    const over = left - caps.reduce((sum, cap) => sum + cap, 0);
    const given = share(caps, over > 0 && over < SHORTEST ? left - SHORTEST : left);
    if (main.length > 0) repeatsAfter ??= now / RECAP_FPS;
    for (const [i, length] of given.entries()) {
      if (length === 0) continue;
      const { assetId, still, cap } = used[i]!;
      main.push({ assetId, at: now, from: still ? 0 : Math.floor((cap - length) / 2), length });
      now += length;
    }
  }
  return { opening: pieces, main, end, repeatsAfter };
}
