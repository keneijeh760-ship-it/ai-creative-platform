import { type Box, coverBoxes, coverGrid, coverPixels, type Hide } from './hide';

interface Size {
  width: number;
  height: number;
}

/** A box of no size would be drawn as large as the picture, so one that covers nothing waits outside of it. */
const drawn = (box: Box, size: Size): Box => (box.width > 0 && box.height > 0 ? coverPixels(box, size) : { x: -10, y: -10, width: 2, height: 2 });

/** The settings of every cover at a second of the source, for `sendcmd`. */
export function hideSettings(hide: Hide, assetId: string, size: Size, name: string, second: number): string {
  return coverBoxes(hide, assetId, second)
    .map((box, i) => {
      const { x, y, width, height } = drawn(box, size);
      return `drawbox@${name}${i} x ${x}, drawbox@${name}${i} y ${y}, drawbox@${name}${i} w ${width}, drawbox@${name}${i} h ${height}`;
    })
    .join(', ');
}

/** Covers parts of the picture `[from]` in the pixels of the source, before anything else is done to it. Ends in `[to]`. */
export function hideChains(from: string, to: string, { hide, assetId, size, still, name, first, file }: { hide: Hide; assetId: string; size: Size; still: boolean; name: string; /** Second of the source at the first frame. */ first: number; file: string }): string[] {
  const boxes = coverBoxes(hide, assetId, first).map((box) => drawn(box, size));
  const at = ({ x, y, width, height }: Box) => `x=${x}:y=${y}:w=${width}:h=${height}`;
  if (hide.style === 'solid') {
    const covers = boxes.map((box, i) => `drawbox@${name}${i}=${at(box)}:color=black:t=fill:replace=1`).join(',');
    return [`[${from}]${still ? 'format=gbrap,' : `sendcmd=f=${file},`}${covers}[${to}]`];
  }
  const { columns, rows } = coverGrid(hide, size);
  const reduced = `scale=${columns}:${rows}:flags=area,scale=${size.width}:${size.height}:flags=${hide.style === 'blocks' ? 'neighbor' : 'bilinear'},setsar=1`;
  if (still) {
    // It never moves, and can be see-through elsewhere, so only the pieces that are covered are laid on it.
    const shown = boxes.filter((box) => box.x >= 0);
    if (shown.length === 0) return [`[${from}]null[${to}]`];
    return [
      `[${from}]format=gbrap,split[${name}a0][${name}m]`,
      `[${name}m]premultiply=inplace=1,format=gbrp,${reduced},format=gbrap,split=${shown.length}${shown.map((_, i) => `[${name}p${i}]`).join('')}`,
      ...shown.flatMap(({ x, y, width, height }, i) => [
        `[${name}p${i}]crop=${width}:${height}:${x}:${y}:exact=1[${name}c${i}]`,
        `[${name}a${i}][${name}c${i}]overlay=${x}:${y}:format=gbrp:eof_action=repeat[${i === shown.length - 1 ? to : `${name}a${i + 1}`}]`,
      ]),
    ];
  }
  // Holes in the picture, through which the reduced copy below it shows.
  return [
    `[${from}]format=yuv420p,split[${name}a][${name}m]`,
    // At full colour resolution, or the colours would be averaged over parts twice as large as the brightness.
    `[${name}m]format=yuv444p,${reduced}[${name}r]`,
    `[${name}a]format=yuva420p,sendcmd=f=${file},${boxes.map((box, i) => `drawbox@${name}${i}=${at(box)}:color=black@0:t=fill:replace=1`).join(',')}[${name}h]`,
    `[${name}r][${name}h]overlay=0:0:format=yuv420,format=yuv420p[${to}]`,
  ];
}
