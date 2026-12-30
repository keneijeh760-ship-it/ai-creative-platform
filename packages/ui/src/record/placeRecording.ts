import { type CompositionView, type LocalTimelineEditAction, rationalSeconds } from '@acp/contracts';
import { cornerLayout } from '../../../media-local/src/recording';
import { clipEnd } from '../editor/composition';
import type { SavedPart } from './types';

/** The main recording after the last clip, and the camera of a screen recording as a small picture over it. */
export function placeRecording(parts: SavedPart[], composition: CompositionView): { actions: LocalTimelineEditAction[]; start: number } {
  const main = parts.find((part) => part.role === 'screen') ?? parts[0]!;
  const corner = parts.find((part) => part !== main);
  const roles = corner ? ['PRIMARY_VIDEO', 'BROLL'] : ['PRIMARY_VIDEO'];
  const start = Math.max(0, ...composition.tracks.filter((track) => roles.includes(track.role)).flatMap((track) => track.clips.map(clipEnd)));
  const from = rationalSeconds(start, 30_000);
  const actions: LocalTimelineEditAction[] = [{ type: 'AddClip', assetId: main.asset.id, trackKind: 'VIDEO', trackRole: 'PRIMARY_VIDEO', start: from }];
  if (corner) {
    const { asset } = corner;
    const length = Math.min(main.asset.durationSeconds!, asset.durationSeconds!);
    actions.push({
      type: 'InsertOnTop',
      assetId: asset.id,
      start: from,
      inPoint: { numerator: 0, denominator: 1 },
      outPoint: { numerator: Math.floor(length * 1000), denominator: 1000 },
      layout: cornerLayout({ width: asset.width!, height: asset.height! }, composition),
    });
  }
  return { actions, start };
}
