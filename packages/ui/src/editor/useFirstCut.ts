import type { CompositionView } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { changedNothing, describeFirstCut, type FirstCutChoices, type FirstCutHost, prepareFirstCut } from '../../../media-local/src/first-cut';
import { musicKey } from '../../../media-local/src/music';
import { isOpenTask } from '../agent/agentText';
import type { AgentsState } from '../agent/useAgents';
import { describeError } from '../errors';
import type { LocalMediaAsset } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { waveformKey } from './mediaArtwork';
import type { LocalEditorCommands } from './useLocalEditor';

const POLL_MS = 400;

export type FirstCutState =
  | { step: 'closed' }
  /** `failed` says why the agent did not do it. */
  | { step: 'choose'; failed: string | null; wanted: string }
  | { step: 'working'; doing: string; progress: number | null }
  | { step: 'done'; lines: string[]; changed: boolean }
  | { step: 'problem'; text: string };

/** What the agent was given, to take it back when it does not get to the end. */
interface AgentRun {
  taskId: string;
  undoCount: number;
  changes: number;
  startedAt: string;
}

const wait = (signal: AbortSignal) =>
  new Promise<void>((done, stop) => {
    const timer = setTimeout(done, POLL_MS);
    signal.addEventListener('abort', () => (clearTimeout(timer), stop(signal.reason as Error)), { once: true });
  });

/** The videos of a project that nobody has worked on yet. A project with captions, text, music or two pieces of one file has been. */
export function untouched(composition: CompositionView): boolean {
  if (composition.titles?.length) return false;
  const clips = composition.tracks.flatMap((track) => track.clips.map((clip) => ({ clip, track })));
  const pictures = clips.filter(({ track }) => track.kind === 'VIDEO').map(({ clip }) => clip.assetId);
  return new Set(pictures).size === pictures.length && clips.every(({ clip, track }) => !clip.effects?.captions && track.role !== 'MUSIC' && track.role !== 'SFX');
}

/** What the agent is asked when the window was used. The user's own words are left as they are. */
export function requestText(choices: FirstCutChoices, wish: string): string {
  const parts = [choices.pauses && 'remove the pauses', choices.captions && 'add captions', choices.zooms && 'zoom in gently on some pieces', choices.music && 'add quiet music under the voice'].filter(Boolean);
  return `Make a first cut of my video${parts.length > 0 ? `: ${parts.join(', ')}` : ''}.${wish.trim() ? ` ${wish.trim()}` : ''}`;
}

