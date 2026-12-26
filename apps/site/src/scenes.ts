/**
 * The demo's footage. Each scene is drawn from the time alone, so it can be scrubbed to any moment, stays sharp at any
 * size and costs a few kilobytes instead of a video download. Coordinates are 1600 by 900.
 */
export type SceneName = 'lagoon' | 'market' | 'pitch' | 'night';
type Draw = (c: CanvasRenderingContext2D, t: number) => void;

const W = 1600;
const H = 900;

/** Same number for the same input, so a scene looks the same every time it is drawn. */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const box = (c: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
};
const disc = (c: CanvasRenderingContext2D, color: string, x: number, y: number, r: number) => {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
};

const bus = (c: CanvasRenderingContext2D, x: number, y: number) => {
  c.save();
  c.translate(x, y);
  c.fillStyle = '#f5b91f';
  c.beginPath();
  c.roundRect(0, 0, 250, 96, [26, 40, 8, 8]);
  c.fill();
  box(c, '#17150f', 0, 56, 250, 9);
  box(c, '#17150f', 0, 71, 250, 5);
  for (let i = 0; i < 4; i++) box(c, i === 3 ? '#cfe6ee' : '#2b3f52', 18 + i * 56, 16, 44, 32);
  disc(c, '#17150f', 56, 98, 21);
  disc(c, '#17150f', 196, 98, 21);
  disc(c, '#a9a59a', 56, 98, 8);
  disc(c, '#a9a59a', 196, 98, 8);
  c.restore();
};

const lagoon: Draw = (c, t) => {
  ['#f7d277', '#f5bd5c', '#f0a24d', '#e98546', '#dd6a42'].forEach((color, i) => box(c, color, 0, i * 112, W, 114));
  disc(c, '#fff3cd', 1090, 400 - t * 14, 118);
  for (let i = 0; i < 26; i++) {
    const h = 60 + noise(i) * 190;
    box(c, '#b04c3b', i * 66 - 20 - t * 3, 560 - h, 40 + noise(i + 40) * 34, h);
  }
  for (let i = 0; i < 16; i++) {
    const h = 40 + noise(i + 9) * 130;
    box(c, '#7d3440', i * 112 - 60 - t * 7, 560 - h, 64 + noise(i + 70) * 40, h);
  }
  box(c, '#1d3f5a', 0, 560, W, 340);
  for (let i = 0; i < 13; i++) {
    const w = 250 - i * 9 + Math.sin(t * 2.2 + i * 1.7) * 46;
    box(c, i < 5 ? '#f3c56f' : '#c98a5c', 1090 - w / 2 + Math.sin(t * 1.3 + i) * 12, 590 + i * 24, w, 7);
  }
  for (let i = 0; i < 9; i++) box(c, '#16293a', i * 210 - 40, 640, 34, 260);
  box(c, '#24313d', 0, 622, W, 40);
  box(c, '#3a4954', 0, 612, W, 12);
  bus(c, -300 + t * 260, 500);
  bus(c, -1250 + t * 230, 500);
};

const market: Draw = (c, t) => {
  box(c, '#c9774a', 0, 0, W, H);
  c.save();
  c.translate(W / 2, H / 2);
  c.rotate(-0.1 + t * 0.012);
  c.scale(1.12 + t * 0.014, 1.12 + t * 0.014);
  c.translate(-W / 2 - t * 22, -H / 2);
  for (let i = 0; i < 70; i++) {
    const x = ((noise(i + 3) * 2100 + t * (30 + noise(i) * 60) * (i % 2 ? 1 : -1)) % 2100) - 150;
    const y = -60 + Math.floor(noise(i + 8) * 5) * 236 + 118;
    disc(c, 'rgba(70, 28, 16, 0.35)', x + 10, y + 12, 15);
    disc(c, ['#2b1a14', '#f2e3c6', '#1f5b63', '#d8433b'][i % 4]!, x, y, 15);
  }
  const pairs = [
    ['#d8433b', '#f7ead0'],
    ['#1f6f73', '#f5c451'],
    ['#f5c451', '#f7ead0'],
    ['#27496d', '#f7ead0'],
    ['#2f7d59', '#f08c4a'],
  ];
  for (let row = 0; row < 6; row++) {
    for (let col = -1; col < 10; col++) {
      const n = row * 11 + col + 1;
      const x = col * 226 + (row % 2) * 113;
      const y = row * 236 - 60;
      const r = 96 + noise(n) * 16;
      const turn = noise(n + 5) * 3 + Math.sin(t * 0.9 + n) * 0.03;
      disc(c, 'rgba(70, 28, 16, 0.35)', x + 22, y + 26, r);
      const pair = pairs[Math.floor(noise(n + 20) * pairs.length)]!;
      for (let s = 0; s < 8; s++) {
        c.fillStyle = pair[s % 2]!;
        c.beginPath();
        c.moveTo(x, y);
        c.arc(x, y, r, turn + (s * Math.PI) / 4, turn + ((s + 1.02) * Math.PI) / 4);
        c.fill();
      }
      disc(c, '#3a1f16', x, y, 7);
    }
  }
  c.restore();
};

