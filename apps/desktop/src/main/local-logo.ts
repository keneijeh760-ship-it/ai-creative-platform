import type { ClipLayout } from '@acp/contracts';
import type { LogoCorner } from '@acp/ui';
import { applyAddClip, type LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { addRational, compareRational, ZERO } from './local-rational';
import { applyAddTrack, withLinks } from './local-timeline-ops';

const LOGO_TRACK = 'Logo';
const CORNERS: Record<LogoCorner, { right: boolean; bottom: boolean }> = {
  'top-left': { right: false, bottom: false },
  'top-right': { right: true, bottom: false },
  'bottom-left': { right: false, bottom: true },
  'bottom-right': { right: true, bottom: true },
};

export function parseLogoCorner(value: unknown): LogoCorner {
  if (typeof value !== 'string' || !Object.hasOwn(CORNERS, value)) throw new LocalProjectError('Choose a corner for the logo.', 'INVALID_INPUT');
  return value as LogoCorner;
}

interface Size {
  width: number;
  height: number;
}

/** A small logo with the same distance to both edges, whatever the shapes of the logo and the video. */
export function logoLayout(logo: Size, frame: Size, corner: LogoCorner): ClipLayout {
  const side = Math.min(frame.width, frame.height);
  const whole = Math.min(frame.width / logo.width, frame.height / logo.height);
  const size = Math.min((side * 0.28) / logo.width, (side * 0.14) / logo.height);
  const place = (far: boolean, length: number, all: number) => {
    const middle = (side * 0.04 + (length * size) / 2) / all;
    return far ? 1 - middle : middle;
  };
  const { right, bottom } = CORNERS[corner];
  return { x: place(right, logo.width, frame.width), y: place(bottom, logo.height, frame.height), scale: Math.max(0.02, size / whole) };
}

/** The logo over the whole video, on a track of its own above everything. An earlier logo is replaced. */
export function applyLogo(current: LocalProjectContent, assetId: string, corner: LogoCorner, createId: () => string): LocalProjectContent {
  const logo = current.assets.find((asset) => asset.id === assetId);
  if (!logo?.width || !logo.height) throw new LocalProjectError('That picture cannot be used as a logo.', 'INVALID_INPUT');
  const pictures = new Set(current.assets.filter((asset) => asset.kind === 'IMAGE').map((asset) => asset.id));
  const { tracks } = current.composition;
  const earlier = tracks.filter((track) => track.kind === 'VIDEO' && track.name === LOGO_TRACK && track.clips.every((clip) => pictures.has(clip.assetId)));
  if (earlier.some((track) => track.locked)) throw new LocalProjectError('The logo track is locked. Unlock it first.', 'INVALID_INPUT');
  const kept = tracks.filter((track) => !earlier.includes(track));
  const end = kept
    .flatMap((track) => track.clips)
    .map((clip) => addRational(clip.start, clip.duration))
    .reduce((last, time) => (compareRational(time, last) > 0 ? time : last), ZERO);
  if (compareRational(end, ZERO) === 0) throw new LocalProjectError('Put a video or picture on the timeline first.', 'INVALID_INPUT');
  const removed = new Set(earlier.flatMap((track) => track.clips.map((clip) => clip.id)));
  const groups = current.linkGroups.map((group) => ({ ...group, clipIds: group.clipIds.filter((id) => !removed.has(id)) })).filter((group) => group.clipIds.length > 1);
  const added = applyAddTrack(withLinks(current, kept, groups), { kind: 'VIDEO', name: LOGO_TRACK }, createId);
  const layout = logoLayout({ width: logo.width, height: logo.height }, current.composition, corner);
  return applyAddClip(added.content, { assetId, trackId: added.trackId, start: ZERO, duration: end, effects: { layout } }, createId).content;
}
