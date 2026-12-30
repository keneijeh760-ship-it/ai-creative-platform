// The measuring part of the edit study. Pure: numbers in, numbers out. See study.mjs for how to run it.

const median = (values) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[sorted.length >> 1];
};
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const round = (value, places = 3) => Number(value.toFixed(places));

/** Mean difference of two grey pictures, from 0 to 1. */
function difference(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length / 255;
}

/** How far the middle picture is from an even mix of the other two. */
function mixError(a, middle, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(middle[i] - (a[i] + b[i]) / 2);
  return sum / a.length / 255;
}

function shrink(picture, width, height) {
  const [w, h] = [width >> 1, height >> 1];
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const at = 2 * y * width + 2 * x;
      out[y * w + x] = (picture[at] + picture[at + 1] + picture[at + width] + picture[at + width + 1]) / 4;
    }
  return { picture: out, width: w, height: h };
}

/** Moves b onto a. Returns the picture and which pixels are inside it. */
function warp(b, width, height, { scale, x, y }) {
  const out = new Float32Array(width * height).fill(NaN);
  const [cx, cy] = [(width - 1) / 2, (height - 1) / 2];
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) {
      const u = (col - cx) * scale + cx + x;
      const v = (row - cy) * scale + cy + y;
      if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) continue;
      const [iu, iv] = [Math.floor(u), Math.floor(v)];
      const [fu, fv] = [u - iu, v - iv];
      const at = iv * width + iu;
      out[row * width + col] = (b[at] * (1 - fu) + b[at + 1] * fu) * (1 - fv) + (b[at + width] * (1 - fu) + b[at + width + 1] * fu) * fv;
    }
  return out;
}

function likeness(a, b) {
  let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    if (Number.isNaN(b[i])) continue;
    n++;
    sa += a[i];
    sb += b[i];
    saa += a[i] * a[i];
    sbb += b[i] * b[i];
    sab += a[i] * b[i];
  }
  if (n < a.length * 0.3) return 0;
  const spread = (saa - (sa * sa) / n) * (sbb - (sb * sb) / n);
  return spread <= 1 ? 0 : (sab - (sa * sb) / n) / Math.sqrt(spread);
}

function solve(m, v) {
  const n = v.length;
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best], v[i], v[best]] = [m[best], m[i], v[best], v[i]];
    if (Math.abs(m[i][i]) < 1e-6) return null;
    for (let r = i + 1; r < n; r++) {
      const factor = m[r][i] / m[i][i];
      for (let c = i; c < n; c++) m[r][c] -= factor * m[i][c];
      v[r] -= factor * v[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let c = i + 1; c < n; c++) v[i] -= m[i][c] * v[c];
    v[i] /= m[i][i];
  }
  return v;
}

function refine(a, b, width, height, start, rounds) {
  let move = { ...start };
  const [cx, cy] = [(width - 1) / 2, (height - 1) / 2];
  for (let round = 0; round < rounds; round++) {
    const moved = warp(b, width, height, move);
    const m = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
    const v = [0, 0, 0, 0];
    for (let row = 1; row < height - 1; row++)
      for (let col = 1; col < width - 1; col++) {
        const at = row * width + col;
        const gx = (moved[at + 1] - moved[at - 1]) / 2;
        const gy = (moved[at + width] - moved[at - width]) / 2;
        const error = a[at] - moved[at];
        if (Number.isNaN(gx + gy + error)) continue;
        // Captions, people and logos move on their own, so a pixel that disagrees a lot counts less.
        const weight = 1 / (1 + (error / 20) ** 2);
        const slope = [gx * (col - cx) + gy * (row - cy), gx, gy, 1];
        for (let i = 0; i < 4; i++) {
          v[i] += weight * slope[i] * error;
          for (let j = 0; j < 4; j++) m[i][j] += weight * slope[i] * slope[j];
        }
      }
    const step = solve(m, v);
    if (!step) break;
    move = { scale: clamp(move.scale * (1 + step[0]), 0.3, 3), x: move.x + step[1] * move.scale, y: move.y + step[2] * move.scale };
    if (Math.abs(step[0]) < 1e-5 && Math.abs(step[1]) + Math.abs(step[2]) < 1e-3) break;
  }
  return move;
}

