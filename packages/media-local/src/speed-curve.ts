/** Speed that changes inside a clip, and clips that play backwards. Pure, because both apps and the interface go by it. */
import { OUTPUT_RATE, type Stereo, type TimeStretch } from './resample';

export interface SpeedPoint {
  /** Place in the piece of the source, from 0 to 1. */
  at: number;
  speed: number;
}

/** What a copy with its own speed was made from. */
export interface Retiming {
  fromSeconds: number;
  /** Length of the piece of the source. */
  seconds: number;
  points?: SpeedPoint[];
  backwards?: boolean;
}

export const CURVE_SPEED = { min: 0.2, max: 8 };
export const MOST_CURVE_POINTS = 12;
/** The sound is held in memory while the copy is made. */
export const MOST_RETIMED_SECONDS = 300;
/** Closest two points can be. */
export const POINT_GAP = 0.02;

const curve = (id: string, label: string, ...points: [at: number, speed: number][]) => ({ id, label, points: points.map(([at, speed]): SpeedPoint => ({ at, speed })) });

export const SPEED_CURVES = [
  curve('slow_middle', 'Slow in the middle', [0, 2.5], [0.3, 2.5], [0.42, 0.4], [0.58, 0.4], [0.7, 2.5], [1, 2.5]),
  curve('fast_middle', 'Fast in the middle', [0, 0.6], [0.3, 0.6], [0.45, 4], [0.55, 4], [0.7, 0.6], [1, 0.6]),
  curve('short_slow', 'Short slow moment', [0, 5], [0.4, 5], [0.47, 0.3], [0.53, 0.3], [0.6, 5], [1, 5]),
  curve('waves', 'Fast and slow in turns', [0, 0.6], [0.2, 3], [0.4, 0.6], [0.6, 3], [0.8, 0.6], [1, 3]),
  curve('fast_start', 'Fast start', [0, 5], [0.3, 4], [0.55, 1], [1, 1]),
  curve('fast_end', 'Fast end', [0, 1], [0.45, 1], [0.7, 4], [1, 5]),
];

export const FLAT_CURVE: SpeedPoint[] = [{ at: 0, speed: 1 }, { at: 0.5, speed: 1 }, { at: 1, speed: 1 }];

/** Speed at a place in the piece. It eases from each point to the next. */
export function curveSpeed(points: readonly SpeedPoint[] | undefined, at: number): number {
  if (!points?.length) return 1;
  const next = points.findIndex((point) => point.at >= at);
  if (next < 0) return points[points.length - 1]!.speed;
  const b = points[next]!;
  const a = points[next - 1];
  if (!a) return b.speed;
  const part = (at - a.at) / (b.at - a.at);
  return a.speed + (b.speed - a.speed) * part * part * (3 - 2 * part);
}

const STEPS = 2048;

export interface TimeMap {
  /** Length of the finished piece. */
  seconds: number;
  /** Time in the source that shows at a time of the copy. */
  sourceAt(seconds: number): number;
  /** The other way round. */
  copyAt(source: number): number;
}

/** Where every moment of a piece goes. Times outside it are held at its ends. */
export function timeMap({ fromSeconds, seconds, points, backwards }: Retiming): TimeMap {
  const step = seconds / STEPS;
  const spent = new Float64Array(STEPS + 1);
  // For something that plays backwards the curve still reads from what is seen first to what is seen last.
  for (let i = 0; i < STEPS; i++) spent[i + 1] = spent[i]! + step / curveSpeed(points, (i + 0.5) / STEPS);
  const total = spent[STEPS]!;
  const place = (time: number) => {
    if (time <= 0) return 0;
    if (time >= total) return seconds;
    let low = 0;
    let high = STEPS;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (spent[middle]! <= time) low = middle;
      else high = middle;
    }
    return (low + (time - spent[low]!) / (spent[high]! - spent[low]!)) * step;
  };
  const when = (into: number) => {
    const exact = Math.min(STEPS, Math.max(0, into / step));
    const low = Math.min(STEPS - 1, Math.floor(exact));
    return spent[low]! + (exact - low) * (spent[low + 1]! - spent[low]!);
  };
  return {
    seconds: total,
    sourceAt: (time) => (backwards ? fromSeconds + seconds - place(time) : fromSeconds + place(time)),
    copyAt: (source) => when(backwards ? fromSeconds + seconds - source : source - fromSeconds),
  };
}