const pitch: Draw = (c, t) => {
  box(c, '#27496d', 0, 0, W, 420);
  box(c, '#4a6c8c', 0, 250, W, 90);
  box(c, '#e5946a', 0, 340, W, 80);
  for (let i = 0; i < 60; i++) disc(c, '#1b3049', i * 28, 420 - noise(i) * 26, 22);
  for (const x of [210, 1390]) {
    box(c, '#16263a', x - 5, 90, 10, 330);
    box(c, '#fdf3d6', x - 62, 66, 124, 46);
  }
  for (let i = 0; i < 12; i++) {
    c.fillStyle = i % 2 ? '#2f7d59' : '#37906a';
    c.beginPath();
    c.moveTo(800 + (i - 6) * 130, 420);
    c.lineTo(800 + (i - 5) * 130, 420);
    c.lineTo(800 + (i - 5) * 330, 900);
    c.lineTo(800 + (i - 6) * 330, 900);
    c.fill();
  }
  c.strokeStyle = '#f7f3e6';
  c.lineWidth = 12;
  c.strokeRect(540, 250, 520, 200);
  c.lineWidth = 2;
  c.globalAlpha = 0.5;
  for (let i = 1; i < 20; i++) {
    c.beginPath();
    c.moveTo(540 + i * 26, 250);
    c.lineTo(540 + i * 26, 450);
    c.stroke();
  }
  for (let i = 1; i < 8; i++) {
    c.beginPath();
    c.moveTo(540, 250 + i * 25);
    c.lineTo(1060, 250 + i * 25);
    c.stroke();
  }
  c.globalAlpha = 1;
  // A free kick every four seconds: up, over and into the net.
  const k = Math.min(1, (t % 4) / 1.9);
  const far = 1 - k * 0.68;
  const x = 380 + k * 560;
  const ground = 800 - k * 350;
  const y = ground - Math.sin(k * Math.PI * 0.86) * 330 - 62 * far;
  c.save();
  c.translate(x + 30 * far, ground);
  c.scale(1, 0.25);
  disc(c, 'rgba(10, 40, 30, 0.45)', 0, 0, 66 * far);
  c.restore();
  c.save();
  c.translate(x, y);
  c.rotate(k * 9);
  disc(c, '#fbf7ea', 0, 0, 64 * far);
  disc(c, '#1b2a38', 0, 0, 20 * far);
  for (let i = 0; i < 5; i++) disc(c, '#1b2a38', Math.cos((i * Math.PI * 2) / 5) * 47 * far, Math.sin((i * Math.PI * 2) / 5) * 47 * far, 12 * far);
  c.restore();
};

const night: Draw = (c, t) => {
  box(c, '#14203a', 0, 0, W, H);
  box(c, '#1f3152', 0, 300, W, 160);
  disc(c, '#f7ead0', 1240, 170, 62);
  disc(c, '#14203a', 1216, 156, 56);
  for (let i = 0; i < 22; i++) {
    const h = 70 + noise(i + 2) * 170;
    const x = i * 78 - 30;
    box(c, '#0d1626', x, 460 - h, 70, h);
    for (let n = 0; n < 10; n++)
      if (noise(i * 13 + n) > 0.45) box(c, noise(n + i) > 0.5 ? '#f5c451' : '#9ec4d8', x + 10 + (n % 3) * 20, 470 - h + Math.floor(n / 3) * 26, 10, 13);
  }
  box(c, '#1a2a2e', 0, 460, W, 440);
  c.fillStyle = '#2a3140';
  c.beginPath();
  c.moveTo(770, 460);
  c.lineTo(830, 460);
  c.lineTo(1900, 900);
  c.lineTo(-300, 900);
  c.fill();
  // Depth runs from 1 at the camera to infinity at the horizon.
  const project = (z: number, side: number, up: number): [number, number, number] => [800 + (side * 1100) / z, 460 + ((1 - up) * 440) / z, 1 / z];
  const travel = (t * 1.7) % 1;
  for (let i = 9; i >= 0; i--) {
    const near = 0.9 + i - travel + 0.2;
    const [x1, y1, s1] = project(near, 0, 0);
    const [x2, y2, s2] = project(near + 0.42, 0, 0);
    c.fillStyle = '#f2e3c6';
    c.beginPath();
    c.moveTo(x1 - 24 * s1, y1);
    c.lineTo(x1 + 24 * s1, y1);
    c.lineTo(x2 + 24 * s2, y2);
    c.lineTo(x2 - 24 * s2, y2);
    c.fill();
  }
  for (let i = 8; i >= 0; i--) {
    const z = 1.7 + i * 1.4 - ((t * 1.7) % 1.4);
    for (const side of [-1.08, 1.08]) {
      const [x, y, s] = project(z, side, 0);
      const top = y - 700 * s;
      box(c, '#0b121d', x - 9 * s, top, 18 * s, 700 * s);
      box(c, '#0b121d', side < 0 ? x : x - 170 * s, top, 170 * s, 14 * s);
      const lx = x - Math.sign(side) * 150 * s;
      disc(c, 'rgba(245, 196, 81, 0.18)', lx, top + 20 * s, 110 * s);
      disc(c, '#ffe3a0', lx, top + 20 * s, 30 * s);
    }
  }
  box(c, '#0b121d', 0, 850, W, 50);
};

const SCENES: Record<SceneName, Draw> = { lagoon, market, pitch, night };

export function drawScene(c: CanvasRenderingContext2D, name: SceneName, t: number): void {
  const { width, height } = c.canvas;
  c.save();
  c.scale(width / W, height / H);
  c.beginPath();
  c.rect(0, 0, W, H);
  c.clip();
  SCENES[name](c, t);
  c.restore();
}
