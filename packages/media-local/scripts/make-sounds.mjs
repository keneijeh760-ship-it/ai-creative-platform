/**
 * Makes the sound effects that ship with the app: `node packages/media-local/scripts/make-sounds.mjs`.
 * Every sound here is calculated, so nobody else holds rights in them. The same input always gives the same files.
 * The recordings in RECORDED came from other people. They are listed in `sound-sources.md` and are never written here.
 */
import { Buffer } from 'node:buffer';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RATE = 48_000;
const folder = fileURLToPath(new URL('../sounds/', import.meta.url));

/** Repeatable noise between -1 and 1. */
function noise(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

const samples = (seconds) => new Float64Array(Math.round(seconds * RATE));
const fill = (seconds, at) => samples(seconds).map((_, i) => at(i / RATE));
const decay = (t, seconds) => (t < 0 ? 0 : Math.exp(-t / seconds));
/** Rises over `up` seconds without a click. */
const attack = (t, up) => (t <= 0 ? 0 : t >= up ? 1 : Math.sin((t / up) * (Math.PI / 2)) ** 2);
/** A hump from 0 to 1 and back, highest at `peak`, a share of the length. */
const swell = (x, peak) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x ** (Math.log(0.5) / Math.log(peak))) ** 2);

/** A sine whose pitch follows `hertz(t)`. */
function sweep(seconds, hertz, level) {
  let phase = 0;
  return fill(seconds, (t) => {
    phase += (2 * Math.PI * hertz(t)) / RATE;
    return Math.sin(phase) * level(t);
  });
}

/** Noise through a moving band-pass filter (a state variable filter, run twice for a clean edge). */
function wind(seconds, hertz, q, level, seed) {
  const next = noise(seed);
  const stages = [0, 1].map(() => ({ low: 0, band: 0 }));
  return fill(seconds, (t) => {
    const g = Math.tan((Math.PI * Math.min(hertz(t), RATE * 0.45)) / RATE);
    const k = 1 / q;
    let x = next();
    for (const s of stages) {
      const high = (x - (k + g) * s.band - s.low) / (1 + g * (g + k));
      const band = g * high + s.band;
      const low = g * band + s.low;
      s.band = g * high + band;
      s.low = g * band + low;
      x = band * k;
    }
    return x * level(t);
  });
}

function mix(seconds, ...parts) {
  const out = samples(seconds);
  for (const [part, gain = 1, at = 0] of parts) {
    const from = Math.round(at * RATE);
    for (let i = 0; i < part.length && from + i < out.length; i++) out[from + i] += part[i] * gain;
  }
  return out;
}

/** A struck bell: partials that ring for different lengths. */
const bell = (seconds, hertz, ring, partials = [[1, 1, 1], [2.76, 0.45, 0.5], [5.4, 0.2, 0.25], [2, 0.25, 0.7]]) =>
  mix(seconds, ...partials.map(([ratio, gain, length]) => [sweep(seconds, () => hertz * ratio, (t) => attack(t, 0.002) * decay(t, ring * length)), gain]));

const tick = (seed, hertz = 3200) => wind(0.05, () => hertz, 1.2, (t) => attack(t, 0.0005) * decay(t, 0.006), seed);
const saturate = (part, drive) => part.map((x) => Math.tanh(x * drive));

/**
 * Phone speakers hardly play anything below 300 Hz, so a deep sound disappears on them. This adds overtones of the sound
 * above that, `share` times as strong as the sound itself. They follow its loudness, and the deep part does not change.
 */
function forPhones(part, share) {
  const top = part.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const step = 1 - Math.exp((-2 * Math.PI * 300) / RATE);
  const lows = [0, 0];
  let loud = 0;
  const over = part.map((x) => {
    loud = Math.max(Math.abs(x) / top, loud * (1 - 1 / (0.03 * RATE)));
    let y = Math.tanh((6 * x) / top + 0.8) - Math.tanh(0.8);
    for (let i = 0; i < 2; i++) {
      lows[i] += (y - lows[i]) * step;
      y -= lows[i];
    }
    return y * loud;
  });
  const power = (list) => Math.sqrt(list.reduce((sum, x) => sum + x * x, 0));
  const gain = (share * power(part)) / power(over);
  return part.map((x, i) => x + over[i] * gain);
}

