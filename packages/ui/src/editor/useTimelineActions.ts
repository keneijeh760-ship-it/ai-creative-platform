import type { ClipView, CopiedClip, LocalCut, RationalTime, TimelineEditAction, TrackView } from '@acp/contracts';
import { clipSpeed, rationalToSeconds } from '@acp/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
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
import { useSession } from '../session';
import { waveformKey } from './mediaArtwork';
import type { PlaybackClock } from './playback';
import type { LocalEditorCommands } from './useLocalEditor';

export type TimelineActions = ReturnType<typeof useTimelineActions>;

/** These clips and everything in their named groups. */
export function withGroups(clipIds: readonly string[], clips: readonly ClipView[]): string[] {
  const chosen = new Set(clipIds);
  const groups = new Set(clips.flatMap((clip) => (chosen.has(clip.id) && clip.group ? [clip.group.id] : [])));
  return [...clipIds, ...clips.filter((clip) => !chosen.has(clip.id) && clip.group && groups.has(clip.group.id)).map((clip) => clip.id)];
}

/** Edits that act on the selection and the playhead. Shared by the toolbar and the keyboard. */
export function useTimelineActions({
  content,
  assets,
  clock,
  selectedIds,
  commands,
  onSelect,
  onNotice,
  onCopy,
}: {
  content: LocalProjectContentView | undefined;
  assets: LocalMediaAsset[];
  clock: PlaybackClock;
  selectedIds: string[];
  commands: LocalEditorCommands;
  onSelect: (ids: string[]) => void;
  onNotice: (text: string) => void;
  /** Clips were copied, so they are what is pasted next. */
  onCopy: () => void;
}) {
  const { platform } = useSession();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState<CopiedClip[]>([]);
  /** The paste that is still being done. The next one starts where it ends. */
  const pasting = useRef<Promise<void>>(Promise.resolve());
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

    const cut = (action: LocalCut) => commands.setVisuals(() => ({ cut: action }));
    const editableIds = editable.map((item) => item.clip.id);
    const move = (moves: { clipId: string; start: RationalTime }[]) =>
      moves.length === 1 ? commands.moveClip(moves[0]!.clipId, moves[0]!.start) : cut({ type: 'Move', moves });
    /** Copies and halves of clips get ids in the store, so they are found as what was not there before. */
    const added = (next: LocalProjectContentView) => next.composition.tracks.flatMap((track) => track.clips).filter((clip) => !byId.has(clip.id));

    /** These clips, and the clips linked to them, the way they are now. */
    const copyOf = (ids: readonly string[]): CopiedClip[] => {
      const linkOf = new Map(groups.flatMap((group) => group.clipIds.map((id) => [id, group] as const)));
      return [...new Set(ids.flatMap((id) => linkOf.get(id)?.clipIds ?? [id]))].flatMap((id) => {
        const item = byId.get(id);
        if (!item) return [];
        const { id: _id, linkedClipId: _linked, sortIndex: _index, ...clip } = item.clip;
        const link = linkOf.get(id);
        return [{ ...clip, trackKind: item.track.kind, ...(link ? { linkId: link.id } : {}) }];
      });
    };
    const removeClips = async (closeGap: boolean) => {
      if (editableIds.length === 0) return null;
      const result = await (editableIds.length === 1 && !closeGap ? commands.removeClip(editableIds[0]!) : cut({ type: 'Remove', clipIds: editableIds, closeGap }));
      if (result) onSelect([]);
      return result;
    };
    const withSound = editable.filter(
      ({ clip, track }) => track.kind === 'VIDEO' && clipSpeed(clip) > 0 && !groups.some((group) => group.clipIds.includes(clip.id)) && assets.some((asset) => asset.id === clip.assetId && asset.kind === 'VIDEO'),
    );
    const grouped = editable.filter((item) => item.clip.group);
    const names = new Set(items.flatMap((item) => item.clip.group?.name ?? []));
    let nextGroup = 1;
    while (names.has(`Group ${nextGroup}`)) nextGroup += 1;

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
      remove: () => void removeClips(false),
      removeGap: () => void removeClips(true),
      canEdit: editable.length > 0,
      canCopy: selected.length > 0,
      canPaste: copied.length > 0,
      copy: () => {
        if (selected.length === 0) return onNotice('Select a clip first.');
        setCopied(copyOf(selected.map((item) => item.clip.id)));
        onCopy();
        onNotice(selected.length === 1 ? 'Clip copied.' : `${selected.length} clips copied.`);
      },
      cut: () => {
        if (editable.length === 0) return onNotice('Select a clip first.');
        const clips = copyOf(editableIds);
        void removeClips(false).then((done) => {
          if (!done) return;
          setCopied(clips);
          onCopy();
        });
      },
      /** At the playhead, which then goes to the end of the copies, so that pasting again adds one after the other. */
      paste: () => {
        if (!content || copied.length === 0) return onNotice('Copy a clip first.');
        const one = async () => {
          let before = new Set<string>();
          const next = await commands.setVisuals((now) => {
            before = new Set(now.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
            return { cut: { type: 'Paste', clips: copied, at: toTime(toFrame(clock.getTime(), fps), fps) } };
          });
          if (!next) return;
          const clips = next.composition.tracks.flatMap((track) => track.clips).filter((clip) => !before.has(clip.id));
          onSelect(clips.map((clip) => clip.id));
          clock.pause();
          clock.seek(Math.max(...clips.map(clipEnd)));
        };
        pasting.current = pasting.current.then(one, one);
      },
      duplicate: async () => {
        if (editable.length === 0) return onNotice('Select a clip first.');
        const next = await cut({ type: 'Duplicate', clipIds: editableIds });
        if (next) onSelect(added(next).map((clip) => clip.id));
      },
      /** The one clip whose file can be exchanged. A clip and its own sound count as one. */
      replaceable: editable.length > 0 && onePerGroup(editableIds, groups).length === 1 ? (editable.find((item) => item.track.kind === 'VIDEO') ?? editable[0]!) : null,
      replace: async (clip: ClipView, asset: LocalMediaAsset) => {
        const next = await cut({ type: 'Replace', clipId: clip.id, assetId: asset.id });
        const now = next?.composition.tracks.flatMap((track) => track.clips).find((item) => item.id === clip.id);
        if (!now) return;
        const said = [
          clipEnd(now) < clipEnd(clip) - 0.5 / fps ? 'The new file is shorter, so the clip ends earlier now.' : '',
          clip.effects?.captions ? 'Its captions were for the old file and are gone.' : '',
        ].filter(Boolean);
        onNotice(said.join(' ') || 'File replaced. The look stayed.');
      },
      splitAll: () => {
        void cut({ type: 'SplitAll', at: toTime(toFrame(clock.getTime(), fps), fps) });
      },
      /** The one video that can be looked through for cuts. */
      searchable: (() => {
        const videos = editable.filter(({ clip, track }) => track.kind === 'VIDEO' && clipSpeed(clip) > 0);
        const asset = videos.length === 1 ? assets.find((item) => item.id === videos[0]!.clip.assetId) : undefined;
        return asset?.kind === 'VIDEO' && asset.bindingStatus === 'available' ? { clip: videos[0]!.clip, asset } : null;
      })(),
      splitAtCuts: async (clip: ClipView, frames: number[]) => {
        const start = toFrame(clipStart(clip), fps);
        if (await cut({ type: 'SplitAt', clipId: clip.id, times: frames.map((frame) => toTime(start + frame / fps, fps)) })) onNotice(frames.length === 1 ? 'Split at the cut.' : `Split at ${frames.length} cuts. Undo puts the clip back together.`);
      },
      selectAfter: () => {
        const ids = items.filter((item) => !item.track.locked && clipStart(item.clip) >= clock.getTime() - 0.5 / fps).map((item) => item.clip.id);
        if (ids.length === 0) onNotice('There is no clip after the playhead.');
        else onSelect(ids);
      },
      canDetachSound: withSound.length > 0,
      detachSound: async () => {
        const ids: string[] = [];
        for (const { clip } of withSound) {
          const wave = platform.getLocalWaveform
            ? await queryClient
                .fetchQuery({ queryKey: waveformKey(clip.assetId), staleTime: Infinity, gcTime: Infinity, queryFn: () => platform.getLocalWaveform!(content!.projectId, clip.assetId) })
                .catch(() => undefined)
            : undefined;
          // Null means that the file has no sound. When that could not be found out, the clip is taken along.
          if (wave !== null) ids.push(clip.id);
        }
        if (ids.length === 0) return onNotice('There is no sound in this video.');
        if (await cut({ type: 'DetachSound', clipIds: ids })) onNotice('The sound has its own clip now. Unlink it to move it by itself.');
      },
      canGroup: editable.length > 1,
      canUngroup: grouped.length > 0,
      groupName: `Group ${nextGroup}`,
      group: (name: string) => cut({ type: 'Group', clipIds: editableIds, name }),
      ungroup: () => {
        if (grouped.length === 0) return;
        const ids = new Set(grouped.map((item) => item.clip.group!.id));
        void cut({ type: 'Group', clipIds: items.filter((item) => item.clip.group && ids.has(item.clip.group.id)).map((item) => item.clip.id), name: null });
      },
      hasGaps: gapMoves.length > 0,
      closeGaps: () => void move(gapMoves),
      toggleLink: () => {
        const ids = editable.map((item) => item.clip.id);
        if (linkState === 'linked') void commands.unlink(ids.filter(inGroup));
        else if (linkState === 'ready') void commands.link(ids);
      },
      nudge: (frames: number) => {
        const heads = onePerGroup(withGroups(editableIds, items.map((item) => item.clip)), groups);
        if (heads.length === 0) return;
        const ids = new Set(
          heads.flatMap((id) => groups.find((group) => group.clipIds.includes(id))?.clipIds ?? [id]),
        );
        if ([...ids].some((id) => byId.get(id)?.track.locked)) return onNotice('A clip that belongs to these is on a locked track.');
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
        void move(heads.map((clipId) => ({ clipId, start: toTime(clipStart(byId.get(clipId)!.clip) + shift, fps) })));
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
  }, [assets, clock, commands, content, copied, onCopy, onNotice, onSelect, platform, queryClient, selectedIds]);
}