/** "Make my first cut". Lives with the editor, because the agent goes on while the window is closed. */
export function useFirstCut({
  projectId,
  composition,
  assets,
  mediaId,
  commands,
  agents,
}: {
  projectId: string;
  composition: CompositionView | undefined;
  assets: LocalMediaAsset[];
  /** The file that is chosen in the media panel. */
  mediaId: string | null;
  commands: LocalEditorCommands;
  agents: AgentsState;
}) {
  const { platform } = useSession();
  const speech = platform.captions?.speech;
  const [state, setState] = useState<FirstCutState>({ step: 'closed' });
  const [dismissed, setDismissed] = useState(false);
  const control = useRef<AbortController | null>(null);
  const latest = useRef({ composition, assets });
  latest.current = { composition, assets };
  useEffect(() => () => control.current?.abort(new Error('Stopped')), []);

  const videos = useMemo(() => assets.filter((asset) => asset.kind === 'VIDEO' && asset.bindingStatus === 'available'), [assets]);
  const empty = !composition?.tracks.some((track) => track.kind === 'VIDEO' && track.clips.length > 0);
  const onTimeline = useMemo(() => new Set(composition?.tracks.filter((track) => track.kind === 'VIDEO').flatMap((track) => track.clips.map((clip) => clip.assetId))), [composition]);
  const usable = empty ? videos : videos.filter((asset) => onTimeline.has(asset.id));
  const candidate = usable.find((asset) => asset.id === mediaId) ?? usable[0];
  const sound = useQuery({
    queryKey: waveformKey(candidate?.id ?? 'none'),
    queryFn: () => platform.getLocalWaveform!(projectId, candidate!.id),
    enabled: Boolean(candidate && platform.getLocalWaveform),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  const ready = candidate !== undefined;
  const status = useQuery({
    queryKey: queryKeys.speechStatus,
    queryFn: () => speech!.status(),
    enabled: speech !== undefined && state.step === 'choose',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const open = useCallback((failed: string | null = null, wanted = '') => setState({ step: 'choose', failed, wanted }), []);
  const close = useCallback(() => setState({ step: 'closed' }), []);
  const cancel = useCallback(() => control.current?.abort(new Error('Stopped')), []);

  /** Without AI, by fixed rules. `noSpeech` is the reason why captions were wanted and cannot be made. */
  const make = useCallback(
    async (choices: FirstCutChoices, videoId: string | null, noSpeech: string | null = null) => {
      const { composition: before, assets: files } = latest.current;
      if (!before) return;
      const abort = new AbortController();
      control.current = abort;
      const { signal } = abort;
      const say = (doing: string, progress: number | null = null) => !signal.aborted && setState({ step: 'working', doing, progress });
      const extra: string[] = noSpeech ? [noSpeech] : [];
      const host: FirstCutHost = {
        signal,
        newId: () => crypto.randomUUID(),
        hasSound: async (id) => !platform.getLocalWaveform || (await platform.getLocalWaveform(projectId, id)) !== null,
        pauses: async (id) => (platform.findLocalPauses ? platform.findLocalPauses(projectId, id) : []),
        loudness: (parts) => (platform.measureLocalSound ? platform.measureLocalSound(projectId, parts).catch(() => parts.map(() => null)) : Promise.resolve(parts.map(() => null))),
        words: async (ids) => {
          const read = async () => new Map((await speech!.words(projectId)).flatMap((file) => (file.words && ids.includes(file.assetId) ? [[file.assetId, file.words] as const] : [])));
          const known = await read();
          const unheard = ids.filter((id) => !known.has(id));
          if (unheard.length > 0) {
            let job = await speech!.listen(projectId, unheard);
            const stop = () => void speech!.cancel(job.id).catch(() => undefined);
            signal.addEventListener('abort', stop, { once: true });
            while (job.status === 'RUNNING') {
              say('Writing down what is said', job.progress);
              await wait(signal);
              job = (await speech!.get(job.id)) ?? { ...job, status: 'FAILED' };
            }
            signal.removeEventListener('abort', stop);
            if (job.status !== 'SUCCEEDED') throw new Error(job.error ?? 'The speech could not be written down.');
          }
          say('Making the cut');
          return read();
        },
      };
      try {
        say('Looking for pauses');
        let wanted = choices;
        const prepare = () => prepareFirstCut(before, files, wanted, videoId, host);
        const plan = await prepare().catch((error: unknown) => {
          signal.throwIfAborted();
          if (!wanted.captions || !speech) throw error;
          // Speech recognition can fail on its own. Everything else is still worth having.
          wanted = { ...wanted, captions: false };
          return prepare().then((next) => {
            extra.push(`No captions: ${describeError(error)}`);
            return next;
          });
        });
        signal.throwIfAborted();
        let cut: Awaited<ReturnType<typeof plan.withMusic>> | typeof plan.cut = plan.cut;
        if (plan.track) {
          say('Adding music');
          const music = await platform.addLocalSound!(projectId, musicKey(plan.track)).catch(() => null);
          signal.throwIfAborted();
          if (music) {
            await commands.refreshMedia();
            cut = await plan.withMusic(music.id);
          } else {
            plan.report.music = null;
            extra.push('No music added, because it could not be loaded');
          }
        }
        signal.throwIfAborted();
        say('Making the cut');
        const { report } = plan;
        if (!changedNothing(report)) {
          let problem = 'The cut could not be saved. Your project is as it was.';
          const same = JSON.stringify(before.tracks);
          const saved = await commands.setVisuals((now) => {
            if (JSON.stringify(now.tracks) !== same) throw new Error((problem = 'The timeline changed at the same time. Try that again.'));
            return { cut };
          });
          if (!saved) throw new Error(problem);
        }
        setState({ step: 'done', lines: [...describeFirstCut(report), ...extra], changed: !changedNothing(report) });
        setDismissed(true);
      } catch (error) {
        setState(signal.aborted ? { step: 'closed' } : { step: 'problem', text: describeError(error) });
      }
    },
    [commands, platform, projectId, speech],
  );

  const [run, setRun] = useState<AgentRun | null>(null);
  const [finished, setFinished] = useState<AgentRun | null>(null);
  const { overview } = agents;
  const overviewNow = useRef(overview);
  overviewNow.current = overview;
  const changesNow = () => overviewNow.current?.changes[projectId] ?? 0;

  /** The whole job for the agent. When it does not even start, the window offers the cut without AI. */
  const withAgent = useCallback(
    async (text: string, withoutAsking: boolean): Promise<boolean> => {
      setFinished(null);
      const known = new Set(overviewNow.current?.tasks.map((task) => task.id));
      const changes = overviewNow.current?.changes[projectId] ?? 0;
      const api = agents.api;
      if (!api) return false;
      try {
        const { undoCount } = await platform.getLocalProjectHistory!(projectId);
        await api.start({ projectId, instruction: text, folderIds: (overviewNow.current?.folders ?? []).map((folder) => folder.id), withoutAsking });
        const task = (await api.get()).tasks.find((item) => item.projectId === projectId && !known.has(item.id));
        if (task) setRun({ taskId: task.id, undoCount, changes, startedAt: task.createdAt });
        setState({ step: 'closed' });
        setDismissed(true);
        return true;
      } catch (error) {
        open(describeError(error), text);
        return true;
      }
    },
    [agents.api, open, platform, projectId],
  );

  /** Takes back what the agent did, unless the user has made edits of their own since then. */
  const takeBack = useCallback(
    async (job: AgentRun): Promise<'none' | 'done' | 'mixed'> => {
      const { undoCount } = await platform.getLocalProjectHistory!(projectId);
      const steps = undoCount - job.undoCount;
      if (steps <= 0) return 'none';
      if (steps > changesNow() - job.changes) return 'mixed';
      for (let i = 0; i < steps; i++) if (!(await commands.undo())) return 'mixed';
      return 'done';
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [commands, platform, projectId],
  );
  const task = run ? overview?.tasks.find((item) => item.id === run.taskId) : undefined;
  const ended = task && !isOpenTask(task) && task.status !== 'paused' ? task.status : null;
  useEffect(() => {
    if (!run || !ended) return;
    setRun(null);
    if (ended === 'finished') {
      if (changesNow() > run.changes) setFinished(run);
      return;
    }
    const why = ended === 'cancelled' ? 'It was stopped.' : (task?.error ?? 'It did not finish.');
    void takeBack(run)
      .then(async (back) => {
        // It could not go on from here, because what it did is gone.
        if (back === 'done') await agents.api?.control(run.taskId, 'remove').catch(() => undefined);
        return back;
      })
      .then((back) => open(`${why} ${back === 'mixed' ? 'You changed the video too, so its edits are still there. Undo takes them back.' : 'Your project is as it was.'}`, ''))
      .catch((error: unknown) => open(`${why} ${describeError(error)}`, ''));
    // Once for each run, when it ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, ended]);

  const undoAll = useCallback(async () => {
    if (finished) {
      const back = await takeBack(finished);
      setFinished(null);
      if (back === 'mixed') setState({ step: 'problem', text: 'You changed the video too, so not everything can be taken back at once. Use Undo step by step.' });
      return;
    }
    await commands.undo();
    setState({ step: 'closed' });
  }, [commands, finished, takeBack]);

  return {
    state,
    ready,
    /** The button is offered until the first cut is made or the video was edited in another way. */
    offered: ready && sound.data !== undefined && sound.data !== null && !dismissed && !run && composition !== undefined && untouched(composition),
    /** The agent made it, and all of it can be taken back at once. */
    agentDone: finished !== null,
    videos: empty ? videos : [],
    videoId: candidate?.id ?? null,
    hasVoice: sound.data !== null,
    speech: speech ? (status.data ? (status.data.ready ? ('ready' as const) : ('missing' as const)) : ('asking' as const)) : ('never' as const),
    checkSpeech: status.refetch,
    canAddMusic: Boolean(platform.addLocalSound),
    ai: overview?.setup.ready ? (overview.setup.scripted ? ('test' as const) : ('ai' as const)) : null,
    open,
    close,
    cancel,
    make,
    withAgent,
    undoAll,
    dismiss: useCallback(() => (setDismissed(true), setFinished(null)), []),
  };
}

export type FirstCut = ReturnType<typeof useFirstCut>;
