import type { ClipCaptions, ClipEffects, CompositionView, RationalTime, TextTitle, LocalTimelineEditAction } from '@acp/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { FrameShapeId } from '../../../media-local/src/frame-layout';
import type { SoundEffectId } from '../../../media-local/src/sound-effects';
import { describeError } from '../errors';
import type { ClipTiming, LocalMediaAsset, LocalProjectContentView, TimelineFill } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { normaliseEffects } from './composition';
import { clearArtwork } from './mediaArtwork';

export interface RelinkPrompt {
  assetId: string;
  fileName: string;
  reason: string;
}

export interface AddClipInput {
  asset: Pick<LocalMediaAsset, 'id' | 'kind'>;
  trackId?: string;
  start?: RationalTime;
  inPoint?: RationalTime;
  outPoint?: RationalTime;
  duration?: RationalTime;
  effects?: ClipEffects;
}

export interface VisualsChange {
  titles?: TextTitle[];
  clips?: { clipId: string; effects: ClipEffects | null }[];
  timing?: ClipTiming;
  fill?: TimelineFill;
}

export type LocalEditorCommands = ReturnType<typeof useLocalEditor>['commands'];

/**
 * Data and edits for one local project. Every edit returns the new content, which goes straight into the cache:
 * the timeline updates in one step and imported media is not probed again after each edit.
 */
