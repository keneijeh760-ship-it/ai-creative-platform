import { clipSpeed, type ClipView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { useQueries } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';
import type { Beats } from '../../../media-local/src/beats';
import { describeError } from '../errors';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import type { SnapTarget } from '../screens/localTimelineMath';
import { clipEnd, clipStart } from './composition';

/** When the beats of a clip fall on the timeline. A held frame has no sound, so it has no beats. */
export function beatTimes(clip: ClipView, beats: readonly number[]): number[] {
  const speed = clipSpeed(clip);
  if (speed <= 0) return [];
  const start = clipStart(clip);
  const end = clipEnd(clip);
  const inPoint = rationalToSeconds(clip.inPoint);
  return beats.map((beat) => start + (beat - inPoint) / speed).filter((time) => time >= start - 1e-6 && time <= end + 1e-6);
}

const STORE = 'clipaide.beats.';
function stored(projectId: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORE + projectId) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export interface BeatMarks {
  /** Null when no selected clip has sound to find beats in. */
  state: 'on' | 'off' | 'busy' | null;
  toggle: () => void;
  timesOf: (clip: ClipView) => number[];
  snapTargets: (ignore: ReadonlySet<string>) => SnapTarget[];
}

/**
 * Beats are found from the sound when somebody asks for them. Which files show them is remembered in this window only:
 * they can always be found again, so they are not part of the project.
 */
export function useBeatMarks({
  projectId,
  clips,
  assets,
  selectedIds,
  onNotice,
}: {
  projectId: string;
  clips: ClipView[];
  assets: LocalMediaAsset[];
  selectedIds: string[];
  onNotice: (text: string) => void;
}): BeatMarks {
  const { platform } = useSession();
  const [shown, setShown] = useState<string[]>(() => stored(projectId));
  const usable = useMemo(
    () => new Map(assets.filter((asset) => asset.kind !== 'IMAGE' && asset.bindingStatus === 'available').map((asset) => [asset.id, asset])),
    [assets],
  );
  const wanted = shown.filter((id) => usable.has(id));
  const query = useCallback(
    (assetId: string) => ({
      queryKey: ['local-beats', assetId, usable.get(assetId)?.sha256] as const,
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
      queryFn: (): Promise<Beats | null> => platform.findLocalBeats!(projectId, assetId),
    }),
    [platform, projectId, usable],
  );
  const results = useQueries({ queries: platform.findLocalBeats ? wanted.map(query) : [] });
  const key = results.map((result) => result.dataUpdatedAt).join();
  const found = useMemo(
    () => new Map(wanted.map((id, i) => [id, results[i]?.data?.times ?? []])),
    // The results are new objects on every render; what is in them only changes with these.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, wanted.join()],
  );
  const selected = [...new Set(clips.filter((clip) => selectedIds.includes(clip.id) && clipSpeed(clip) > 0 && usable.has(clip.assetId)).map((clip) => clip.assetId))];
  const on = selected.length > 0 && selected.every((id) => wanted.includes(id));
  const busy = wanted.some((id, i) => selected.includes(id) && results[i]?.isPending);
  const failed = wanted.findIndex((_, i) => results[i] && !results[i].isPending && !results[i].data);

  const save = useCallback(
    (next: string[]) => {
      setShown(next);
      try {
        localStorage.setItem(STORE + projectId, JSON.stringify(next));
      } catch {
        // Only a preference: without storage it lasts until the window closes.
      }
    },
    [projectId],
  );
  // A file without a beat is taken off again, with a reason, so that the button never claims marks that are not there.
  if (failed >= 0) {
    const problem = results[failed]!.error;
    queueMicrotask(() => {
      save(shown.filter((id) => id !== wanted[failed]));
      onNotice(problem ? describeError(problem) : 'No steady beat was found in that sound.');
    });
  }

  return {
    state: !platform.findLocalBeats || selected.length === 0 ? null : busy ? 'busy' : on ? 'on' : 'off',
    toggle: () => save(on ? shown.filter((id) => !selected.includes(id)) : [...new Set([...shown, ...selected])]),
    timesOf: (clip) => beatTimes(clip, found.get(clip.assetId) ?? []),
    snapTargets: (ignore) =>
      clips
        .filter((clip) => !ignore.has(clip.id))
        .flatMap((clip) => beatTimes(clip, found.get(clip.assetId) ?? []))
        .map((time) => ({ time, kind: 'beat' as const })),
  };
}

/** Marks over one clip. When they would run together, every second, fourth or eighth is left. */
export function BeatTicks({ times, start, pxPerSec, from, to }: { times: number[]; start: number; pxPerSec: number; from: number; to: number }) {
  if (times.length === 0) return null;
  const gap = times.length > 1 ? ((times[times.length - 1]! - times[0]!) / (times.length - 1)) * pxPerSec : 99;
  let every = 1;
  while (gap * every < 5 && every < 64) every *= 2;
  let path = '';
  times.forEach((time, i) => {
    const x = time * pxPerSec;
    if (i % every === 0 && x >= from && x <= to) path += `M${Math.round((time - start) * pxPerSec) + 0.5} 0v7`;
  });
  return (
    <svg className="tl-beats" style={{ left: start * pxPerSec }} width="1" height="8" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}
