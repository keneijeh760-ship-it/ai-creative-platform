// Contact sheets and the timeline picture, drawn into plain RGB memory so that no image package is needed.

// Five rows of three dots for each sign.
const ROWS = {
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
  '.': [0, 0, 0, 0, 2], ':': [0, 2, 0, 2, 0], '-': [0, 0, 7, 0, 0], '+': [0, 2, 7, 2, 0], ' ': [0, 0, 0, 0, 0],
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [7, 4, 4, 4, 7], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [7, 4, 5, 5, 7], H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 7], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5], O: [7, 5, 5, 5, 7], P: [7, 5, 7, 4, 4], R: [6, 5, 6, 5, 5], S: [7, 4, 7, 1, 7], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7], V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
};

export class Canvas {
  constructor(width, height, color = [18, 18, 20]) {
    // H.264 and JPEG want even sizes.
    this.width = width + (width % 2);
    this.height = height + (height % 2);
    this.data = Buffer.alloc(this.width * this.height * 3);
    this.fill(0, 0, this.width, this.height, color);
  }

  fill(x, y, width, height, [r, g, b]) {
    const [x0, y0, x1, y1] = [Math.max(0, Math.round(x)), Math.max(0, Math.round(y)), Math.min(this.width, Math.round(x + width)), Math.min(this.height, Math.round(y + height))];
    for (let row = y0; row < y1; row++)
      for (let col = x0; col < x1; col++) {
        const at = (row * this.width + col) * 3;
        this.data[at] = r;
        this.data[at + 1] = g;
        this.data[at + 2] = b;
      }
  }

  picture(rgb, width, height, x, y) {
    for (let row = 0; row < height; row++) rgb.copy(this.data, ((y + row) * this.width + x) * 3, row * width * 3, (row + 1) * width * 3);
  }

  text(value, x, y, size = 3, color = [255, 255, 255], back = null) {
    const signs = [...String(value).toUpperCase()];
    if (back) this.fill(x - size, y - size, signs.length * 4 * size + size, 7 * size, back);
    signs.forEach((sign, i) =>
      (ROWS[sign] ?? ROWS['-']).forEach((bits, row) => {
        for (let dot = 0; dot < 3; dot++) if (bits & (4 >> dot)) this.fill(x + (i * 4 + dot) * size, y + row * size, size, size, color);
      }),
    );
  }
}

const COLORS = { cut: [255, 90, 90], busy: [255, 160, 60], soft: [90, 170, 255], flash: [255, 235, 90], dip: [190, 120, 255], slow: [70, 90, 110] };
export const kindColor = (kind) => COLORS[kind] ?? [200, 200, 200];

/** Rows, from the top: size of each change of the picture, loudness with the starts of sounds, zoom, beats. */
export function timelinePicture({ seconds, fps, picture, sound }) {
  const width = 1560;
  const [left, right] = [10, 10];
  const canvas = new Canvas(width, 560);
  const x = (time) => left + (time / seconds) * (width - left - right);
  const every = [0.5, 1, 2, 5, 10, 20, 30, 60].find((step) => seconds / step <= 24) ?? 120;
  for (let time = 0; time <= seconds; time += every) {
    canvas.fill(x(time), 24, 1, 520, [48, 48, 52]);
    canvas.text(Number(time.toFixed(1)), x(time) + 3, 6, 2, [170, 170, 170]);
  }
  canvas.text('PICTURE CHANGE', 14, 30, 2, [130, 130, 130]);
  picture.change.forEach((value, i) => {
    const high = Math.min(1, Math.sqrt(value / 0.3)) * 130;
    canvas.fill(x(i / fps), 170 - high, Math.max(1, (width - 20) / picture.change.length), high, [120, 150, 130]);
  });
  if (sound) {
    canvas.text('LOUDNESS', 14, 206, 2, [130, 130, 130]);
    sound.loud.forEach((value, i) => {
      const high = Math.min(1, Math.max(0, (value + 60) / 60)) * 150;
      canvas.fill(x(i / 100), 360 - high, Math.max(1, (width - 20) / sound.loud.length), high, [80, 120, 170]);
    });
    for (const onset of sound.onsets) canvas.fill(x(onset.time), 362, 2, 6 + 24 * onset.strength, [255, 200, 90]);
    canvas.text('SOUND STARTS', 14, 396, 2, [130, 130, 130]);
    if (sound.tempo) for (let at = sound.tempo.firstBeat; at < seconds; at += 60 / sound.tempo.bpm) canvas.fill(x(at), 414, 1, 10, [130, 220, 130]);
  }
  canvas.text('ZOOM IN SHOT', 14, 432, 2, [130, 130, 130]);
  canvas.fill(left, 490, width - left - right, 1, [70, 70, 74]);
  for (const point of picture.zoomLine) canvas.fill(x(point.time), 489 - Math.max(-45, Math.min(45, Math.log(point.zoom) * 90)), 3, 3, [240, 240, 240]);
  for (const event of picture.events) {
    const color = kindColor(event.kind);
    canvas.fill(x(event.start), 44, Math.max(2, x(event.end) - x(event.start)), 128, color);
    canvas.fill(x(event.start), 172, 1, 370, color);
  }
  return canvas;
}
