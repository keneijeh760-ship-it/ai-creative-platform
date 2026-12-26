import type { CompositionView, RationalTime, TimelineEditAction } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import type { LocalMediaAsset } from '../platform';
import { clipEnd, clipStart, framesPerSecond, timecode } from './composition';

export interface ChangeLine {
  verb: string;
  target: string;
  detail: string;
}

/** Words for one proposed edit. Ids never reach the screen: they become file names, track names and timecodes. */
export function describeAction(
  action: TimelineEditAction,
  composition: CompositionView,
  assets: LocalMediaAsset[],
): ChangeLine {
  const fps = framesPerSecond(composition);
  const time = (value: RationalTime) => timecode(rationalToSeconds(value), fps);
  const seconds = (value: RationalTime) => `${Number(rationalToSeconds(value).toFixed(2))} s`;
  const fileName = (assetId: string) =>
    assets.find((asset) => asset.id === assetId)?.fileName ?? 'A file no longer in this project';
  const trackName = (trackId: string) =>
    composition.tracks.find((track) => track.id === trackId)?.name ?? 'A track no longer in this project';
  const clip =
    'clipId' in action
      ? composition.tracks.flatMap((track) => track.clips).find((item) => item.id === action.clipId)
      : undefined;
  const clipName = clip ? fileName(clip.assetId) : 'A clip added by this edit';
  const span = clip ? `${timecode(clipStart(clip), fps)} to ${timecode(clipEnd(clip), fps)}` : '';

  switch (action.type) {
    case 'AddClip':
      return {
        verb: 'Add',
        target: fileName(action.assetId),
        detail: action.start ? `at ${time(action.start)}` : 'after the last clip',
      };
    case 'InsertClipSegment':
      return {
        verb: 'Insert',
        target: fileName(action.assetId),
        detail: `source ${time(action.inPoint)} to ${time(action.outPoint)}, placed at ${time(action.start)}`,
      };
    case 'RemoveClip':
      return { verb: 'Remove', target: clipName, detail: span };
    case 'MoveClip':
      return {
        verb: 'Move',
        target: clipName,
        detail: `${clip ? `from ${timecode(clipStart(clip), fps)} ` : ''}to ${time(action.start)}`,
      };
    case 'SplitClip':
      return { verb: 'Split', target: clipName, detail: `at ${time(action.at)}` };
    case 'TrimClip': {
      const parts = [
        action.inPoint ? `source starts at ${time(action.inPoint)}` : null,
        action.duration
          ? `length ${time(action.duration)}`
          : action.outPoint
            ? `source ends at ${time(action.outPoint)}`
            : null,
      ].filter(Boolean);
      return { verb: 'Trim', target: clipName, detail: parts.join(', ') };
    }
    case 'ReorderClips':
      return { verb: 'Reorder', target: trackName(action.trackId), detail: `${action.clipIds.length} clips` };
    case 'RippleDeleteRange':
      return {
        verb: 'Cut out',
        target: trackName(action.trackId),
        detail: `${time(action.start)} to ${timecode(rationalToSeconds(action.start) + rationalToSeconds(action.duration), fps)}, closing the gap`,
      };
    case 'SetJCut':
      return { verb: 'Start sound early', target: clipName, detail: `by ${seconds(action.lead)}` };
    case 'SetLCut':
      return { verb: 'Hold sound longer', target: clipName, detail: `by ${seconds(action.lag)}` };
    case 'ApplyPrimitive': {
      const { scale, gainDb, preset } = action.params;
      const change = {
        punch_in: ['Zoom in', scale ? `to ${Math.round(scale * 100)}%` : ''],
        reframe: ['Reframe', scale ? `at ${Math.round(scale * 100)}%` : ''],
        captions: [
          'Add captions',
          preset ? `${String(preset).toLowerCase().replaceAll('_', ' ')} style` : '',
        ],
        duck: ['Lower sound', gainDb ? `by ${Math.abs(gainDb)} dB under B-roll` : 'under B-roll'],
        color: ['Adjust color', ''],
      }[action.name] as [string, string];
      return { verb: change[0], target: clipName, detail: [change[1], span].filter(Boolean).join(', ') };
    }
  }
}
