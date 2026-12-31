import { randomUUID } from 'node:crypto';
import { type RationalTime, rationalToSeconds } from '@acp/contracts';
import type { ShortPart } from '@acp/ui';
import { applySetFrame } from './local-frame-shape';
import { type LocalProjectContent, type LocalProjectContentStore } from './local-project-content';
import { withNewMedia } from './local-project-copy';
import { LOCAL_PROJECT_NAME_MAX, LocalProjectError, type LocalProjectManifest, type LocalProjectStore } from './local-projects';
import { compareRational } from './local-rational';
import { applyRemoveTimes } from './local-speech-cuts';

const ZERO: RationalTime = { numerator: 0, denominator: 1 };

/** Only this part of the video, with everything in it, starting at zero. */
export function keepPart(content: LocalProjectContent, part: Pick<ShortPart, 'start' | 'end'>, createId: () => string = randomUUID): LocalProjectContent {
  const { tracks, frameRate, titles = [] } = content.composition;
  const fps = frameRate.numerator / frameRate.denominator;
  const frame = (at: number): RationalTime => ({ numerator: at * frameRate.denominator, denominator: frameRate.numerator });
  const clips = tracks.flatMap((track) => track.clips);
  const length = Math.max(0, ...clips.map((clip) => rationalToSeconds(clip.start) + rationalToSeconds(clip.duration)), ...titles.map((title) => title.startSeconds + title.durationSeconds));
  const [start, end, last] = [frame(Math.round(part.start * fps)), frame(Math.round(part.end * fps)), frame(Math.ceil(length * fps) + 1)];
  const spans = [{ start: ZERO, end: start }, { start: end, end: last }].filter((span) => compareRational(span.start, span.end) < 0);
  // The new project is a copy, so a lock in the original does not matter here.
  const open = { ...content, composition: { ...content.composition, tracks: tracks.map((track) => ({ ...track, locked: false })) } };
  const cut = spans.length === 0 ? open : applyRemoveTimes(open, { type: 'RemoveTimes', clipIds: clips.map((clip) => clip.id), spans }, createId);
  if (cut.composition.tracks.every((track) => track.clips.length === 0)) throw new LocalProjectError('There is nothing in that part of the video.', 'INVALID_INPUT');
  return { ...cut, composition: { ...cut.composition, tracks: cut.composition.tracks.map((track) => ({ ...track, locked: tracks.find((item) => item.id === track.id)?.locked ?? false })) } };
}

/** The shape of a phone, filled by the video. Pictures on top keep their own size. */
function makeTall(content: LocalProjectContent): LocalProjectContent {
  const onTop = new Map(content.composition.tracks.flatMap((track) => track.clips.filter((clip) => clip.effects?.layout).map((clip) => [clip.id, clip] as const)));
  const { composition, ...rest } = applySetFrame(content, { baseRevision: content.revision, shape: '9:16', framing: 'fill' });
  return { ...rest, composition: { ...composition, tracks: composition.tracks.map((track) => ({ ...track, clips: track.clips.map((clip) => onTop.get(clip.id) ?? clip) })) } };
}

/** Makes a new project of each part. The project they come from is only read. All of them are made, or none. */
export async function makeShorts(
  projectId: string,
  { parts, tall }: { parts: ShortPart[]; tall: boolean },
  { projects, contents, media }: { projects: LocalProjectStore; contents: LocalProjectContentStore; media: { copyProject(from: string, to: string, ids: ReadonlyMap<string, string>): Promise<void> } },
): Promise<LocalProjectManifest[]> {
  await projects.get(projectId);
  const content = await contents.open(projectId);
  const made: LocalProjectManifest[] = [];
  try {
    for (const part of parts) {
      let short = keepPart(content, part);
      if (tall) short = makeTall(short);
      const copy = withNewMedia(short, randomUUID);
      const project = await projects.create(part.name.slice(0, LOCAL_PROJECT_NAME_MAX));
      made.push(project);
      await media.copyProject(projectId, project.projectId, copy.ids);
      await contents.startAsCopy(project.projectId, copy.content);
    }
  } catch (error) {
    for (const project of made) await projects.discard(project.projectId);
    throw error;
  }
  return made;
}
