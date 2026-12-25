import { randomUUID } from 'node:crypto';
import { TimelineEditAction, type RationalTime } from '@acp/contracts';
import {
  isMediaAction,
  type LocalEditAction,
  type TimelineAction,
  type TimelineSummary,
} from '@acp/media-local';
import { applyEditActions } from './local-edit-batch';
import type { LocalProjectContent } from './local-project-content';

const seconds = (time: RationalTime): number => time.numerator / time.denominator;

/** The project as the director sees it: seconds instead of rationals, tracks in composition order. */
export function timelineSummary(content: LocalProjectContent): TimelineSummary {
  const { composition } = content;
  return {
    frameRate: seconds(composition.frameRate),
    tracks: composition.tracks
      .filter((track) => track.kind === 'VIDEO' || track.kind === 'AUDIO')
      .map((track) => ({
        id: track.id,
        kind: track.kind as 'VIDEO' | 'AUDIO',
        role: track.role,
        name: track.name,
        sortIndex: track.sortIndex,
        muted: track.muted,
        locked: track.locked,
        clips: track.clips.map((clip) => ({
          id: clip.id,
          assetId: clip.assetId,
          linkedClipId: clip.linkedClipId,
          startSeconds: seconds(clip.start),
          durationSeconds: seconds(clip.duration),
          inPointSeconds: seconds(clip.inPoint),
          label: clip.label,
          transform: clip.effects?.transform ?? null,
          color: clip.effects?.color ?? null,
        })),
      })),
  };
}

/**
 * Lands on the frame grid when the value is on it, so an edit that ends where a clip starts leaves no sliver behind.
 * Other values keep the coarsest exact denominator.
 */
export function toRational(value: number, frameRate: RationalTime): RationalTime {
  const grids: [scale: number, denominator: number][] = [
    [frameRate.denominator, frameRate.numerator],
    [1, 1000],
    [1, 30_000],
  ];
  for (const [scale, denominator] of grids) {
    const units = Math.round((value * denominator) / scale);
    if (Math.abs((units * scale) / denominator - value) < 1e-7)
      return { numerator: units * scale, denominator };
  }
  return { numerator: Math.round(value * 1_000_000), denominator: 1_000_000 };
}

function toContractAction(action: TimelineAction, time: (value: number) => RationalTime): TimelineEditAction {
  switch (action.type) {
    case 'AddClip': {
      const { type, assetId, trackKind, trackRole, startSeconds, durationSeconds } = action;
      return {
        type,
        assetId,
        trackKind,
        ...(trackRole ? { trackRole } : {}),
        start: time(startSeconds),
        ...(durationSeconds === undefined ? {} : { duration: time(durationSeconds) }),
      };
    }
    case 'InsertClipSegment': {
      const { type, assetId, trackKind, trackRole, startSeconds, inSeconds, outSeconds, label } = action;
      return {
        type,
        assetId,
        trackKind,
        ...(trackRole ? { trackRole } : {}),
        start: time(startSeconds),
        inPoint: time(inSeconds),
        outPoint: time(outSeconds),
        ...(label ? { label } : {}),
      };
    }
    case 'TrimClip': {
      const inPoint = action.inSeconds === undefined ? {} : { inPoint: time(action.inSeconds) };
      return { type: 'TrimClip', clipId: action.clipId, ...inPoint, duration: time(action.durationSeconds) };
    }
    case 'MoveClip':
      return { type: 'MoveClip', clipId: action.clipId, start: time(action.startSeconds) };
    case 'SplitClip':
      return { type: 'SplitClip', clipId: action.clipId, at: time(action.atSeconds) };
    case 'RippleDeleteRange':
      return {
        type: 'RippleDeleteRange',
        trackId: action.trackId,
        start: time(action.startSeconds),
        duration: time(action.durationSeconds),
      };
    case 'RemoveClip':
    case 'ReorderClips':
    case 'ApplyPrimitive':
      return action;
  }
}

/** A cut assembled from sources only. Used for cloud projects, whose timeline this process does not know. */
function assembleSegments(
  actions: LocalEditAction[],
  time: (value: number) => RationalTime,
): TimelineEditAction[] {
  const order = actions.find((action) => action.type === 'OrderClips')?.localAssetIds ?? [];
  const rank = (assetId: string) => (order.includes(assetId) ? order.indexOf(assetId) : order.length);
  const keeps = actions
    .filter((action) => action.type === 'KeepSegment')
    .sort((a, b) => rank(a.localAssetId) - rank(b.localAssetId));
  let cursor = 0;
  const main = keeps.map((action) => {
    const start = cursor;
    cursor += action.outSeconds - action.inSeconds;
    return {
      type: 'InsertClipSegment' as const,
      assetId: action.localAssetId,
      trackKind: 'VIDEO' as const,
      start: time(start),
      inPoint: time(action.inSeconds),
      outPoint: time(action.outSeconds),
      ...(action.label ? { label: action.label } : {}),
    };
  });
  const broll = actions
    .filter((action) => action.type === 'InsertBroll')
    .map((action) => ({
      type: 'InsertClipSegment' as const,
      assetId: action.localAssetId,
      trackKind: 'VIDEO' as const,
      trackRole: 'BROLL' as const,
      start: time(action.atTimelineSeconds),
      inPoint: time(action.inSeconds),
      outPoint: time(action.outSeconds),
      label: 'B-roll',
    }));
  return [...main, ...broll];
}

/**
 * Director output as contract actions. With a timeline they are also tried out in memory, so a proposal that could not be
 * applied is refused before anyone is asked to approve it.
 */
export function toTimelineEditActions(
  actions: LocalEditAction[],
  content: LocalProjectContent | null,
): TimelineEditAction[] {
  const frameRate = content?.composition.frameRate ?? { numerator: 1000, denominator: 1 };
  const time = (value: number) => toRational(value, frameRate);
  const mapped = content
    ? actions
        .filter((action): action is TimelineAction => !isMediaAction(action))
        .map((action) => toContractAction(action, time))
    : assembleSegments(actions, time);
  if (mapped.length === 0) throw new Error('That request did not produce any timeline changes.');
  const parsed = TimelineEditAction.array().safeParse(mapped);
  if (!parsed.success)
    throw new Error('The proposed edit was not valid, so it was discarded. Try rewording the request.');
  if (content) applyEditActions(content, parsed.data, randomUUID);
  return parsed.data;
}
