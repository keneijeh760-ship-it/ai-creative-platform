import { runBinary } from './ffmpeg';
import { probeMedia } from './probe';
import { difference, findSceneCuts, LOOK } from './scene-cuts';

/** What can be measured in a finished video without knowing what it shows. */
export interface WatchedVideo {
  /** Of the whole video, in seconds. */
  length: number;
  /** How much of it was looked at, in seconds. */
  watched: number;
  cuts: number[];
  /** Of very short pieces right from the start, which are too close together to count as shots. */
  opening: { seconds: number; pieces: number } | null;
  upright: boolean;
  /** From the first to the last picture that is not dark, in seconds. An end card with a small logo counts as dark. */
  lit?: { from: number; to: number };
}

const FPS = 30;
const LONGEST_LOOK = 120;
/** Longer than this and it is a film or a recording, not a post. */
const LONGEST_VIDEO = 900;
/** With fewer cuts than one in this many seconds, nobody has edited it yet. */
const UNCUT = 12;
/** From one frame to the next, a new piece changes the picture at least this much. */
const NEW_PIECE = 0.05;
/** A fast opening has no piece longer than this, */
const LONGEST_PIECE = 0.45;
/** and it has at least this many of them. */
const OPENING_PIECES = 8;

/** Finds many tiny pieces in a row from the first frame on. `steps` is how much each frame differs from the one before. */
export function fastOpening(steps: readonly number[], fps: number): WatchedVideo['opening'] {
  let end = 0;
  let pieces = 0;
  for (const [frame, step] of steps.entries()) {
    if ((frame - end) / fps > LONGEST_PIECE) break;
    if (step < NEW_PIECE) continue;
    end = frame;
    pieces += 1;
  }
  return pieces >= OPENING_PIECES ? { seconds: end / fps, pieces } : null;
}

/** Of 255, over the whole picture. Scenes at night are brighter than this. */
const DARK = 8;

function litPart(frames: number, look: (frame: number) => Uint8Array): { from: number; to: number } | undefined {
  const lit = (frame: number) => {
    const bytes = look(frame);
    return bytes.reduce((sum, byte) => sum + byte, 0) / bytes.length >= DARK;
  };
  let first = 0;
  while (first < frames && !lit(first)) first += 1;
  let last = frames - 1;
  while (last > first && !lit(last)) last -= 1;
  return first < last ? { from: first / FPS, to: (last + 1) / FPS } : undefined;
}

/** Everything happens on this computer. Null when the file is no finished video. */
export async function watchVideo(path: string, signal?: AbortSignal): Promise<WatchedVideo | null> {
  const info = await probeMedia(path, { signal });
  const length = info.durationSeconds ?? 0;
  if (!info.width || !info.height || length < 3 || length > LONGEST_VIDEO) return null;
  const watched = Math.min(length, LONGEST_LOOK);
  const size = LOOK.width * LOOK.height * 3;
  const { stdout } = await runBinary('ffmpeg', ['-v', 'error', '-i', path, '-t', String(watched), '-an', '-sn', '-vf', `fps=${FPS},scale=${LOOK.width}:${LOOK.height}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { signal, maxBuffer: (watched * FPS + FPS) * size });
  const frames = Math.floor(stdout.length / size);
  const look = (frame: number) => stdout.subarray(frame * size, (frame + 1) * size);
  const cuts = await findSceneCuts(frames, 4, async (frame) => look(frame));
  const steps = Array.from({ length: Math.min(frames, 10 * FPS) }, (_, frame) => (frame === 0 ? 0 : difference(look(frame - 1), look(frame))));
  const lit = litPart(frames, look);
  return { length, watched, ...(lit ? { lit: { from: lit.from, to: watched < length ? length : lit.to } } : {}), cuts: cuts.map((frame) => frame / FPS), opening: fastOpening(steps, FPS), upright: info.height > info.width };
}

const middle = (values: number[]): number => [...values].sort((a, b) => a - b)[values.length >> 1]!;
const tenth = (value: number): string => String(Math.round(value * 10) / 10);

/** What the videos have in common, in plain words for the user and the assistant. Empty when none of them is edited. */
export function describeOwnStyle(videos: readonly WatchedVideo[]): string[] {
  const edited = videos.filter((video) => video.cuts.length >= 2 && video.watched / video.cuts.length <= UNCUT);
  if (edited.length === 0) return [];
  const most = (count: number) => count * 2 > edited.length;
  const openings = edited.map((video) => video.opening).filter((opening) => opening !== null);
  const paces = edited.map((video) => {
    const after = video.opening?.seconds ?? 0;
    const edges = [after, ...video.cuts.filter((cut) => cut > after), video.watched];
    return middle(edges.slice(1).map((edge, i) => edge - edges[i]!));
  });
  const upright = edited.filter((video) => video.upright).length;
  return [
    `Cuts about every ${tenth(middle(paces))} s`,
    ...(most(openings.length) ? [`Opens with a fast montage of tiny clips for about ${tenth(middle(openings.map((opening) => opening.seconds)))} seconds`] : []),
    `Videos are about ${Math.round(middle(edited.map((video) => video.length)))} seconds long`,
    ...(most(upright) ? ['Upright videos (9:16)'] : most(edited.length - upright) ? ['Wide videos'] : []),
  ];
}
