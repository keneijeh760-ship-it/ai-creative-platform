/** A drawn face for tests, so that no picture of a real person is needed. `x`, `y` and `radius` are in pixels. */
export function drawFace(width: number, height: number, { x: cx, y: cy, radius }: { x: number; y: number; radius: number }): Uint8Array {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5 - cx) / radius;
      const v = (y + 0.5 - cy) / radius;
      const inside = (a: number, b: number, w: number, h: number) => ((u - a) / w) ** 2 + ((v - b) / h) ** 2 < 1;
      const both = (a: number, b: number, w: number, h: number) => inside(a, b, w, h) || inside(-a, b, w, h);
      let color = [90, 120, 140];
      if (inside(0, 1.9, 1.3, 0.8)) color = [40, 60, 110];
      if (inside(0, -0.2, 0.95, 1.15)) color = [40, 28, 20];
      if (inside(0, 0, 0.75, 1)) color = [200 - 40 * u, 150 - 30 * u, 120 - 25 * u];
      if (both(0.3, -0.32, 0.2, 0.04)) color = [50, 30, 20];
      if (both(0.3, -0.15, 0.16, 0.08)) color = [240, 240, 240];
      if (both(0.3, -0.15, 0.07, 0.08)) color = [30, 20, 15];
      if (u > 0 && inside(0, 0.15, 0.1, 0.22)) color = [165, 115, 90];
      if (inside(0, 0.3, 0.14, 0.05)) color = [130, 80, 65];
      if (inside(0, 0.55, 0.28, 0.09)) color = [160, 60, 60];
      pixels.set([...color, 255], (y * width + x) * 4);
    }
  return pixels;
}
