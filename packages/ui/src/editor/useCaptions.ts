import type { CaptionCue, CaptionPreset, TextStyle } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '../errors';
import type { LocalProjectContentView } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { type CueChange, fromSrt, placeCaptions } from './captions';
import type { CaptionJobInput, CaptionJobView } from './captionTypes';
import { normaliseEffects } from './composition';
import type { LocalEditorCommands } from './useLocalEditor';

const POLL_MS = 400;

/** Making and correcting captions. Lives with the editor, so listening goes on while the panel is closed. */
export function useCaptions(projectId: string, commands: LocalEditorCommands, refresh: () => Promise<void>) {
  const { platform } = useSession();
  const speech = platform.captions?.speech;
  const queryClient = useQueryClient();
  const [job, setJob] = useState<CaptionJobView | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const runningId = job?.status === 'RUNNING' ? job.id : null;
  useEffect(() => {
    if (!runningId || !speech) return;
    let active = true;
    const fail = (error: unknown) => {
      if (!active) return;
      setJob(null);
      setProblem(describeError(error));
    };
    const timer = window.setInterval(() => {
      speech
        .get(runningId)
        .then(async (next) => {
          if (!active || !next) return;
          // The new captions are on screen before the panel says so.
          if (next.status === 'SUCCEEDED') await refresh();
          if (active) setJob(next);
        })
        .catch(fail);
    }, POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [refresh, runningId, speech]);

  // Leaving the project stops the work: nobody is left to see it or to cancel it.
  const running = useRef(runningId);
  running.current = runningId;
  useEffect(
    () => () => {
      if (running.current) void speech?.cancel(running.current).catch(() => undefined);
    },
    [speech],
  );

  const make = useCallback(
    async (input: CaptionJobInput) => {
      setProblem(null);
      setStarting(true);
      try {
        setJob(await speech!.start(projectId, input));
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

  /** One at a time, each from the newest content: leaving a text box saves it just before the button that was pressed acts. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback((work: (content: LocalProjectContentView) => Promise<boolean>): Promise<boolean> => {
    const result = queue.current.then(() => {
      const content = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId));
      return content ? work(content) : false;
    });
    queue.current = result.catch(() => undefined);
    return result;
  }, [projectId, queryClient]);

  /** Resolves true when the timeline changed. */
  const edit = useCallback(
    (clipId: string, change: (cues: CaptionCue[], clipLength: number) => CueChange) =>
      inTurn(async (content) => {
        const clip = content.composition.tracks.flatMap((track) => track.clips).find((item) => item.id === clipId);
        if (!clip?.effects?.captions) return false;
        const { captions, ...rest } = clip.effects;
        const cues = change(captions.cues, rationalToSeconds(clip.duration));
        if (!cues) return false;
        return (await commands.setEffects(clipId, normaliseEffects(cues.length > 0 ? { ...rest, captions: { ...captions, cues } } : rest))) !== null;
      }),
    [commands, inTurn],
  );

  const setStyle = useCallback(
    /** Null takes the style away, and leaves what the preset looks like. */
    (change: { preset?: CaptionPreset; style?: TextStyle | null }) =>
      inTurn(async (content) => {
        const clips = content.composition.tracks
          .filter((track) => !track.locked)
          .flatMap((track) => track.clips)
          .flatMap((clip) => {
            const captions = clip.effects?.captions;
            if (!captions) return [];
            const next = { ...captions, preset: change.preset ?? captions.preset };
            if (change.style) next.style = change.style;
            else if (change.style === null) delete next.style;
            return JSON.stringify(next) === JSON.stringify(captions) ? [] : [{ clipId: clip.id, captions: next }];
          });
        return clips.length > 0 && (await commands.setCaptions(clips)) !== null;
      }),
    [commands, inTurn],
  );

  /** Changes the captions of every clip in one step. Resolves true when something changed. */
  const editAll = useCallback(
    (change: (cues: CaptionCue[]) => CaptionCue[]) =>
      inTurn(async (content) => {
        const clips = content.composition.tracks
          .filter((track) => !track.locked)
          .flatMap((track) => track.clips)
          .flatMap((clip) => {
            const captions = clip.effects?.captions;
            if (!captions) return [];
            const cues = change(captions.cues);
            return JSON.stringify(cues) === JSON.stringify(captions.cues) ? [] : [{ clipId: clip.id, captions: { ...captions, cues } }];
          });
        return clips.length > 0 && (await commands.setCaptions(clips)) !== null;
      }),
    [commands, inTurn],
  );

  /** Takes the place of the captions these clips have. Resolves to the number that were placed. */
  const importSrt = useCallback(
    async (file: string, preset: CaptionPreset) => {
      let placed = 0;
      await inTurn(async (content) => {
        const found = placeCaptions(fromSrt(file), content.composition);
        const style = content.composition.tracks.flatMap((track) => track.clips).find((clip) => clip.effects?.captions?.style)?.effects?.captions?.style;
        if (found.length === 0) return false;
        const done = (await commands.setCaptions(found.map(({ clipId, cues }) => ({ clipId, captions: { preset, cues, ...(style ? { style } : {}) } })))) !== null;
        if (done) placed = found.reduce((sum, { cues }) => sum + cues.length, 0);
        return done;
      });
      return placed;
    },
    [commands, inTurn],
  );

  return { importSrt, job, starting, problem, make, cancel, edit, editAll, setStyle };
}

export type CaptionTools = ReturnType<typeof useCaptions>;