/** The same sound again and again, each time softer. */
const echoes = (part, seconds, gap, keep) =>
  mix(seconds, ...Array.from({ length: Math.ceil(seconds / gap) }, (_, i) => [part, keep ** i, i * gap]));

/** The sound in a large room: many soft copies at uneven distances. */
function room(part, seconds, ring, wet, seed) {
  const next = noise(seed);
  const copies = Array.from({ length: 220 }, () => {
    const at = 0.012 + Math.abs(next()) * ring * 3;
    return [part, wet * decay(at, ring) * next(), at];
  });
  return mix(seconds, [part], ...copies);
}

/** Brass: every overtone, the high ones later and softer, as when somebody blows harder. */
function brass(seconds, hertz, level, bright = 1) {
  const phases = new Float64Array(14);
  return fill(seconds, (t) => {
    const loud = level(t);
    let sum = 0;
    for (let n = 1; n <= phases.length; n++) {
      phases[n - 1] += (2 * Math.PI * hertz(t) * n) / RATE;
      sum += (Math.sin(phases[n - 1]) * loud ** (1 + n * 0.14 / bright)) / n ** 0.75;
    }
    return sum;
  });
}

/** Two hands: a very short crack with the hollow between the palms in it. */
const clap = (seed, hertz) => wind(0.06, () => hertz, 1.1, (t) => attack(t, 0.0006) * decay(t, 0.009), seed);

/** Written by hand from recordings that others made free to use. This script must not touch them. */
const RECORDED = ['crowdlaugh', 'sitcomlaugh'];

