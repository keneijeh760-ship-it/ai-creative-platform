import { type ClipCaptions, type ClipEffects, clipSpeed, type CompositionView, type LocalCut, type RationalTime, rationalToSeconds, type TextTitle, type TimelineMarker, type LocalTimelineEditAction } from '@acp/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ProjectFormat } from '../../../media-local/src/project-format';
import { type Retiming, shownPiece } from '../../../media-local/src/speed-curve';
import type { SoundEffectId } from '../../../media-local/src/sound-effects';
import type { SoundPart, SoundSettings } from '../../../media-local/src/voice';
import { describeError } from '../errors';
import type { ClipTiming, LocalMediaAsset, LocalProjectContentView, TimelineFill } from '../platform';
import type { FrameRequest, LogoCorner } from '../project/types';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { framesPerSecond, normaliseEffects, toTime } from './composition';
import { levelsOf, planLevels } from './evenLevels';
import { coveredSound, type LineUpResult, placeFor, videosFor } from './lineUp';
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
  markers?: TimelineMarker[];
  cut?: LocalCut;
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
    const soundCopy = (assetId: string, settings: SoundSettings) =>
      attempt(async () => {
        const made = await platform.cleanLocalSound!(projectId, assetId, settings);
        await refresh();
        return made;
      });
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
      /** The shape, size and frame rate of the video, and how every clip fills it. Any of them. */
      setFrame: (change: ProjectFormat & { framing?: 'fit' | 'fill' }) =>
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
      addSound: (soundId: SoundEffectId | `sticker:${string}` | `music:${string}`) =>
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
      /** Plays a clip from a better copy of its sound, or from its own again without settings. `plain` also puts the level back. */
      setSound: async (clipId: string, assetId: string, settings: SoundSettings | null, plain = false) => {
        const copy = settings && (await soundCopy(assetId, settings));
        if (settings && !copy) return null;
        return edit(() => {
          const now = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!;
          const clip = now.composition.tracks.flatMap((track) => track.clips).find((item) => item.id === clipId);
          if (!clip) return Promise.resolve(now);
          const { cleanAssetId: _asset, cleanWith: _with, ...level } = clip.effects?.audio ?? {};
          const audio = { ...(plain ? {} : level), ...(copy ? { cleanAssetId: copy.id, cleanWith: settings } : {}) };
          return platform.setLocalClipEffects!(projectId, { clipId, effects: normaliseEffects({ ...clip.effects, audio }) });
        });
      },
      /** Puts a copy with a speed curve, or one that plays backwards, in the place of a clip. Null goes back to the original at normal speed. */
      retimeClip: async (clipId: string, change: Pick<Retiming, 'points' | 'backwards'> | null) => {
        const put = (timing: ClipTiming) => edit(() => platform.setLocalVisuals!(projectId, { baseRevision: revision(), timing }));
        if (!change) return put({ clipId, copyId: null });
        const composition = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!.composition;
        const clips = composition.tracks.flatMap((track) => track.clips);
        const clip = clips.find((item) => item.id === clipId);
        if (!clip) return null;
        const linked = clips.find((item) => item.assetId === clip.assetId && (item.linkedClipId === clipId || clip.linkedClipId === item.id));
        const cleaned = clip.effects?.audio?.cleanAssetId ?? linked?.effects?.audio?.cleanAssetId;
        const old = clip.effects?.retimed;
        const { assetId, ...piece } = shownPiece({
          ...{ assetId: clip.assetId, inPoint: rationalToSeconds(clip.inPoint), duration: rationalToSeconds(clip.duration), speed: clipSpeed(clip) },
          ...(old ? { retimed: old } : {}),
        });
        const made = await attempt(async () => {
          // The sound of a copy is not on the clock of the original, so a voice that was cleaned after a curve is left out.
          const asset = await platform.retimeLocalMedia!(projectId, { assetId, ...(cleaned && !old ? { soundAssetId: cleaned } : {}), retiming: { ...piece, ...change }, frameRate: composition.frameRate });
          await refresh();
          return asset;
        });
        return made && put({ clipId, copyId: made.id, retimed: { assetId, ...piece, ...change } });
      },
      /** Brings these clips to one loudness, as one undo step. Tells how many changed and how many stay quieter than the rest. */
      evenOut: (clipIds: string[] | 'speech') =>
        attempt(async () => {
          const read = () => queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!.composition;
          const media = () => queryClient.getQueryData<LocalMediaAsset[]>(queryKeys.localProjectMedia(projectId)) ?? [];
          const measure = (parts: SoundPart[]) => platform.measureLocalSound!(projectId, parts);
          const found = await levelsOf(clipIds, read(), media(), measure);
          const changes = await planLevels(found, async (assetId, settings) => (await soundCopy(assetId, settings))?.id ?? null, measure);
          if (changes.length === 0) return { changed: 0, quiet: 0 };
          const done = await edit(() => {
            const now = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!;
            const clips = new Map(now.composition.tracks.flatMap((track) => track.clips.map((clip) => [clip.id, clip] as const)));
            return platform.setLocalVisuals!(projectId, {
              baseRevision: now.revision,
              clips: changes.flatMap(({ clipId, audio }) => {
                const clip = clips.get(clipId);
                return clip ? [{ clipId, effects: normaliseEffects({ ...clip.effects, audio: { ...clip.effects?.audio, ...audio } }) }] : [];
              }),
            });
          });
          return done && { changed: changes.length, quiet: changes.filter((change) => change.quiet).length };
        }),
      /** Moves a recording to where its sound fits that of a video on the timeline, as one undo step. */
      lineUp: (clipId: string) =>
        attempt(async (): Promise<LineUpResult> => {
          const read = () => queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!.composition;
          const media = () => queryClient.getQueryData<LocalMediaAsset[]>(queryKeys.localProjectMedia(projectId)) ?? [];
          const clipOf = (id: string) => read().tracks.flatMap((track) => track.clips).find((clip) => clip.id === id);
          const recording = clipOf(clipId);
          if (!recording) return { status: 'none' };
          const near = rationalToSeconds(recording.inPoint) + rationalToSeconds(recording.duration) / 2;
          for (const { id, assetId } of videosFor(read(), media(), recording)) {
            const offset = await platform.matchLocalSound!(projectId, recording.assetId, assetId, near);
            if (offset === null) continue;
            // Both may have been moved or removed while the files were compared.
            const [now, video] = [clipOf(clipId), clipOf(id)];
            if (!now || !video) return { status: 'none' };
            const place = placeFor(read(), now, video, offset);
            if (typeof place === 'string') return { status: place };
            const fps = framesPerSecond(read());
            const moved = Math.abs(place.start - place.inPoint - (rationalToSeconds(now.start) - rationalToSeconds(now.inPoint)));
            const exact = (seconds: number): RationalTime => ({ numerator: Math.round(seconds * 48_000), denominator: 48_000 });
            if (moved >= 0.001) {
              const saved = await edit(() => platform.trimLocalClip!(projectId, { clipId, start: toTime(place.start, fps), duration: toTime(place.duration, fps), inPoint: exact(place.inPoint) }));
              if (!saved) return { status: 'none' };
            }
            return { status: 'done', moved, cover: coveredSound(read(), media(), assetId, place) };
          }
          return { status: 'none' };
        }),
      /** As quiet as the volume goes, as one undo step. */
      turnDown: (clipIds: string[]) =>
        edit(() => {
          const now = queryClient.getQueryData<LocalProjectContentView>(queryKeys.localProjectContent(projectId))!;
          const clips = now.composition.tracks.flatMap((track) => track.clips).filter((clip) => clipIds.includes(clip.id));
          return platform.setLocalVisuals!(projectId, {
            baseRevision: now.revision,
            clips: clips.map((clip) => ({ clipId: clip.id, effects: normaliseEffects({ ...clip.effects, audio: { ...clip.effects?.audio, gainDb: -40 } }) })),
          });
        }),
      /** After something outside of these commands added media. */
      refreshMedia: refresh,
      addMusicTrack: () => edit(() => platform.addLocalTrack!(projectId, { kind: 'AUDIO', name: 'Music' })),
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
      /** The other project is not opened. */
      copyProject: () =>
        attempt(async () => {
          // An edit that is still being saved belongs in the copy.
          await queue.current;
          const copy = await platform.projectTools!.copy(projectId);
          await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
          return copy;
        }),
      saveFrame: (composition: CompositionView, request: FrameRequest) => attempt(() => platform.projectTools!.saveFrame(projectId, composition, request)),
      restoreVersion: (versionId: string) => edit(() => platform.projectTools!.restoreVersion(projectId, versionId)),
      placeLogo: async (corner: LogoCorner) => {
        const next = await edit(() => platform.projectTools!.placeLogo(projectId, corner));
        if (next) await refresh();
        return next;
      },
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
