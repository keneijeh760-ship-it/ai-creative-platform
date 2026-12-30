import type { CompositionView } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cutAction, type HeardWord, placeWords, type Span, spokenClips } from '../../../media-local/src/speech-edit';
import { describeError } from '../errors';
import type { LocalMediaAsset } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import type { CaptionJobView } from './captionTypes';
import { framesPerSecond } from './composition';
import type { LocalEditorCommands } from './useLocalEditor';

const POLL_MS = 400;

/** The words of a project. Lives with the editor, so listening goes on while the panel is closed. */
export function useTranscript({ projectId, composition, assets, commands, open }: { projectId: string; composition: CompositionView | undefined; assets: LocalMediaAsset[]; commands: LocalEditorCommands; open: boolean }) {
  const speech = useSession().platform.captions?.speech;
  const [job, setJob] = useState<CaptionJobView | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Captions write words down too, so they are read again whenever the panel opens.
  const files = useQuery({
    queryKey: queryKeys.speechWords(projectId),
    queryFn: () => speech!.words(projectId),
    enabled: speech !== undefined && open,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const { refetch } = files;

  const runningId = job?.status === 'RUNNING' ? job.id : null;
  useEffect(() => {
    if (!runningId || !speech) return;
    let active = true;
    const timer = window.setInterval(() => {
      speech
        .get(runningId)
        .then(async (next) => {
          if (!active || !next) return;
          if (next.status !== 'RUNNING') await refetch();
          if (active) setJob(next);
        })
        .catch((error: unknown) => {
          if (!active) return;
          setJob(null);
          setProblem(describeError(error));
        });
    }, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refetch, runningId, speech]);

  // Leaving the project stops the work: nobody is left to see it or to cancel it.
  const running = useRef(runningId);
  running.current = runningId;
  useEffect(
    () => () => {
      if (running.current) void speech?.cancel(running.current).catch(() => undefined);
    },
    [speech],
  );

  const listen = useCallback(
    async (assetIds: string[]) => {
      setProblem(null);
      setStarting(true);
      try {
        setJob(await speech!.listen(projectId, assetIds));
      } catch (error) {
        setProblem(describeError(error));
      } finally {
        setStarting(false);
      }
    },
    [projectId, speech],
  );
  const cancel = useCallback(() => {
    if (runningId) void speech?.cancel(runningId).catch((error: unknown) => setProblem(describeError(error)));
  }, [runningId, speech]);

  const heard = useMemo(() => new Map((files.data ?? []).flatMap((file): [string, HeardWord[]][] => (file.words ? [[file.assetId, file.words]] : []))), [files.data]);
  const words = useMemo(() => (composition ? placeWords(composition, assets, heard) : []), [assets, composition, heard]);
  /** Files on the timeline, and files elsewhere in the project, that nobody has listened to. */
  const unheard = useMemo(() => {
    const all = (files.data ?? []).filter((file) => file.words === null).map((file) => file.assetId);
    if (!composition) return { timeline: [], others: [] };
    const spoken = new Set(spokenClips(composition, assets).map(({ clip }) => clip.assetId));
    // A copy without noise says the same as the file it was made from.
    const copies = new Set(composition.tracks.flatMap((track) => track.clips.flatMap((clip) => clip.effects?.audio?.cleanAssetId ?? [])));
    return { timeline: all.filter((id) => spoken.has(id)), others: all.filter((id) => !spoken.has(id) && !copies.has(id)) };
  }, [assets, composition, files.data]);

  /** Resolves true when the timeline changed. */
  const cut = useCallback(
    async (spans: readonly Span[]) => {
      if (!composition) return false;
      const action = cutAction(spans, words, framesPerSecond(composition));
      if (!action) return false;
      // Worked out for exactly this timeline. After any other edit the times would no longer fit.
      return (await commands.setVisuals((now) => (now === composition ? { cut: action } : {}))) !== null;
    },
    [commands, composition, words],
  );

  return { words, heard, unheard, ready: files.data !== undefined, job, busy: starting || runningId !== null, problem: problem ?? job?.error ?? (files.error ? describeError(files.error) : null), listen, cancel, cut };
}

export type TranscriptTools = ReturnType<typeof useTranscript>;