const SOUNDS = {
  pop: () => sweep(0.18, (t) => 320 + 900 * decay(t, 0.018), (t) => attack(t, 0.002) * decay(t, 0.03)),
  bubble: () => mix(0.3,
    [sweep(0.14, (t) => 380 + 3200 * t, (t) => attack(t, 0.006) * decay(t, 0.035))],
    [sweep(0.16, (t) => 560 + 4200 * t, (t) => attack(t, 0.006) * decay(t, 0.035)), 0.8, 0.11]),
  click: () => mix(0.12, [tick(3, 4200)], [tick(5, 2100), 0.5, 0.035]),
  shutter: () => mix(0.35, [tick(7, 2600)], [wind(0.12, () => 5200, 0.8, (t) => swell(t / 0.12, 0.3), 9), 0.5, 0.03], [tick(11, 1700), 0.9, 0.14], [tick(13, 3800), 0.5, 0.17]),
  typing: () => mix(1.6, ...[0, 0.13, 0.22, 0.36, 0.47, 0.55, 0.71, 0.82, 0.9, 1.04, 1.13, 1.27, 1.42].flatMap((at, i) => [
    [tick(20 + i, 2300 + ((i * 577) % 1500)), 0.7 + ((i * 37) % 30) / 100, at],
    [sweep(0.05, () => 180 + ((i * 53) % 60), (t) => attack(t, 0.001) * decay(t, 0.012)), 0.5, at],
  ])),
  swish: () => wind(0.35, (t) => 1400 + 5200 * swell(t / 0.35, 0.45), 1.1, (t) => swell(t / 0.35, 0.45), 31),
  whoosh: () => mix(0.8,
    [wind(0.8, (t) => 250 + 2600 * swell(t / 0.8, 0.55), 1.3, (t) => swell(t / 0.8, 0.55), 37)],
    [wind(0.8, (t) => 120 + 500 * swell(t / 0.8, 0.55), 1.2, (t) => swell(t / 0.8, 0.6), 41), 1.1]),
  riser: () => mix(2.5,
    [wind(2.5, (t) => 300 * 2 ** (t * 1.75), 1.8, (t) => (t / 2.5) ** 2 * attack(2.5 - t, 0.04), 43)],
    [sweep(2.5, (t) => 110 * 2 ** (t * 1.2), (t) => (t / 2.5) ** 2 * attack(2.5 - t, 0.04)), 0.22],
    [sweep(2.5, (t) => 111.3 * 2 ** (t * 1.2) * 1.5, (t) => (t / 2.5) ** 2 * attack(2.5 - t, 0.04)), 0.14]),
  rewind: () => mix(0.9,
    [sweep(0.9, (t) => 700 + 1900 * (t / 0.9) + 260 * Math.sin(2 * Math.PI * 17 * t), (t) => 0.5 * attack(t, 0.02) * attack(0.9 - t, 0.05) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 23 * t)))],
    [wind(0.9, (t) => 1800 + 2500 * (t / 0.9), 1.5, (t) => attack(t, 0.02) * attack(0.9 - t, 0.05), 47), 0.7]),
  boom: () => mix(1.8,
    [saturate(sweep(1.8, (t) => 42 + 95 * decay(t, 0.05), (t) => attack(t, 0.002) * decay(t, 0.42)), 3.5)],
    [wind(1.2, (t) => 180 + 900 * decay(t, 0.09), 0.8, (t) => attack(t, 0.001) * decay(t, 0.2), 53), 0.9]),
  // Phones cannot play the lowest notes. Driving them hard adds higher ones that they can.
  drop: () => saturate(sweep(1.6, (t) => 44 + 190 * decay(t, 0.38), (t) => attack(t, 0.01) * attack(1.6 - t, 0.3)), 3),
  thud: () => mix(0.4,
    [sweep(0.4, (t) => 60 + 110 * decay(t, 0.02), (t) => attack(t, 0.001) * decay(t, 0.07))],
    [wind(0.1, () => 700, 0.8, (t) => attack(t, 0.0005) * decay(t, 0.012), 59), 0.7]),
  heartbeat: () => mix(1.8, ...[0, 0.24, 0.92, 1.16].map((at, i) => [
    saturate(sweep(0.4, (t) => 48 + 45 * decay(t, 0.03), (t) => attack(t, 0.006) * decay(t, 0.075)), 1.5), i % 2 ? 0.7 : 1, at])),
  glitch: () => {
    const next = noise(61);
    let held = 0;
    let pitch = 400;
    return fill(0.5, (t) => {
      const step = Math.floor(t / 0.028);
      if (step !== held) {
        held = step;
        pitch = 180 + 2600 * Math.abs(next());
      }
      const open = [1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 0][step] ?? 0;
      return open * attack(0.5 - t, 0.02) * (0.5 * Math.sign(Math.sin(2 * Math.PI * pitch * t)) + 0.35 * next());
    });
  },
  ding: () => bell(1.4, 1318.5, 0.38),
  notification: () => mix(0.8, [bell(0.6, 987.8, 0.14)], [bell(0.65, 1318.5, 0.2), 1, 0.13]),
  success: () => mix(1.2, [bell(0.7, 783.99, 0.16), 0.8], [bell(0.7, 987.77, 0.16), 0.8, 0.1], [bell(1, 1174.66, 0.3), 1, 0.2]),
  wrong: () => mix(0.7, ...[0, 0.24].map((at, i) => [
    fill(0.42 - i * 0.02, (t) => [1, 3, 5, 7].reduce((sum, n) => sum + Math.sin(2 * Math.PI * (i ? 131 : 156) * n * t) / n, 0) * attack(t, 0.008) * attack((i ? 0.4 : 0.2) - t, 0.04)), 1, at])),
  tapestop: () => saturate(sweep(1.1, (t) => 30 + 520 * Math.max(0, 1 - t / 1.05) ** 1.6, (t) => attack(t, 0.01) * attack(1.1 - t, 0.12) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 11 * t))), 2),
  scratch: () => mix(0.6,
    [wind(0.24, (t) => 700 + 3400 * swell(t / 0.24, 0.6), 2.4, (t) => swell(t / 0.24, 0.5), 67)],
    [wind(0.3, (t) => 3800 - 9000 * t, 2.4, (t) => swell(t / 0.3, 0.35), 71), 1.1, 0.24]),
  laser: () => saturate(sweep(0.45, (t) => 240 + 2900 * decay(t, 0.09), (t) => attack(t, 0.002) * decay(t, 0.13)), 2),
  suspense: () => mix(3,
    [saturate(sweep(3, () => 55, (t) => attack(t, 0.9) * attack(3 - t, 0.7)), 2.5), 0.8],
    [sweep(3, () => 58.3, (t) => attack(t, 1.2) * attack(3 - t, 0.7)), 0.7],
    [sweep(3, (t) => 311 + 3 * Math.sin(2 * Math.PI * 5 * t), (t) => (t / 3) ** 2 * attack(3 - t, 0.5)), 0.22]),
  explosion: () => mix(2.2,
    [wind(2.2, (t) => 90 + 1500 * decay(t, 0.16), 0.7, (t) => attack(t, 0.002) * decay(t, 0.45), 73), 1.4],
    [saturate(sweep(1.9, (t) => 34 + 80 * decay(t, 0.07), (t) => attack(t, 0.002) * decay(t, 0.35) * attack(1.9 - t, 0.6)), 3)]),
  rimshot: () => mix(1.5, ...[[0, 1], [0.17, 0.9]].flatMap(([at, gain]) => [
    [sweep(0.2, (t) => 175 + 90 * decay(t, 0.015), (t) => attack(t, 0.001) * decay(t, 0.05)), gain, at],
    [wind(0.16, () => 2300, 0.7, (t) => attack(t, 0.001) * decay(t, 0.04), 79 + at * 100), gain * 0.7, at],
  ]), [wind(1.05, () => 7600, 0.7, (t) => attack(t, 0.001) * decay(t, 0.26), 83), 1, 0.42]),
  drumroll: () => mix(2, ...Array.from({ length: 58 }, (_, i) => [
    wind(0.09, () => 1500 + ((i * 331) % 500), 0.7, (t) => attack(t, 0.001) * decay(t, 0.022), 100 + i), 0.35 + 0.65 * (i / 58) + ((i * 13) % 7) / 50, i * 0.0335])),
  horn: () => mix(1.3, ...[[0, 0.16], [0.21, 0.16], [0.42, 0.8]].map(([at, length]) => [
    fill(length + 0.05, (t) => [440, 554.4, 659.3].reduce((sum, hertz) => sum + Math.tanh(3 * Math.sin(2 * Math.PI * hertz * (1 + 0.012 * decay(t, 0.03)) * t)), 0) * attack(t, 0.008) * attack(length + 0.05 - t, 0.05)), 1, at])),
  knock: () => mix(0.9, ...[0, 0.24, 0.48].flatMap((at, i) => [
    [sweep(0.16, (t) => 150 + 160 * decay(t, 0.008), (t) => attack(t, 0.0008) * decay(t, 0.03)), 1 - i * 0.08, at],
    [tick(140 + i, 1100), 0.5, at]])),
  drip: () => mix(0.9,
    [sweep(0.2, (t) => 700 + 5200 * t, (t) => attack(t, 0.002) * decay(t, 0.03))],
    [sweep(0.2, (t) => 950 + 6000 * t, (t) => attack(t, 0.002) * decay(t, 0.025)), 0.55, 0.19],
    [wind(0.7, () => 1600, 3, (t) => attack(t, 0.01) * decay(t, 0.14), 151), 0.12, 0.02]),
  clock: () => mix(2, ...[0, 0.5, 1, 1.5].flatMap((at, i) => [
    [tick(160 + i, i % 2 ? 2300 : 3400), 1, at + 0.001],
    [bell(0.12, i % 2 ? 1700 : 2300, 0.012), 0.35, at + 0.001]])),
  crickets: () => mix(2.2, ...[0, 0.72, 1.44].flatMap((at) => [0, 0.075, 0.15, 0.225].map((beat) => [
    sweep(0.06, () => 4350, (t) => swell(t / 0.06, 0.5) * (0.65 + 0.35 * Math.sin(2 * Math.PI * 130 * t))), 1, at + beat]))),
  cash: () => mix(1.5,
    [tick(171, 2600), 0.9], [tick(173, 4200), 0.8, 0.07],
    [wind(0.16, () => 3000, 0.8, (t) => swell(t / 0.16, 0.4), 175), 0.6, 0.08],
    [bell(1.2, 2093, 0.3), 0.9, 0.24], [bell(1.2, 2637, 0.26), 0.7, 0.25]),
  sparkle: () => mix(1.6, ...[2093, 2637, 3136, 2794, 3520, 4186, 3951, 5274].map((hertz, i) => [bell(0.8, hertz, 0.13), 0.8 - i * 0.05, i * 0.085])),
  levelup: () => mix(1.1, ...[523.25, 659.26, 783.99, 1046.5].map((hertz, i) => [
    fill(i === 3 ? 0.6 : 0.13, (t) => [1, 3, 5].reduce((sum, n) => sum + Math.sin(2 * Math.PI * hertz * n * t) / n ** 1.3, 0) * attack(t, 0.004) * (i === 3 ? decay(t, 0.2) : attack(0.13 - t, 0.02))), 1, i * 0.12])),
  countdown: () => mix(3.6, ...[0, 1, 2, 3].map((at) => [
    sweep(at === 3 ? 0.55 : 0.16, () => (at === 3 ? 1318.5 : 659.3), (t) => attack(t, 0.004) * attack((at === 3 ? 0.55 : 0.16) - t, 0.03)), 1, at])),
  echohit: () => echoes(mix(0.6,
    [saturate(sweep(0.6, (t) => 52 + 120 * decay(t, 0.035), (t) => attack(t, 0.0015) * decay(t, 0.15)), 4)],
    [wind(0.3, (t) => 300 + 1500 * decay(t, 0.03), 0.8, (t) => attack(t, 0.001) * decay(t, 0.05), 201), 0.9]), 2.6, 0.36, 0.5),
  suckin: () => mix(1.2,
    [wind(1.2, (t) => 400 + 5200 * (t / 1.2) ** 3, 0.9, (t) => (t / 1.16) ** 3.2 * attack(1.2 - t, 0.025), 203)],
    [sweep(1.2, (t) => 90 + 260 * (t / 1.2) ** 3, (t) => (t / 1.16) ** 3.5 * attack(1.2 - t, 0.025)), 0.5]),
  trailer: () => room(mix(2.2,
    [brass(2.2, (t) => 55 * (1 + 0.02 * decay(t, 0.05)), (t) => attack(t, 0.05) * (t < 0.35 ? 1 : decay(t - 0.35, 0.55)), 1.6)],
    [brass(2.2, () => 55.35, (t) => attack(t, 0.07) * (t < 0.35 ? 1 : decay(t - 0.35, 0.5)), 1.4), 0.8],
    [brass(2.2, () => 82.5, (t) => attack(t, 0.06) * (t < 0.35 ? 1 : decay(t - 0.35, 0.45)), 1.4), 0.5]).map((x) => Math.tanh(x * 0.9)), 2.8, 0.4, 0.16, 205),
  riserhit: () => mix(3.6,
    [wind(2.2, (t) => 260 * 2 ** (t * 2), 1.8, (t) => (t / 2.2) ** 2.2 * attack(2.2 - t, 0.012), 207), 0.9],
    [sweep(2.2, (t) => 98 * 2 ** (t * 1.36), (t) => (t / 2.2) ** 2 * attack(2.2 - t, 0.012)), 0.24],
    [saturate(sweep(1.4, (t) => 40 + 110 * decay(t, 0.05), (t) => attack(t, 0.0015) * decay(t, 0.36)), 3.5), 1, 2.2],
    [wind(1.2, (t) => 220 + 1600 * decay(t, 0.08), 0.8, (t) => attack(t, 0.001) * decay(t, 0.22), 209), 1, 2.2]),
  boing: () => sweep(0.9, (t) => 150 + 210 * Math.min(1, t / 0.5) + (95 * decay(t, 0.32)) * Math.sin(2 * Math.PI * (11 + 9 * t) * t), (t) => attack(t, 0.003) * decay(t, 0.24))
    .map((x) => x + 0.45 * Math.tanh(4 * x)),
  trombone: () => mix(3.3, ...[[0, 0.42, 293.66], [0.5, 0.42, 277.18], [1, 0.42, 261.63], [1.5, 1.7, 246.94]].map(([at, length, hertz], i) => [
    brass(length, (t) => hertz * (1 - 0.035 * decay(t, 0.04)) * (i === 3 ? (1 - 0.05 * Math.max(0, t - 0.5)) * (1 + 0.022 * Math.sin(2 * Math.PI * 5.2 * t) * attack(t, 0.4)) : 1),
      (t) => attack(t, 0.045) * attack(length - t, i === 3 ? 0.5 : 0.07) * (0.75 + 0.25 * decay(t, 0.12))), 1, at])),
  slide: () => mix(1.3,
    [sweep(1.3, (t) => (1750 - 1250 * (t / 1.3) ** 1.15) * (1 + 0.012 * Math.sin(2 * Math.PI * 7 * t)), (t) => attack(t, 0.03) * attack(1.3 - t, 0.12))],
    [wind(1.3, (t) => 1750 - 1250 * (t / 1.3) ** 1.15, 4, (t) => attack(t, 0.03) * attack(1.3 - t, 0.12), 211), 0.35]),
  punch: () => mix(0.45,
    [wind(0.11, (t) => 700 + 9000 * t, 1, (t) => swell(t / 0.11, 0.75), 213), 0.35],
    [saturate(sweep(0.33, (t) => 65 + 210 * decay(t, 0.014), (t) => attack(t, 0.0008) * decay(t, 0.055)), 3), 1, 0.1],
    [wind(0.14, (t) => 700 + 1900 * decay(t, 0.012), 0.8, (t) => attack(t, 0.0005) * decay(t, 0.02), 215), 1.5, 0.1]),
  chime: () => mix(2.6, ...Array.from({ length: 15 }, (_, i) => [
    bell(1.3, 1046.5 * 2 ** ([0, 2, 4, 7, 9][i % 5] / 12 + Math.floor(i / 5)), 0.22 + (i % 3) * 0.05, [[1, 1, 1], [2.76, 0.3, 0.5], [5.4, 0.1, 0.25]]), 0.8 - i * 0.03, 0.07 * i + 0.012 * ((i * 7) % 3)])),
  rip: () => {
    const next = noise(217);
    let crack = 0;
    const tear = fill(0.75, (t) => {
      if (Math.abs(next()) > 0.988 - 0.012 * (t / 0.75)) crack = 1;
      crack *= 0.985;
      return (0.35 + 0.65 * crack) * (0.55 + 0.45 * (t / 0.75)) * attack(t, 0.02) * attack(0.75 - t, 0.03);
    });
    const paper = wind(0.75, (t) => 2300 + 2600 * (t / 0.75), 0.55, () => 1, 219);
    return tear.map((x, i) => x * paper[i]);
  },
  buzz: () => mix(1.5, ...[0, 0.75].map((at) => [
    fill(0.5, (t) => {
      const beat = 2 * Math.PI * 172 * t;
      return (Math.tanh(3 * Math.sin(beat)) + 0.5 * Math.sin(beat * 2 + 0.4) + 0.3 * Math.sign(Math.sin(beat * 3))) * attack(t, 0.03) * attack(0.5 - t, 0.05) * (0.85 + 0.15 * Math.sin(2 * Math.PI * 21 * t));
    }), 1, at])),
  thunder: () => {
    const next = noise(221);
    const rolls = Array.from({ length: 15 }, (_, i) => [
      wind(1.1, (t) => 70 + 170 * decay(t, 0.2) + 30 * Math.abs(next()), 0.6, (t) => attack(t, 0.05) * decay(t, 0.3), 230 + i), (0.5 + 0.5 * Math.abs(next())) * decay(i, 8), 0.18 + i * 0.17 + 0.06 * next()]);
    return mix(4,
      [wind(0.7, (t) => 350 + 3200 * decay(t, 0.09), 0.6, (t) => attack(t, 0.002) * decay(t, 0.13) * (0.6 + 0.4 * Math.sign(Math.sin(2 * Math.PI * 27 * t + 5 * Math.sin(40 * t)))), 223), 0.4],
      ...rolls.map(([part, gain, at]) => [part, gain * 1.6, at])).map((x, i) => Math.tanh(x * 5) * attack(4 - i / RATE, 0.8));
  },
  applause: () => {
    const next = noise(251);
    // Fifty people, each with a speed and a pair of hands of their own.
    return mix(3.5, ...Array.from({ length: 50 }, (_, person) => {
      const pace = 0.19 + 0.09 * Math.abs(next());
      const hands = clap(300 + person, 900 + 1500 * Math.abs(next()));
      const near = 0.35 + 0.65 * Math.abs(next());
      const from = 0.35 * Math.abs(next());
      const until = 2.5 + 0.9 * Math.abs(next());
      return Array.from({ length: Math.floor((until - from) / pace) }, (_, i) => {
        const at = from + i * pace + 0.018 * next();
        return [hands, near * attack(at, 0.5) * attack(3.4 - at, 1.1) * (0.8 + 0.2 * next()), Math.max(0, at)];
      });
    }).flat()).map((x) => Math.tanh(x * 2.5));
  },
  bleep: () => sweep(0.8, () => 1000, (t) => attack(t, 0.004) * attack(0.8 - t, 0.004)),
};