export function useLocalEditor(projectId: string) {
  const { platform } = useSession();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [importing, setImporting] = useState(false);
  const [relinkPrompt, setRelinkPrompt] = useState<RelinkPrompt | null>(null);

  const project = useQuery({
    queryKey: queryKeys.localProject(projectId),
    queryFn: () => platform.getLocalProject!(projectId),
  });
  const content = useQuery({
    queryKey: queryKeys.localProjectContent(projectId),
    queryFn: () => platform.getLocalProjectContent!(projectId),
  });
  const media = useQuery({
    queryKey: queryKeys.localProjectMedia(projectId),
    queryFn: () => platform.listLocalMedia!(projectId),
  });
  const history = useQuery({
    queryKey: queryKeys.localProjectHistory(projectId),
    queryFn: () => platform.getLocalProjectHistory!(projectId),
  });

  const refresh = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.localProjectContent(projectId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.localProjectMedia(projectId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.localProjectHistory(projectId) }),
    ]);
  }, [projectId, queryClient]);

  const attempt = useCallback(async <T>(work: () => Promise<T>): Promise<T | null> => {
    setPending((count) => count + 1);
    try {
      const result = await work();
      setError(null);
      return result;
    } catch (err) {
      setError(describeError(err));
      return null;
    } finally {
      setPending((count) => count - 1);
    }
  }, []);

  /** One edit at a time, so a quick second edit starts from the result of the first. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const edit = useCallback(
    (work: () => Promise<LocalProjectContentView>) => {
      const result = queue.current.then(() =>
        attempt(async () => {
          const next = await work();
          queryClient.setQueryData(queryKeys.localProjectContent(projectId), next);
          return next;
        }),
      );
      queue.current = result;
      return result.then(async (next) => {
        if (next) await queryClient.invalidateQueries({ queryKey: queryKeys.localProjectHistory(projectId) });
        return next;
      });
    },
    [attempt, projectId, queryClient],
  );

  const commands = useMemo(() => {
    const revision = () =>
      queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))?.revision ??
      0;
    return {
      addClip: async ({ asset, ...input }: AddClipInput): Promise<string | null> => {
        let clipId: string | null = null;
        await edit(async () => {
          const result = await platform.addLocalClip!(projectId, {
            assetId: asset.id,
            trackKind: asset.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO',
            ...input,
          });
          clipId = result.clipId;
          return result.content;
        });
        return clipId;
      },
      moveClip: (clipId: string, start: RationalTime, trackId?: string) =>
        edit(() => platform.moveLocalClip!(projectId, { clipId, start, ...(trackId ? { trackId } : {}) })),
      trimClip: (payload: {
        clipId: string;
        start?: RationalTime;
        duration?: RationalTime;
        inPoint?: RationalTime;
      }) => edit(() => platform.trimLocalClip!(projectId, payload)),
      splitClip: (clipId: string, at: RationalTime) =>
        edit(() => platform.splitLocalClip!(projectId, { clipId, at })),
      removeClip: (clipId: string) => edit(() => platform.removeLocalClip!(projectId, { clipId })),
      /** Several changes as one undo step. */
      batch: (actions: LocalTimelineEditAction[]) =>
        edit(() => platform.applyLocalEditBatch!(projectId, { baseRevision: revision(), actions })),
      setEffects: (clipId: string, effects: ClipEffects | null) =>
        edit(() => platform.setLocalClipEffects!(projectId, { clipId, effects })),
      /** The shape of the video, how every clip fills it, or both. */
      setFrame: (change: { shape?: FrameShapeId; framing?: 'fit' | 'fill' }) =>
        edit(() => platform.setLocalFrame!(projectId, { baseRevision: revision(), ...change })),
      /** Text on the video, or the effects of several clips, as one undo step. Worked out from the newest content. */
      setVisuals: (change: (now: CompositionView) => VisualsChange) =>
        edit(() => {
          const now = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!;
          return platform.setLocalVisuals!(projectId, { baseRevision: now.revision, ...change(now.composition) });
        }),
      /** Captions of several clips as one undo step. */
      setCaptions: (clips: { clipId: string; captions: ClipCaptions }[]) =>
        edit(() => platform.captions!.set(projectId, { baseRevision: revision(), clips })),
      setTrackState: (trackId: string, state: { muted?: boolean; locked?: boolean }) =>
        edit(() => platform.setLocalTrackState!(projectId, { trackId, ...state })),
      addTrack: (kind: 'VIDEO' | 'AUDIO') => edit(() => platform.addLocalTrack!(projectId, { kind })),
      addEffectsTrack: () =>
        edit(() => platform.addLocalTrack!(projectId, { kind: 'AUDIO', role: 'SFX', name: 'Sound effects' })),
      /** Brings a sound or sticker of the app into the project, not onto the timeline yet. */
      addSound: (soundId: SoundEffectId | `sticker:${string}`) =>
        attempt(async () => {
          const asset = await platform.addLocalSound!(projectId, soundId);
          await refresh();
          return asset;
        }),
      /** Sound made in the editor. Rejects instead of showing the problem, so that the caller can offer to try again. */
      addRecording: async (name: string, data: Uint8Array<ArrayBuffer>) => {
        const asset = await platform.addLocalRecording!(projectId, { name, data });
        await refresh();
        return asset;
      },
      /** Plays a clip from a copy of its sound without noise, or from its own sound again. */
      setCleanSound: async (clipId: string, assetId: string, on: boolean) => {
        const clean = on
          ? await attempt(async () => {
              const made = await platform.cleanLocalSound!(projectId, assetId);
              await refresh();
              return made;
            })
          : null;
        if (on && !clean) return null;
        return edit(() => {
          const now = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!;
          const clip = now.composition.tracks.flatMap((track) => track.clips).find((item) => item.id === clipId);
          if (!clip) return Promise.resolve(now);
          const { cleanAssetId: _before, ...audio } = clip.effects?.audio ?? {};
          const next = normaliseEffects({ ...clip.effects, audio: clean ? { ...audio, cleanAssetId: clean.id } : audio });
          return platform.setLocalClipEffects!(projectId, { clipId, effects: next });
        });
      },
      addVoiceTrack: () => edit(() => platform.addLocalTrack!(projectId, { kind: 'AUDIO', name: 'Voiceover' })),
      renameTrack: (trackId: string, name: string) =>
        edit(() => platform.renameLocalTrack!(projectId, { trackId, name })),
      reorderTracks: (trackIds: string[]) =>
        edit(() => platform.reorderLocalTracks!(projectId, { trackIds })),
      removeTrack: (trackId: string, relocateToTrackId?: string) =>
        edit(() =>
          platform.removeLocalTrack!(projectId, {
            trackId,
            ...(relocateToTrackId ? { relocateToTrackId } : {}),
          }),
        ),
      link: (clipIds: string[]) => edit(() => platform.linkLocalClips!(projectId, { clipIds })),
      unlink: (clipIds: string[]) => edit(() => platform.unlinkLocalClips!(projectId, { clipIds })),
      undo: () => edit(() => platform.undoLocalEdit!(projectId)),
      redo: () => edit(() => platform.redoLocalEdit!(projectId)),
      checkpoint: () => attempt(() => platform.checkpointLocalProject!(projectId)),
      importMedia: async () => {
        setImporting(true);
        try {
          await attempt(async () => {
            await platform.importLocalProjectMedia!(projectId);
            await refresh();
          });
        } finally {
          setImporting(false);
        }
      },
      rename: (name: string) =>
        attempt(async () => {
          const manifest = await platform.renameLocalProject!(projectId, name);
          queryClient.setQueryData(queryKeys.localProject(projectId), manifest);
          await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
          return manifest;
        }),
      relink: (assetId: string) =>
        attempt(async () => {
          const result = await platform.relinkLocalProjectMedia!(projectId, assetId);
          if (result.status === 'needs_confirmation')
            setRelinkPrompt({ assetId, fileName: result.fileName, reason: result.reason });
          if (result.status === 'relinked') {
            clearArtwork(queryClient, assetId);
            await refresh();
          }
        }),
      confirmRelink: (assetId: string, confirmed: boolean) => {
        setRelinkPrompt(null);
        return attempt(async () => {
          await platform.confirmLocalProjectRelink!(projectId, assetId, confirmed);
          if (!confirmed) return;
          clearArtwork(queryClient, assetId);
          await refresh();
        });
      },
    };
  }, [attempt, edit, platform, projectId, queryClient, refresh]);

  return {
    project,
    content,
    media,
    history,
    refresh,
    commands,
    error,
    clearError: useCallback(() => setError(null), []),
    saving: pending > 0,
    importing,
    relinkPrompt,
  };
}
