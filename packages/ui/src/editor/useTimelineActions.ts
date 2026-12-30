import type { ClipView, RationalTime, TimelineEditAction, TrackView } from '@acp/contracts';
import { clipSpeed, rationalToSeconds } from '@acp/contracts';
import { useMemo } from 'react';
import type { LocalMediaAsset, LocalProjectContentView } from '../platform';
import {
  clipEnd,
  clipStart,
  framesPerSecond,
  MIN_CLIP_SECONDS,
  nearestFreeShift,
  neighbourLimits,
  onePerGroup,
  longestFrom,
  toFrame,
  toTime,
  trackSpans,
} from './composition';
import type { PlaybackClock } from './playback';
import type { LocalEditorCommands } from './useLocalEditor';

export type TimelineActions = ReturnType<typeof useTimelineActions>;

/** Edits that act on the selection and the playhead. Shared by the toolbar and the keyboard. */
export function useTimelineActions({
  content,
  assets,
  clock,
  selectedIds,
  commands,
  onSelect,
}: {
  content: LocalProjectContentView | undefined;
  assets: LocalMediaAsset[];
  clock: PlaybackClock;
  selectedIds: string[];
  commands: LocalEditorCommands;
  onSelect: (ids: string[]) => void;
}) {
  return useMemo(() => {
    const fps = content ? framesPerSecond(content.composition) : 30;
    const groups = content?.linkGroups ?? [];
    const items = (content?.composition.tracks ?? []).flatMap((track) =>
      track.clips.map((clip) => ({ clip, track })),
    );
    const byId = new Map(items.map((item) => [item.clip.id, item]));
    const selected = selectedIds.flatMap((id) => byId.get(id) ?? []);
    const editable = selected.filter((item) => !item.track.locked);

    const run = (list: TimelineEditAction[], single: () => Promise<unknown>) =>
      list.length === 1 ? single() : commands.batch(list);
    const inside = ({ clip }: { clip: ClipView; track: TrackView }, seconds: number) =>
      seconds > clipStart(clip) + 0.5 / fps && seconds < clipEnd(clip) - 0.5 / fps;
    /** The selected clips under the playhead, or every clip under it when the selection is elsewhere. */
    const splittable = (seconds: number) => {
      const chosen = editable.filter((item) => inside(item, seconds));
      const pool =
        chosen.length > 0 ? chosen : items.filter((item) => !item.track.locked && inside(item, seconds));
      return onePerGroup(
        pool.map((item) => item.clip.id),
        groups,
      );
    };

    const inGroup = (id: string) => groups.some((group) => group.clipIds.includes(id));
    const linkState: 'none' | 'ready' | 'linked' = editable.some((item) => inGroup(item.clip.id))
      ? 'linked'
      : new Set(editable.map((item) => item.track.kind)).size === 2
        ? 'ready'
        : 'none';

    /** Moves that take out the time in which no track has a clip. Nothing goes out of step, because every track moves alike. */
    const gapMoves: { clipId: string; start: RationalTime }[] = [];
    if (!items.some((item) => item.track.locked)) {
      const heads = new Set(
        onePerGroup(
          items.map((item) => item.clip.id),
          groups,
        ),
      );
      let end = 0;
      let shift = 0;
      for (const { clip } of [...items].sort((a, b) => clipStart(a.clip) - clipStart(b.clip))) {
        shift += Math.max(0, clipStart(clip) - end);
        end = Math.max(end, clipEnd(clip));
        if (shift > 0.5 / fps && heads.has(clip.id)) gapMoves.push({ clipId: clip.id, start: toTime(clipStart(clip) - shift, fps) });
      }
    }

    return {
      linkState,
      canSplitAt: (seconds: number) => splittable(seconds).length > 0,
      split: () => {
        const at = toTime(toFrame(clock.getTime(), fps), fps);
        const ids = splittable(clock.getTime());
        if (ids.length === 0) return;
        void run(
          ids.map((clipId) => ({ type: 'SplitClip', clipId, at })),
          () => commands.splitClip(ids[0]!, at),
        );
      },
      splitAt: (clipId: string, seconds: number) => {
        const item = byId.get(clipId);
        const at = toFrame(seconds, fps);
        if (item && inside(item, at)) void commands.splitClip(clipId, toTime(at, fps));
      },
      remove: () => {
        const ids = onePerGroup(
          editable.map((item) => item.clip.id),
          groups,
        );
        if (ids.length === 0) return;
        void run(
          ids.map((clipId) => ({ type: 'RemoveClip', clipId })),
          () => commands.removeClip(ids[0]!),
        ).then((result) => {
          if (result) onSelect([]);
        });
      },
      hasGaps: gapMoves.length > 0,
      closeGaps: () =>
        void run(
          gapMoves.map((move) => ({ type: 'MoveClip', ...move })),
          () => commands.moveClip(gapMoves[0]!.clipId, gapMoves[0]!.start),
        ),
      toggleLink: () => {
        const ids = editable.map((item) => item.clip.id);
        if (linkState === 'linked') void commands.unlink(ids.filter(inGroup));
        else if (linkState === 'ready') void commands.link(ids);
      },
      nudge: (frames: number) => {
        const heads = onePerGroup(
          editable.map((item) => item.clip.id),
          groups,
        );
        if (heads.length === 0) return;
        const ids = new Set(
          heads.flatMap((id) => groups.find((group) => group.clipIds.includes(id))?.clipIds ?? [id]),
        );
        const wanted = frames / fps;
        const shift = nearestFreeShift(
          [...ids].flatMap((id) => {
            const item = byId.get(id);
            return item
              ? [
                  {
                    start: clipStart(item.clip),
                    end: clipEnd(item.clip),
                    obstacles: trackSpans(item.track, ids),
                  },
                ]
              : [];
          }),
          wanted,
        );
        // Blocked by a neighbour: stay put instead of jumping to the far side of it.
        if (Math.abs(shift) < 1e-4 || Math.abs(shift) > Math.abs(wanted) + 1e-4 || shift * wanted < 0) return;
        const moves = heads.map((clipId) => ({
          clipId,
          start: toTime(clipStart(byId.get(clipId)!.clip) + shift, fps),
        }));
        void run(
          moves.map((move) => ({ type: 'MoveClip', ...move })),
          () => commands.moveClip(moves[0]!.clipId, moves[0]!.start),
        );
      },
      trimToPlayhead: (edge: 'in' | 'out') => {
        const item = editable[0];
        if (!item) return;
        const { clip, track } = item;
        const start = clipStart(clip);
        const end = clipEnd(clip);
        const inPoint = rationalToSeconds(clip.inPoint);
        const speed = clipSpeed(clip);
        const asset = assets.find((candidate) => candidate.id === clip.assetId);
        const still = asset?.kind === 'IMAGE';
        const room = neighbourLimits(trackSpans(track, new Set([clip.id])), start, end);
        const wanted = toFrame(clock.getTime(), fps);
        if (edge === 'in') {
          const next = Math.min(
            end - MIN_CLIP_SECONDS,
            Math.max(room.min, still || speed === 0 ? 0 : start - inPoint / speed, wanted),
          );
          if (Math.abs(next - start) < 1e-4) return;
          void commands.trimClip({
            clipId: clip.id,
            start: toTime(next, fps),
            duration: toTime(end - next, fps),
            ...(still ? {} : { inPoint: toTime(inPoint + (next - start) * speed, fps) }),
          });
        } else {
          const next = Math.max(
            start + MIN_CLIP_SECONDS,
            Math.min(room.max, start + longestFrom(asset, inPoint, speed), wanted),
          );
          if (Math.abs(next - end) < 1e-4) return;
          void commands.trimClip({ clipId: clip.id, duration: toTime(next - start, fps) });
        }
      },
    };
  }, [assets, clock, commands, content, onSelect, selectedIds]);
}