/** Sounds that are nearly all bass, and how strong their overtones are. */
const PHONE_SHARE = { boom: 0.4, drop: 0.35, thud: 0.4, heartbeat: 0.35, suspense: 0.3, echohit: 0.35, explosion: 0.35, punch: 0.3, trailer: 0.3, riserhit: 0.3 };

/** Mono, 16 bit, no higher than -3 dB and no louder than -14 dB on average, with the last 5 ms faded so nothing ends in a click. */
function wav(sound) {
  const top = sound.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  const average = Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length);
  const gain = Math.min(0.7079 / top, 0.2 / average);
  const data = Buffer.alloc(sound.length * 2);
  sound.forEach((x, i) => data.writeInt16LE(Math.round(x * gain * attack((sound.length - 1 - i) / RATE, 0.005) * 32_767), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

mkdirSync(folder, { recursive: true });
for (const [name, make] of Object.entries(SOUNDS)) {
  if (RECORDED.includes(name)) throw new Error(`${name} is a recording. Give the new sound another name.`);
  const sound = PHONE_SHARE[name] ? forPhones(make(), PHONE_SHARE[name]) : make();
  writeFileSync(`${folder}${name}.wav`, wav(sound));
  const level = Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length) / sound.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  console.log(`${name.padEnd(13)} ${(sound.length / RATE).toFixed(2)} s, average ${(20 * Math.log10(level)).toFixed(1)} dB under the peak`);
}