/**
 * How the picture grew and moved from a to b. `scale` above 1 is a zoom in, `x` and `y` are shares of the frame,
 * `match` is how alike the two are once the move is taken out: near 1 means the same scene.
 */
export function movement(a, b, width, height, scales = [1]) {
  const levels = [{ a: Float32Array.from(a), b: Float32Array.from(b), width, height }];
  while (levels.length < 3) {
    const last = levels.at(-1);
    const small = shrink(last.a, last.width, last.height);
    levels.push({ a: small.picture, b: shrink(last.b, last.width, last.height).picture, width: small.width, height: small.height });
  }
  let best = null;
  for (const scale of scales) {
    let move = { scale, x: 0, y: 0 };
    for (let i = levels.length - 1; i >= 0; i--) {
      const level = levels[i];
      move = refine(level.a, level.b, level.width, level.height, move, 10);
      if (i > 0) move = { scale: move.scale, x: move.x * 2, y: move.y * 2 };
    }
    const match = likeness(levels[0].a, warp(levels[0].b, width, height, move));
    if (!best || match > best.match) best = { scale: move.scale, x: move.x / width, y: move.y / height, match };
  }
  return best;
}

/**
 * @param frames grey pictures, one after another, `stats` holds the mean brightness, spread, saturation and warmth of each.
 */
