/**
 * Makes the sound effects that ship with the app: `node packages/media-local/scripts/make-sounds.mjs`.
 * Every sound is calculated here, so nobody else holds rights in them. The same input always gives the same files.
 */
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
    [saturate(sweep(1.4, (t) => 34 + 80 * decay(t, 0.07), (t) => attack(t, 0.002) * decay(t, 0.35)), 3)]),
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
  bleep: () => sweep(0.8, () => 1000, (t) => attack(t, 0.004) * attack(0.8 - t, 0.004)),
};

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
  const sound = make();
  writeFileSync(`${folder}${name}.wav`, wav(sound));
  const level = Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length) / sound.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  console.log(`${name.padEnd(13)} ${(sound.length / RATE).toFixed(2)} s, average ${(20 * Math.log10(level)).toFixed(1)} dB under the peak`);
}
