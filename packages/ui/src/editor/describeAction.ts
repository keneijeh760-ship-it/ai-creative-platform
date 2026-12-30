import type { CompositionView, RationalTime, LocalTimelineEditAction } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import type { LocalMediaAsset } from '../platform';
import { soundEffect } from '../../../media-local/src/sound-effects';
import { FILTERS, MOTIONS, TRANSITIONS, VIDEO_EFFECTS } from '../../../media-local/src/visual-effects';
import { clipEnd, clipStart, framesPerSecond, timecode } from './composition';

export interface ChangeLine {
  verb: string;
  target: string;
  detail: string;
}

/** Words for one proposed edit. Ids never reach the screen: they become file names, track names and timecodes. */
export function describeAction(
  action: LocalTimelineEditAction,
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
    case 'SetEffects': {
      const line = describeLook(action.effects);
      return { verb: line.verb, target: clipName, detail: [line.detail, span].filter(Boolean).join(', ') };
    }
    case 'SetSpeed':
      return { verb: 'Change speed', target: clipName, detail: action.speed === 1 ? 'to normal' : `to ${Number(action.speed.toFixed(2))}x` };
    case 'InsertOnTop':
      return { verb: 'Put on top', target: fileName(action.assetId), detail: `at ${time(action.start)}, ${Math.round(action.layout.scale * 100)}% of the frame` };
    case 'AddText':
      return { verb: 'Add text', target: action.text, detail: `${timecode(action.startSeconds, fps)} to ${timecode(action.startSeconds + action.durationSeconds, fps)}` };
    case 'RemoveText':
      return { verb: 'Remove text', target: composition.titles?.find((title) => title.id === action.textId)?.text ?? 'Text no longer on the video', detail: '' };
    case 'AddSound':
      return { verb: 'Add sound', target: soundEffect(action.soundId)?.label ?? 'A sound this version does not have', detail: `at ${time(action.start)}` };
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

function describeLook(effects: Extract<LocalTimelineEditAction, { type: 'SetEffects' }>['effects']): { verb: string; detail: string } {
  const { look, transitionIn, motion, videoEffects, layout, fadeInSeconds, fadeOutSeconds } = effects;
  const label = (items: readonly { id: string; label: string }[], id: string) => items.find((item) => item.id === id)?.label ?? id;
  const seconds = (value: number) => `${Number(value.toFixed(2))} s`;
  const parts: [verb: string, detail: string][] = [];
  if (look !== undefined) parts.push(look?.id ? ['Add filter', `${label(FILTERS, look.id)}${look.strength === undefined ? '' : ` at ${Math.round(look.strength * 100)}%`}`] : ['Remove filter', '']);
  if (transitionIn !== undefined) parts.push(transitionIn ? ['Add transition', `${label(TRANSITIONS, transitionIn.id)}, ${seconds(transitionIn.seconds)}`] : ['Remove transition', '']);
  if (motion !== undefined) parts.push(motion ? ['Add movement', label(MOTIONS, motion)] : ['Remove movement', '']);
  if (fadeInSeconds !== undefined) parts.push(fadeInSeconds ? ['Fade in', `over ${seconds(fadeInSeconds)}`] : ['Remove fade in', '']);
  if (fadeOutSeconds !== undefined) parts.push(fadeOutSeconds ? ['Fade out', `over ${seconds(fadeOutSeconds)}`] : ['Remove fade out', '']);
  if (videoEffects !== undefined) parts.push(videoEffects?.length ? ['Set effects', videoEffects.map((item) => label(VIDEO_EFFECTS, item.id)).join(', ')] : ['Remove effects', '']);
  if (layout !== undefined) parts.push(layout ? ['Show as picture on top', `${Math.round(layout.scale * 100)}% of the frame`] : ['Fill the frame', '']);
  if (parts.length === 1) return { verb: parts[0]![0], detail: parts[0]![1] };
  return { verb: 'Change look', detail: parts.map(([verb, detail]) => `${verb.toLowerCase()} ${detail}`.trim()).join(', ') };
}