export function analysePicture({ frames, stats, width, height, fps }) {
  const count = frames.length;
  const time = (frame) => round(frame / fps);
  const span = (seconds) => Math.max(1, Math.round(seconds * fps));
  const change = new Float32Array(count);
  for (let i = 1; i < count; i++) change[i] = difference(frames[i - 1], frames[i]);

  // Hard cuts: one step that is far larger than the steps around it.
  const usual = (i) => {
    const near = [];
    for (let k = Math.max(1, i - span(0.5)); k <= Math.min(count - 1, i + span(0.5)); k++) if (Math.abs(k - i) > 1) near.push(change[k]);
    return median(near);
  };
  const peaks = [];
  for (let i = 1; i < count; i++) {
    const around = usual(i);
    // Steps of much the same size right before or after it make this one part of a gradual change.
    const gradual = [change.slice(i + 1, i + 4), change.slice(Math.max(1, i - 3), i)].some((near) => near.length === 3 && Math.min(...near) > 0.4 * change[i]);
    if (!gradual && change[i] > 0.018 && change[i] > 3 * around + 0.008) peaks.push({ frame: i, change: change[i], ratio: change[i] / (around + 0.002) });
  }
  const groups = [];
  for (const peak of peaks) {
    const last = groups.at(-1);
    if (last && peak.frame - last.at(-1).frame <= span(0.14)) last.push(peak);
    else groups.push([peak]);
  }

  const events = [];
  for (const group of groups) {
    const [first, last] = [group[0].frame, group.at(-1).frame];
    const [before, after] = [frames[Math.max(0, first - 1)], frames[Math.min(count - 1, last)]];
    const top = group.reduce((a, b) => (b.change > a.change ? b : a));
    const light = [];
    for (let i = first; i <= last; i++) light.push(stats[i].light);
    const [lightBefore, lightAfter] = [stats[Math.max(0, first - 1)].light, stats[last].light];
    const flash = Math.max(...light) - Math.max(lightBefore, lightAfter) > 0.12;
    const event = { start: time(first), end: time(last), frame: top.frame, time: time(top.frame), change: round(top.change), sure: top.change > 0.07 && top.ratio > 5 };
    if (group.length > 1 && difference(before, after) < 0.35 * top.change) {
      events.push({ ...event, end: time(last - 1), kind: 'flash', sure: false, note: 'The picture before and after is the same: a flash, a glitch or a few other frames, not a cut' });
      continue;
    }
    const same = movement(before, after, width, height, [1, 1.12, 1.3, 1.6, 0.9, 0.77, 0.62]);
    if (same.match > 0.8) {
      event.sameScene = { zoom: round(same.scale, 2), x: round(same.x, 2), y: round(same.y, 2), match: round(same.match, 2) };
      event.note = Math.abs(same.scale - 1) > 0.03 ? `Same scene, ${same.scale > 1 ? 'closer' : 'wider'}: ${round(same.scale, 2)} times` : 'Same scene, same size: a jump cut, or a quick movement';
    }
    if (flash) event.note = `Bright flash on the cut. ${event.note ?? ''}`.trim();
    events.push({ ...event, kind: group.length > 2 ? 'busy' : 'cut', start: group.length > 2 ? event.start : time(top.frame), end: group.length > 2 ? event.end : time(top.frame) });
  }

  // Dips: the frame is almost one flat black or white.
  const flat = (i) => stats[i].spread < 0.035 && (stats[i].light < 0.06 || stats[i].light > 0.94);
  for (let i = 0; i < count; i++) {
    if (!flat(i)) continue;
    let end = i;
    while (end + 1 < count && flat(end + 1)) end++;
    const inFlash = events.find((event) => event.kind === 'flash' && event.start <= time(end) && event.end >= time(i));
    if (inFlash) inFlash.note = `Flash of ${stats[i].light < 0.5 ? 'black' : 'white'} inside one shot`;
    else events.push({ kind: 'dip', frame: (i + end) >> 1, start: time(i), end: time(end), sure: true, note: `${stats[i].light < 0.5 ? 'Black' : 'White'} frame${i === 0 ? ' at the start' : end === count - 1 ? ' at the end' : ''}` });
    i = end;
  }

  // Soft transitions: the picture before and after differ, with no single large step between them.
  const soft = [];
  const hard = [...events];
  for (const half of [0.12, 0.25, 0.5, 0.8].map(span)) {
    for (let i = half; i + half < count; i++) {
      const [from, to] = [i - half, i + half];
      if (hard.some((event) => event.end * fps >= from - 1 && event.start * fps <= to + 1)) continue;
      const total = difference(frames[from], frames[to]);
      if (total < 0.06) continue;
      const share = mixError(frames[from], frames[i], frames[to]) / total;
      if (share > 0.32) soft.push({ from, to, share, total, mixed: false });
      else soft.push({ from, to, share, total, mixed: true });
    }
  }
  // The clearest window first. A longer one that overlaps it says the same thing again.
  soft.sort((a, b) => b.total * (1 - b.share) - a.total * (1 - a.share));
  const kept = [];
  for (const item of soft) {
    if (kept.some((other) => item.from <= other.to + span(0.2) && item.to >= other.from - span(0.2))) continue;
    kept.push(item);
    const moved = movement(frames[item.from], frames[item.to], width, height, [1, 1.2, 0.83]);
    if (moved.match > 0.72) continue; // The same scene, so this is a zoom or a camera movement. It is in `moves`.
    // Trim the ends to where the change really happens.
    const steps = change.slice(item.from + 1, item.to + 1);
    const level = 0.3 * Math.max(...steps);
    const first = steps.findIndex((step) => step > level);
    let last = steps.length - 1;
    while (last > first && steps[last] <= level) last--;
    let [start, end] = [item.from + first, item.from + last + 1];
    // The window that fits best can be shorter than the change, so follow it outwards.
    const free = (frame) => frame > 0 && frame < count && change[frame] > level && !events.some((event) => event.start * fps <= frame + 0.5 && event.end * fps >= frame - 0.5);
    while (item.from + first - start < span(0.8) && free(start - 1)) start--;
    while (end - item.from - last < span(0.8) && free(end)) end++;
    if (events.some((event) => event.kind !== 'cut' && event.kind !== 'busy' && event.start < time(end) && event.end > time(start))) continue;
    // A whip, a slide or a zoom with blur speeds up into a cut and slows down after it.
    const cut = !item.mixed && end - start <= span(0.4) && events.find((event) => ['cut', 'busy'].includes(event.kind) && event.start - time(end) <= 0.12 && time(start) - event.end <= 0.12);
    if (cut) {
      Object.assign(cut, { kind: 'busy', start: Math.min(cut.start, time(start)), end: Math.max(cut.end, time(end)), note: 'Fast movement into or out of the cut: probably a whip, a slide or a zoom with blur' });
      continue;
    }
    events.push({
      // People and cameras that move do this too, so a long one does not count as a new shot.
      kind: item.mixed || end - start <= span(0.6) ? 'soft' : 'slow',
      frame: (start + end) >> 1,
      start: time(start),
      end: time(end),
      change: round(item.total),
      sure: false,
      note: item.mixed ? 'The middle is a mix of both pictures: probably a dissolve' : 'A gradual change that is not a plain mix: a slide, a wipe, a zoom, or people and cameras that move',
    });
  }
  events.sort((a, b) => a.start - b.start);

  // Shots lie between the events that change the picture.
  const borders = events.filter((event) => ['cut', 'busy', 'soft'].includes(event.kind) || (event.kind === 'dip' && event.start > 0 && event.end < time(count - 1)));
  const edges = [0, ...borders.map((event) => Math.round(((event.start + event.end) / 2) * fps)), count].filter((edge, i, all) => i === 0 || edge > all[i - 1]);
  const shots = edges.slice(0, -1).map((start, i) => {
    const end = edges[i + 1];
    const mean = (key) => {
      let sum = 0;
      for (let k = start; k < end; k++) sum += stats[k][key];
      return round(sum / (end - start), 2);
    };
    return { start: time(start), end: time(end), seconds: round((end - start) / fps, 2), light: mean('light'), contrast: mean('spread'), saturation: mean('saturation'), warmth: mean('warmth') };
  });

  // Zooms and drifts inside each shot, in steps of a tenth of a second.
  const step = span(0.1);
  const moves = [];
  const zoomLine = [];
  shots.forEach((shot, index) => {
    const inside = borders.filter((event) => event.end >= shot.start && event.start <= shot.end);
    const from = Math.max(Math.round(shot.start * fps), ...inside.filter((event) => event.start <= shot.start + 1 / fps).map((event) => Math.round(event.end * fps)));
    const to = Math.min(Math.round(shot.end * fps) - 1, ...inside.filter((event) => event.end >= shot.end - 1 / fps).map((event) => Math.round(event.start * fps) - 1));
    const track = [];
    for (let i = from; i + step <= to; i += step) {
      const found = movement(frames[i], frames[i + step], width, height);
      const good = found.match > 0.85;
      track.push({ at: i, scale: good ? Math.log(found.scale) : 0, x: good ? found.x : 0, y: good ? found.y : 0 });
    }
    let zoom = 0;
    for (const item of track) {
      zoom += item.scale;
      zoomLine.push({ time: time(item.at + step), zoom: round(Math.exp(zoom), 3) });
    }
    const perSecond = fps / step;
    let run = [];
    const close = () => {
      // The speed is smoothed over three steps, which adds a step without movement at each end.
      const usualStep = 0.3 * Math.abs(median(run.map((item) => item.scale)));
      while (run.length && Math.abs(run[0].scale) < usualStep) run.shift();
      while (run.length && Math.abs(run.at(-1).scale) < usualStep) run.pop();
      const total = run.reduce((sum, item) => sum + item.scale, 0);
      if (run.length >= 2 && Math.abs(total) > 0.03) {
        const last = run.at(-1).at + step;
        moves.push({ kind: total > 0 ? 'zoom in' : 'zoom out', shot: index + 1, start: time(run[0].at), end: time(last), times: round(Math.exp(total), 2), perSecond: round((total * fps) / (last - run[0].at), 2) });
      }
      run = [];
    };
    track.forEach((item, i) => {
      const near = track.slice(Math.max(0, i - 1), i + 2);
      const speed = (near.reduce((sum, other) => sum + other.scale, 0) / near.length) * perSecond;
      if (Math.abs(speed) < 0.02 || (run.length && Math.sign(speed) !== run.sign)) close();
      if (Math.abs(speed) >= 0.02) {
        run.push(item);
        run.sign = Math.sign(speed);
      }
    });
    close();
    if (track.length >= 4) {
      for (const [axis, names] of [['x', ['moves right', 'moves left']], ['y', ['moves down', 'moves up']]]) {
        const total = track.reduce((sum, item) => sum + item[axis], 0);
        const mean = total / track.length;
        const shake = Math.sqrt(track.reduce((sum, item) => sum + (item[axis] - mean) ** 2, 0) / track.length);
        if (Math.abs(total) > 0.05) moves.push({ kind: `picture ${names[total > 0 ? 0 : 1]}`, shot: index + 1, start: time(from), end: time(to), share: round(Math.abs(total), 2) });
        const turns = track.filter((item, i) => i > 0 && Math.sign(item[axis] - mean) !== Math.sign(track[i - 1][axis] - mean)).length / (track.length - 1);
        if (shake > 0.006 && turns > 0.35) moves.push({ kind: `shakes ${axis === 'x' ? 'sideways' : 'up and down'}`, shot: index + 1, start: time(from), end: time(to), share: round(shake, 3) });
      }
    }
  });

  // Nothing moves: a photo, a freeze frame or a title card.
  const still = [];
  for (let i = 1; i < count; i++) {
    if (change[i] > 0.0012) continue;
    let end = i;
    while (end + 1 < count && change[end + 1] <= 0.0012) end++;
    if (end - i + 1 >= span(0.3)) still.push({ start: time(i - 1), end: time(end) });
    i = end;
  }
  let repeated = 0;
  for (let i = 1; i < count; i++) if (change[i] < 0.0004) repeated++;
  return { events, shots, moves, still, repeatedFrames: round(repeated / Math.max(1, count - 1), 2), change: [...change], zoomLine };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j], im[i], im[j]] = [re[j], re[i], im[j], im[i]];
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size;
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos(angle * k), Math.sin(angle * k)];
      for (let i = k; i < n; i += size) {
        const j = i + size / 2;
        const [r, m] = [re[j] * c - im[j] * s, re[j] * s + im[j] * c];
        re[j] = re[i] - r;
        im[j] = im[i] - m;
        re[i] += r;
        im[i] += m;
      }
    }
  }
}

