/** The timing of a GIF, by the rules of the FFmpeg that makes the desktop export. */
export interface GifTiming {
  /** In hundredths of a second, one for each frame. */
  delays: number[];
  /** Infinity unless the file asks for a number of times. After that the last frame stays. */
  plays: number;
}

export function gifTiming(bytes: Uint8Array): GifTiming {
  const delays: number[] = [];
  let plays = Infinity;
  const colours = (flags: number) => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  const word = (at: number) => bytes[at]! | (bytes[at + 1]! << 8);
  let at = 13 + colours(bytes[10] ?? 0);
  let delay = 10;
  const skipBlocks = () => {
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at]! + 1;
    at += 1;
  };
  while (at + 10 < bytes.length) {
    const kind = bytes[at];
    if (kind === 0x21) {
      const label = bytes[at + 1];
      // Nearly every player shows a delay of 0 or 1 as a tenth of a second.
      if (label === 0xf9) delay = word(at + 4) < 2 ? 10 : word(at + 4);
      if (label === 0xff && String.fromCharCode(...bytes.subarray(at + 3, at + 14)) === 'NETSCAPE2.0' && bytes[at + 15] === 1) plays = word(at + 16) || Infinity;
      at += 2;
      skipBlocks();
    } else if (kind === 0x2c) {
      delays.push(delay);
      delay = 10;
      at += 11 + colours(bytes[at + 9]!);
      skipBlocks();
    } else break;
  }
  return { delays, plays };
}

/** The GIF frame on show at a frame of the clip, counted from the start of the clip. */
export function gifFrameAt({ delays, plays }: GifTiming, frame: number, fps: number): number {
  const total = delays.reduce((sum, delay) => sum + delay, 0);
  // A GIF frame goes to the nearest frame of the video, so it can show up to half a frame early.
  const until = ((Math.max(0, frame) + 0.5) * 100) / fps - 1e-6;
  if (until >= total * plays) return Math.max(0, delays.length - 1);
  let left = until % total;
  const found = delays.findIndex((delay) => (left -= delay) < 0);
  return Math.max(0, found);
}
