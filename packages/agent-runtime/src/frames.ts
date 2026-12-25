import { createHash } from 'node:crypto';

export interface FrameLike {
  bytes: Uint8Array;
}

/** Difference hash of a 9 by 8 greyscale thumbnail: similar pictures differ in only a few of the 64 bits. */
export function differenceHash(grey9x8: ArrayLike<number>): bigint {
  if (grey9x8.length !== 72) throw new Error('A difference hash needs 9 by 8 grey values.');
  let hash = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const at = y * 9 + x;
      hash = (hash << 1n) | (grey9x8[at]! > grey9x8[at + 1]! ? 1n : 0n);
    }
  }
  return hash;
}

function distance(a: bigint, b: bigint): number {
  let bits = 0;
  for (let rest = a ^ b; rest > 0n; rest &= rest - 1n) bits++;
  return bits;
}

/**
 * Keeps the first of every group of near-identical frames, then thins what is left evenly to `max`.
 * Without a picture hash only exact copies are dropped.
 */
export function selectFrames<T extends FrameLike>(
  frames: readonly T[],
  options: { max: number; hash?: (frame: T) => bigint | null; similarBits?: number },
): T[] {
  const kept: T[] = [];
  const seen = new Set<string>();
  const hashes: bigint[] = [];
  for (const frame of frames) {
    const exact = createHash('sha1').update(frame.bytes).digest('hex');
    if (seen.has(exact)) continue;
    seen.add(exact);
    const hash = options.hash?.(frame) ?? null;
    if (hash !== null) {
      if (hashes.some((other) => distance(other, hash) <= (options.similarBits ?? 4))) continue;
      hashes.push(hash);
    }
    kept.push(frame);
  }
  if (kept.length <= options.max) return kept;
  return Array.from({ length: options.max }, (_, i) => kept[Math.floor(((i + 0.5) * kept.length) / options.max)]!);
}

/** Reads the size from a JPEG header. Null when the bytes are not a JPEG we understand. */
export function jpegSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const word = (at: number) => (bytes[at]! << 8) | bytes[at + 1]!;
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; ) {
    const marker = bytes[at + 1]!;
    // C0 to CF are the frame headers, except C4, C8 and CC.
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: word(at + 5), width: word(at + 7) };
    }
    at += 2 + word(at + 2);
  }
  return null;
}