export const isRetimed = ({ points, backwards }: Pick<Retiming, 'points' | 'backwards'>): boolean => backwards === true || (points?.some((point) => point.speed !== 1) ?? false);

/** What `TimeStretch` needs to play a piece of sound, forwards or backwards, along a curve. */
export function stretched(sound: Stereo, whole: number, retiming: Retiming, map: TimeMap): ConstructorParameters<typeof TimeStretch> {
  const { backwards, fromSeconds, seconds } = retiming;
  const place = (sample: number) => {
    const time = sample / OUTPUT_RATE;
    // Before and after the piece the time goes on at normal speed.
    const over = time < 0 ? time : Math.max(0, time - map.seconds);
    const source = map.sourceAt(time);
    return ((backwards ? fromSeconds + seconds - source : source - fromSeconds) + over) * OUTPUT_RATE;
  };
  const read = (from: number, count: number): Promise<Stereo> =>
    Promise.resolve(sound.map((side) => Float32Array.from({ length: count }, (_, i) => side[backwards ? whole - 1 - from - i : from + i] ?? 0)) as Stereo);
  return [place, read];
}

/** How many frames the copy has. */
export const retimedFrames = (seconds: number, fps: number): number => Math.max(1, Math.round(seconds * fps));

/** The piece of the original file that a clip shows, whether it plays that file or a copy that was made from it. */
export function shownPiece(clip: { assetId: string; inPoint: number; duration: number; speed: number; retimed?: Retiming & { assetId: string } }): { assetId: string; fromSeconds: number; seconds: number } {
  const { assetId, inPoint, duration, speed, retimed } = clip;
  const end = inPoint + duration * speed;
  if (!retimed) return { assetId, fromSeconds: inPoint, seconds: end - inPoint };
  const map = timeMap(retimed);
  const [from, to] = [map.sourceAt(inPoint), map.sourceAt(end)].sort((a, b) => a - b) as [number, number];
  return { assetId: retimed.assetId, fromSeconds: from, seconds: to - from };
}

export function parseRetiming(value: unknown): Retiming {
  const invalid = (): never => {
    throw new Error('Those speed settings are out of range.');
  };
  const { fromSeconds, seconds, points, backwards } = (value ?? {}) as Record<string, unknown>;
  if (typeof fromSeconds !== 'number' || !(fromSeconds >= 0 && fromSeconds <= 86_400) || typeof seconds !== 'number' || !(seconds > 0)) return invalid();
  if (seconds > MOST_RETIMED_SECONDS + 1e-6) throw new Error('This works for clips of up to 5 minutes. Split the clip first.');
  const retiming: Retiming = { fromSeconds, seconds };
  if (backwards !== undefined && typeof backwards !== 'boolean') return invalid();
  if (backwards) retiming.backwards = true;
  if (points !== undefined) {
    if (!Array.isArray(points) || points.length < 2 || points.length > MOST_CURVE_POINTS) return invalid();
    retiming.points = points.map((point) => {
      const { at, speed } = (point ?? {}) as Record<string, unknown>;
      if (typeof at !== 'number' || typeof speed !== 'number' || !(at >= 0 && at <= 1) || !(speed >= CURVE_SPEED.min && speed <= CURVE_SPEED.max)) return invalid();
      return { at, speed };
    });
    const { points: list } = retiming;
    if (list[0]!.at !== 0 || list[list.length - 1]!.at !== 1 || list.some((point, i) => i > 0 && point.at <= list[i - 1]!.at)) return invalid();
  }
  if (!isRetimed(retiming)) return invalid();
  return retiming;
}

export function retimedName(fileName: string, { points, backwards }: Pick<Retiming, 'points' | 'backwards'>, extension: 'mp4' | 'wav'): string {
  const kind = backwards ? (points ? 'backwards, speed curve' : 'backwards') : 'speed curve';
  return `${fileName.replace(/\.[^.]+$/, '').slice(0, 80)} (${kind}).${extension}`;
}
