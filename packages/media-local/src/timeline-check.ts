/** Finds what anybody would call a mistake in a finished video, by measuring the timeline. It judges no taste. */

interface Time {
  numerator: number;
  denominator: number;
}
export interface CheckedTimeline {
  width?: number | null;
  height?: number | null;
  tracks: readonly {
    kind: string;
    role?: string | null;
    muted?: boolean;
    clips: readonly { assetId?: string | null; start: Time; duration: Time; inPoint: Time; effects?: { speed?: number; transform?: { scale: number } | null } | null }[];
  }[];
  titles?: readonly { text: string; startSeconds: number; durationSeconds: number }[];
}
export interface CheckedFile {
  id: string;
  width?: number | null;
  height?: number | null;
}
export interface TimelineProblem {
  /** The same for the same kind of problem, so an old one can be told from a new one. */
  id: 'bars' | 'gap' | 'no-picture' | 'dark-end' | 'short-text';
  text: string;
}

/** Less of the frame than this is filled, and the black sides are the first thing one sees. */
const FILLED = 0.75;
const SHORTEST_GAP = 0.1;
const SHORTEST_TEXT = 0.6;
const LONGEST_DARK_END = 0.7;

const at = ({ numerator, denominator }: Time): number => numerator / denominator;
const show = (seconds: number): string => `${Math.round(seconds * 10) / 10} s`;

/** `litUntil` says for a file where its last picture is that is not dark. Files that are not in it are not judged. */
export function findTimelineProblems(timeline: CheckedTimeline, files: readonly CheckedFile[], litUntil: ReadonlyMap<string, number> = new Map()): TimelineProblem[] {
  const problems: TimelineProblem[] = [];
  const sizes = new Map(files.map((file) => [file.id, file]));
  const shown = timeline.tracks.filter((track) => track.kind === 'VIDEO' && !track.muted && track.clips.length > 0);
  const pieces = shown
    .flatMap((track) => track.clips)
    .map((clip) => ({ clip, from: at(clip.start), to: at(clip.start) + at(clip.duration) }))
    .sort((a, b) => a.from - b.from);
  const end = Math.max(0, ...pieces.map((piece) => piece.to));

  const main = (shown.find((track) => track.role === 'PRIMARY_VIDEO') ?? shown[0])?.clips ?? [];
  const { width, height } = timeline;
  if (width && height && main.length > 0) {
    let small = 0;
    let all = 0;
    for (const clip of main) {
      const file = sizes.get(clip.assetId ?? '');
      if (!file?.width || !file.height) continue;
      const fit = Math.min(width / file.width, height / file.height) * (clip.effects?.transform?.scale ?? 1);
      const filled = Math.min(1, (file.width * fit) / width) * Math.min(1, (file.height * fit) / height);
      all += at(clip.duration);
      if (filled < FILLED) small += at(clip.duration);
    }
    if (small * 2 > all) problems.push({ id: 'bars', text: 'The picture is small, with black bars around it, because the frame has another shape than the video' });
  }

  let covered = 0;
  for (const { from, to } of pieces) {
    if (from - covered > SHORTEST_GAP) problems.push({ id: 'gap', text: `There is no picture from ${show(covered)} to ${show(from)}` });
    covered = Math.max(covered, to);
  }

  const heard = timeline.tracks.filter((track) => track.kind === 'AUDIO' && !track.muted).flatMap((track) => track.clips.map((clip) => at(clip.start) + at(clip.duration)));
  const last = Math.max(0, ...heard, ...(timeline.titles ?? []).map((title) => title.startSeconds + title.durationSeconds));
  if (pieces.length > 0 && last - end > 0.5) problems.push({ id: 'no-picture', text: `The picture stops at ${show(end)}, but sound or text goes on until ${show(last)}` });

  const final = pieces.findLast((piece) => piece.to >= end - 0.01);
  const lit = final && litUntil.get(final.clip.assetId ?? '');
  if (final && lit !== undefined) {
    const speed = final.clip.effects?.speed || 1;
    const dark = Math.min(final.to - final.from, (at(final.clip.inPoint) + at(final.clip.duration) * speed - lit) / speed);
    if (dark > LONGEST_DARK_END) problems.push({ id: 'dark-end', text: `The last ${show(dark)} are dark, like an end card. Cut them off from ${show(end - dark)} unless the user wants them` });
  }

  for (const title of timeline.titles ?? []) if (title.durationSeconds < SHORTEST_TEXT) problems.push({ id: 'short-text', text: `The text "${title.text.slice(0, 40)}" is only there for ${show(title.durationSeconds)}, too short to read` });
  return problems;
}