/** Loudness every 10 ms, the moments where a sound starts, and the tempo. `samples` are 16-bit, one channel. */
export function analyseSound(samples, rate) {
  const hop = Math.round(rate / 100);
  const size = 1024;
  const count = Math.floor(samples.length / hop);
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const [loud, flux, tone, lows] = [0, 1, 2, 3].map(() => new Float32Array(count));
  let past = new Float32Array(size / 2);
  const [re, im] = [new Float32Array(size), new Float32Array(size)];
  for (let i = 0; i < count; i++) {
    let energy = 0;
    for (let k = i * hop; k < (i + 1) * hop; k++) energy += (samples[k] / 32768) ** 2;
    loud[i] = 10 * Math.log10(energy / hop + 1e-9);
    const from = i * hop + (hop >> 1) - (size >> 1);
    for (let k = 0; k < size; k++) {
      re[k] = ((samples[from + k] ?? 0) / 32768) * window[k];
      im[k] = 0;
    }
    fft(re, im);
    const now = new Float32Array(size / 2);
    let [rise, all, weighted, low] = [0, 0, 0, 0];
    for (let k = 1; k < size / 2; k++) {
      const power = Math.hypot(re[k], im[k]);
      now[k] = Math.log1p(20 * power);
      rise += Math.max(0, now[k] - past[k]);
      all += power;
      weighted += power * k;
      if ((k * rate) / size < 200) low += power;
    }
    flux[i] = i === 0 ? 0 : rise / (size / 2);
    tone[i] = all > 0 ? ((weighted / all) * rate) / size : 0;
    lows[i] = all > 0 ? low / all : 0;
    past = now;
  }

  const onsets = [];
  const strongest = flux.reduce((a, b) => Math.max(a, b), 0);
  let last = -100;
  for (let i = 1; i < count; i++) {
    const near = Array.from(flux.slice(Math.max(0, i - 15), i + 16));
    const mean = near.reduce((a, b) => a + b, 0) / near.length;
    if (flux[i] < 0.06 * strongest || flux[i] < 0.02 || flux[i] < 1.8 * mean || i - last < 6) continue;
    if (Math.max(...flux.slice(Math.max(0, i - 3), i + 4)) > flux[i]) continue;
    last = i;
    const before = Math.max(...loud.slice(Math.max(0, i - 8), Math.max(1, i - 2)));
    const slice = (list) => list.slice(i, i + 8).reduce((a, b) => a + b, 0) / Math.min(8, count - i);
    // The analysis window opens before the sound starts, so take the moment where the loudness goes up most.
    let start = i;
    let most = 0;
    for (let k = Math.max(1, i - 2); k <= Math.min(count - 1, i + 3); k++) if (loud[k] - loud[k - 1] > most) [most, start] = [loud[k] - loud[k - 1], k];
    let end = start;
    const peak = Math.max(...loud.slice(start, start + 8));
    while (end + 1 < count && loud[end + 1] > peak - 20) end++;
    if (peak - before < 0.5) continue; // Sounds that stop suddenly also click.
    onsets.push({ time: round(start / 100, 2), strength: round(flux[i] / strongest, 2), jumpDb: round(peak - before, 1), toneHz: Math.round(slice(tone)), lowShare: round(slice(lows), 2), seconds: round((end - start + 1) / 100, 2) });
  }

  // Tempo: the delay at which the starts of sounds repeat best.
  let tempo = null;
  if (count > 400 && onsets.length >= 6) {
    const mean = flux.reduce((a, b) => a + b, 0) / count;
    const centred = flux.map((value) => value - mean);
    const smooth = centred.map((value, i) => ((centred[i - 1] ?? 0) + 2 * value + (centred[i + 1] ?? 0)) / 4);
    const match = (lag) => {
      let sum = 0;
      for (let i = 0; i + lag < count; i++) sum += smooth[i] * smooth[i + lag];
      return sum / (count - lag);
    };
    const zero = match(0);
    let best = { score: 0, period: 0 };
    for (let bpm = 70; bpm <= 180; bpm += 0.5) {
      const period = 6000 / bpm;
      const at = (beats) => {
        const lag = period * beats;
        const low = Math.floor(lag);
        return match(low) * (1 - (lag - low)) + match(low + 1) * (lag - low);
      };
      const score = (at(1) + at(2) + at(4)) / 3 / zero;
      if (score > best.score) best = { score, period, bpm };
    }
    if (best.score > 0.1) {
      let phase = { sum: -Infinity, offset: 0 };
      for (let offset = 0; offset < best.period; offset++) {
        let sum = 0;
        for (let at = offset; at < count; at += best.period) sum += smooth[Math.round(at)] ?? 0;
        if (sum > phase.sum) phase = { sum, offset };
      }
      tempo = { bpm: best.bpm, firstBeat: round(phase.offset / 100, 2), certainty: round(best.score, 2) };
    }
  }
  return { loud: [...loud], onsets, tempo };
}

/** Whether changes of the picture land on sounds more often than they would by chance. */
export function compareTimes(times, marks, seconds, near = 0.06) {
  const rows = times.map((time) => {
    const mark = marks.reduce((best, at) => (best === null || Math.abs(at - time) < Math.abs(best - time) ? at : best), null);
    return { time, nearest: mark, off: mark === null ? null : round(mark - time) };
  });
  const hits = rows.filter((row) => row.off !== null && Math.abs(row.off) <= near).length;
  let covered = 0;
  let reached = 0;
  for (const mark of [...marks].sort((a, b) => a - b)) {
    covered += Math.max(0, Math.min(seconds, mark + near) - Math.max(reached, mark - near));
    reached = Math.max(reached, mark + near);
  }
  return { hits, of: times.length, share: times.length ? round(hits / times.length, 2) : null, byChance: round(covered / seconds, 2), rows };
}
