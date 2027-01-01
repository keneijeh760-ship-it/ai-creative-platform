import type { TextTitle, TrackView } from '@acp/contracts';
import { musicKey, type MusicTrack } from '../../../media-local/src/music';
import type { SoundEffect } from '../../../media-local/src/sound-effects';
import { type Sticker, stickerKey } from '../../../media-local/src/stickers';
import type { LocalMediaAsset } from '../platform';
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAgents } from '../agent/useAgents';
import { Button, Modal, Notice, Spinner } from '../components/primitives';
import { type AssistantStarts, AssistantPanel } from '../editor/AssistantPanel';
import { neverAsks } from '../editor/assistantMode';
import { assistantThreads } from '../editor/assistantThread';
import { captionTarget } from '../editor/captions';
import { CaptionsPanel } from '../editor/CaptionsPanel';
import { TranscriptPanel } from '../editor/TranscriptPanel';
import { useTranscript } from '../editor/useTranscript';
import {
  clipEnd,
  clipStart,
  framesPerSecond,
  nearestFreeStart,
  planPlayback,
  toTime,
  trackSpans,
} from '../editor/composition';
import { TooltipLayer } from '../editor/controls';
import { GroupDialog, ReplaceDialog } from '../editor/CutDialogs';
import { FindCutsDialog } from '../editor/FindCutsDialog';
import { ExportDialog } from '../editor/ExportDialog';
import { FirstCutBar, FirstCutDialog } from '../editor/FirstCut';
import { Inspector } from '../editor/Inspector';
import { isHidden } from '../editor/beta';
import { Resizer, usePanelLayout } from '../editor/layout';
import { useEditorView } from '../editor/simpleView';
import { useMarkers } from '../editor/markers';
import { MediaPool } from '../editor/MediaPool';
import { LiveValue, PlaybackClock } from '../editor/playback';
import type { LiveEffects } from '../editor/ProgramMonitor';
import { ShortcutsDialog, useShortcuts } from '../editor/shortcuts';
import type { SourceMoment, SourceRange } from '../editor/SourceMonitor';
import { Timeline, type TimelineHandle, type TimelineTool } from '../editor/Timeline';
import { TopBar } from '../editor/TopBar';
import { useAssistant } from '../editor/useAssistant';
import { useCaptions } from '../editor/useCaptions';
import { useExport } from '../editor/useExport';
import { useFirstCut } from '../editor/useFirstCut';
import { useLocalEditor } from '../editor/useLocalEditor';
import { usePauses } from '../editor/usePauses';
import { useSmoothCopies } from '../editor/useSmoothCopies';
import { useVisuals } from '../editor/useVisuals';
import { hasGraphic } from '../../../media-local/src/graphics';
import { GraphicInspector } from '../editor/GraphicInspector';
import { TextInspector } from '../editor/TextInspector';
import { useTimelineActions } from '../editor/useTimelineActions';
import { type FrameChange, Viewer, type ViewerMode } from '../editor/Viewer';
import { describeError } from '../errors';
import type { FrameFormat, ProjectVersionView } from '../project/types';
import { VersionsDialog } from '../project/VersionsDialog';
import { useSession } from '../session';
import { useVoiceover } from '../voice/useVoiceover';
import { VoiceoverBar } from '../voice/VoiceoverBar';
import { placeRecording } from '../record/placeRecording';
import { RecordDialog } from '../record/RecordDialog';
import type { SavedPart } from '../record/types';
import { UnfinishedTakes } from '../record/UnfinishedTakes';
import { DEFAULT_FRAME_SHAPE, shapeOf } from '../../../media-local/src/frame-layout';

const STILL_FALLBACK_SECONDS = 3;
const STICKER_SECONDS = 3;
const NO_ASSETS: LocalMediaAsset[] = [];

export function LocalEditorScreen({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const editor = useLocalEditor(projectId);
  const { project, content, media, history, commands, refresh } = editor;
  const [clock] = useState(() => new PlaybackClock());
  const [live] = useState(() => new LiveValue<LiveEffects>(null));
  const [selection, setSelection] = useState<string[]>([]);
  const [mediaId, setMediaId] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewerMode>('program');
  const [tool, setTool] = useState<TimelineTool>('select');
  const [snap, setSnap] = useState(true);
  const [dialog, setDialog] = useState<'export' | 'record' | 'shortcuts' | 'versions' | 'replace' | 'group' | 'cuts' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const timeline = useRef<TimelineHandle>(null);
  const dragAsset = useRef<LocalMediaAsset | null>(null);
  const { layout, resize, toggle, reset } = usePanelLayout();
  const view = useEditorView();
  const exporter = useExport(projectId);
  const { platform } = useSession();
  const captionTools = useCaptions(projectId, commands, refresh);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const captionsShown = captionsOpen && layout.inspector;
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const transcriptShown = transcriptOpen && !captionsOpen && layout.inspector;
  const [moment, setMoment] = useState<SourceMoment | null>(null);
  const agents = useAgents();
  const agentChanges = agents.overview?.changes[projectId] ?? 0;
  useEffect(() => {
    if (agentChanges > 0) void refresh();
  }, [agentChanges, refresh]);
  const data = content.data;
  const composition = data?.composition;
  const assets = media.data ?? NO_ASSETS;
  const { played, smooth } = useSmoothCopies(projectId, assets, clock);
  const fps = composition ? framesPerSecond(composition) : 30;
  const pauses = usePauses(projectId, composition);
  const plan = useMemo(
    () => (composition ? planPlayback(composition, played, pauses) : { entries: [], duration: 0, brollWindows: [] }),
    [composition, played, pauses],
  );
  clock.configure(plan.duration, fps);
  useEffect(() => {
    // No frames are drawn while minimised, so nothing could stop a clip at its end.
    const onHide = () => document.hidden && clock.pause();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      clock.dispose();
    };
  }, [clock]);

  const items = useMemo(
    () => (composition?.tracks ?? []).flatMap((track) => track.clips.map((clip) => ({ clip, track }))),
    [composition],
  );
  const transcriptTools = useTranscript({ projectId, composition, assets, commands, open: transcriptShown });
  const toggleTranscript = useCallback(() => {
    setTranscriptOpen(!transcriptShown);
    setCaptionsOpen(false);
    if (!layout.inspector) toggle('inspector');
  }, [layout.inspector, toggle, transcriptShown]);
  const hearsSpeech = platform.captions?.speech !== undefined;
  const transcriptButton = useMemo(() => (hearsSpeech ? { open: transcriptShown, onToggle: toggleTranscript } : undefined), [hearsSpeech, toggleTranscript, transcriptShown]);
  // The captions panel takes the place of the inspector, next to the picture it is about.
  const offersCaptions =
    platform.captions !== undefined &&
    composition !== undefined;
  const toggleCaptions = useCallback(() => {
    setCaptionsOpen(!captionsShown);
    setTranscriptOpen(false);
    if (!layout.inspector) toggle('inspector');
  }, [captionsShown, layout.inspector, toggle]);
  const togglePanel = useCallback(
    (panel: 'media' | 'inspector' | 'assistant') =>
      panel === 'inspector' && (captionsShown || transcriptShown) ? (setCaptionsOpen(false), setTranscriptOpen(false)) : toggle(panel),
    [captionsShown, toggle, transcriptShown],
  );
  const captionsButton = useMemo(
    () => (offersCaptions ? { open: captionsShown, onToggle: toggleCaptions } : undefined),
    [captionsShown, offersCaptions, toggleCaptions],
  );
  const topBarLayout = useMemo(() => ({ ...layout, inspector: layout.inspector && !captionsShown && !transcriptShown }), [captionsShown, layout, transcriptShown]);
  // Undo, the assistant and splits can remove clips that were selected.
  const selectedIds = useMemo(() => {
    const present = new Set(items.map((item) => item.clip.id));
    return selection.filter((id) => present.has(id));
  }, [items, selection]);
  const primary =
    selectedIds.length > 0
      ? items.find((item) => item.clip.id === selectedIds[selectedIds.length - 1])
      : undefined;
  const usedAssetIds = useMemo(() => new Set(items.map((item) => item.clip.assetId)), [items]);
  // Text is copied with the same keys as clips. The newest copy is the one that is pasted.
  const [copiedTitle, setCopiedTitle] = useState<TextTitle | null>(null);
  const forgetTitle = useCallback(() => setCopiedTitle(null), []);
  const actions = useTimelineActions({
    content: data,
    assets,
    clock,
    selectedIds,
    commands,
    onSelect: setSelection,
    onNotice: setNotice,
    onCopy: forgetTitle,
  });
  const markers = useMarkers({ content: data, clock, commands, onNotice: setNotice });
  const visuals = useVisuals({ projectId, composition, plan, clock, selectedIds, commands, onSelect: setSelection, onNotice: setNotice });
  const { selectTitle } = visuals;
  const chosenTitle = selectedIds.length === 0 ? visuals.title : null;
  const assistant = useAssistant({ projectId, content: data, assets, refresh });
  const firstCut = useFirstCut({ projectId, composition, assets, mediaId, commands, agents });
  /** Asked for in words. Where captions cannot be made from speech, the panel that opens a caption file is shown. */
  const askedForCaptions = async (request: Parameters<AssistantStarts['captions']>[0]) => {
    const { speech } = platform.captions ?? {};
    const hasVideo = items.some(({ clip, track }) => track.kind === 'VIDEO' && assets.some((asset) => asset.id === clip.assetId && asset.kind === 'VIDEO'));
    if (!hasVideo) return assistant.answer(request, 'Put a video on the timeline first. Then ask again.');
    if (!captionsShown) toggleCaptions();
    if (!speech) return assistant.answer(request, 'Captions cannot be made from speech in the browser yet. The Windows app can do that. Here you can open a caption file (SRT): use "Open SRT file" in the Captions panel, which is open now.');
    const ready = await speech.status().then((now) => now.ready, () => false);
    if (!ready) return assistant.answer(request, 'Speech recognition is not set up on this computer yet. Press "Set up speech recognition" in the Captions panel, or open a caption file (SRT) there.');
    assistant.answer(request, 'Making captions from what is said. The Captions panel shows how far it is.');
    void captionTools.make({ clipIds: null, preset: 'hormozi_pop' });
  };
  const starts: AssistantStarts = {
    ready: firstCut.ready,
    withAgent: firstCut.withAgent,
    open: (request) => {
      clock.pause();
      firstCut.open(null, request?.text ?? '');
      if (request) assistant.answer(request, 'Choose what to do in the window that is open now.');
    },
    captions: (request) => void askedForCaptions(request),
  };

  const select = useCallback(
    (ids: string[]) => {
      setSelection(ids);
      selectTitle(null);
      setMode('program');
    },
    [selectTitle],
  );
  const selectMedia = useCallback(
    (id: string) => {
      clock.pause();
      setMediaId(id);
      setSelection([]);
      setMode('source');
    },
    [clock],
  );

  const showInFile = useCallback(
    (assetId: string, seconds: number) => {
      selectMedia(assetId);
      setMoment({ assetId, seconds });
    },
    [selectMedia],
  );

  const place = useCallback(
    async (
      asset: LocalMediaAsset,
      range: SourceRange | null,
      target?: { trackId: string; start: number },
    ) => {
      const span = range
        ? {
            inPoint: toTime(range.inSeconds, fps),
            outPoint: toTime(range.outSeconds, fps),
            duration: toTime(range.outSeconds - range.inSeconds, fps),
          }
        : {};
      const id = await commands.addClip({
        asset,
        ...span,
        ...(target ? { trackId: target.trackId, start: toTime(target.start, fps) } : {}),
      });
      if (id) select([id]);
    },
    [commands, fps, select],
  );
  const append = useCallback(
    (asset: LocalMediaAsset, range: SourceRange | null = null) => void place(asset, range),
    [place],
  );
  const addWhole = useCallback((asset: LocalMediaAsset) => void place(asset, null), [place]);
  const insertAtPlayhead = useCallback(
    (asset: LocalMediaAsset, range: SourceRange | null) => {
      const kind = asset.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO';
      const tracks = (composition?.tracks ?? [])
        .filter((track) => track.kind === kind && !track.locked)
        .sort((a, b) => a.sortIndex - b.sortIndex);
      const length = range
        ? range.outSeconds - range.inSeconds
        : (asset.durationSeconds ?? STILL_FALLBACK_SECONDS);
      const at = clock.getTime();
      const fits =
        tracks.find((track) => nearestFreeStart(trackSpans(track, new Set()), at, length) === at) ??
        tracks[0];
      if (!fits) return setNotice(`Every ${kind.toLowerCase()} track is locked.`);
      void place(asset, range, {
        trackId: fits.id,
        start: nearestFreeStart(trackSpans(fits, new Set()), at, length),
      });
    },
    [clock, composition, place],
  );
  /** At the playhead, on a sound effects or music track that is free there. Speech never has to move for it. */
  const addSound = useCallback(
    async (sound: SoundEffect) => {
      const at = clock.getTime();
      const asset = await commands.addSound(sound.id);
      if (!asset) return;
      const length = asset.durationSeconds ?? sound.seconds;
      const free = (tracks: readonly TrackView[]) =>
        tracks
          .filter((track) => track.kind === 'AUDIO' && track.role !== 'PRIMARY_AUDIO' && !track.locked)
          .sort((a, b) => Number(b.role === 'SFX') - Number(a.role === 'SFX') || a.sortIndex - b.sortIndex)
          .find((track) => Math.abs(nearestFreeStart(trackSpans(track, new Set()), at, length) - at) < 0.5 / fps);
      const track =
        free(composition?.tracks ?? []) ?? free((await commands.addEffectsTrack())?.composition.tracks ?? []);
      if (track) await place(asset, null, { trackId: track.id, start: at });
    },
    [clock, commands, composition, fps, place],
  );
  /** At the playhead, on a track of its own where that one is taken. It ends with the pictures, or is there for all of its length. */
  const addMusic = useCallback(
    async (track: MusicTrack) => {
      const at = clock.getTime();
      const asset = await commands.addSound(musicKey(track));
      if (!asset) return;
      const whole = asset.durationSeconds ?? track.seconds;
      const end = Math.max(0, ...(composition?.tracks ?? []).filter((item) => item.kind === 'VIDEO').flatMap((item) => item.clips.map(clipEnd)));
      const length = end - at >= 1 ? Math.min(whole, end - at) : whole;
      const free = (tracks: readonly TrackView[]) =>
        tracks
          .filter((item) => item.kind === 'AUDIO' && item.role === 'MUSIC' && item.name !== 'Voiceover' && !item.locked && !item.muted)
          .sort((a, b) => a.sortIndex - b.sortIndex)
          .find((item) => Math.abs(nearestFreeStart(trackSpans(item, new Set()), at, length) - at) < 0.5 / fps);
      const target = free(composition?.tracks ?? []) ?? free((await commands.addMusicTrack())?.composition.tracks ?? []);
      if (target) await place(asset, length < whole ? { inSeconds: 0, outSeconds: length } : null, { trackId: target.id, start: at });
    },
    [clock, commands, composition, fps, place],
  );
  /** At the playhead, over everything that is there. */
  const addSticker = useCallback(
    async (sticker: Sticker) => {
      const at = clock.getTime();
      const asset = await commands.addSound(stickerKey(sticker));
      if (!asset) return;
      const pictures = (tracks: readonly TrackView[]) => tracks.filter((track) => track.kind === 'VIDEO').sort((a, b) => a.sortIndex - b.sortIndex);
      // The highest track, so that no picture hides it. The first one holds the video itself.
      const free = (tracks: readonly TrackView[]) => {
        const top = pictures(tracks).slice(1).at(-1);
        return top && !top.locked && !top.muted && Math.abs(nearestFreeStart(trackSpans(top, new Set()), at, STICKER_SECONDS) - at) < 0.5 / fps ? top : undefined;
      };
      const track = free(composition?.tracks ?? []) ?? free((await commands.addTrack('VIDEO'))?.composition.tracks ?? []);
      if (!track) return;
      const id = await commands.addClip({ asset, trackId: track.id, start: toTime(at, fps), duration: toTime(STICKER_SECONDS, fps), effects: { layout: { x: 0.5, y: 0.5, scale: 0.3 } } });
      if (id) select([id]);
    },
    [clock, commands, composition, fps, select],
  );
  /** On the voiceover track where it was said, or on a new one when another recording is there already. */
  const saveVoiceover = useCallback(
    async (recording: Uint8Array<ArrayBuffer>, at: number, seconds: number) => {
      const taken = assets.map((asset) => /^Voiceover (\d+)/.exec(asset.fileName)?.[1]).map(Number);
      const asset = await commands.addRecording(`Voiceover ${Math.max(0, ...taken.filter(Number.isFinite)) + 1}`, recording);
      const free = (tracks: readonly TrackView[]) =>
        tracks.find(
          (track) =>
            track.kind === 'AUDIO' &&
            track.name === 'Voiceover' &&
            !track.locked &&
            Math.abs(nearestFreeStart(trackSpans(track, new Set()), at, asset.durationSeconds ?? seconds) - at) < 0.5 / fps,
        );
      const track = free(composition?.tracks ?? []) ?? free((await commands.addVoiceTrack())?.composition.tracks ?? []);
      if (track) await place(asset, null, { trackId: track.id, start: at });
      setNotice(track ? 'Voiceover added to the timeline.' : 'Voiceover saved with your media.');
    },
    [assets, commands, composition, fps, place],
  );
  /** After everything that is there, so that one take after another makes the video. One undo step. */
  const saveTake = useCallback(
    async (parts: SavedPart[]) => {
      await refresh();
      const { composition: now } = await platform.getLocalProjectContent!(projectId);
      const { actions: steps, start } = placeRecording(parts, now);
      const placed = await commands.batch(steps);
      if (placed) clock.seek(start);
      setMode('program');
      setNotice(placed ? 'Recording added to the timeline.' : 'Recording saved with your media.');
    },
    [clock, commands, platform, projectId, refresh],
  );
  const recordVideo = useCallback(() => {
    clock.pause();
    setDialog('record');
  }, [clock]);
  const voiceover = useVoiceover({ clock, inBrowser: platform.kind === 'web', save: saveVoiceover });
  const { start: startVoiceover } = voiceover;
  const recordVoiceover = useCallback(() => {
    setMode('program');
    startVoiceover();
  }, [startVoiceover]);
  const dropAsset = useCallback(
    (asset: LocalMediaAsset, trackId: string, start: number) => void place(asset, null, { trackId, start }),
    [place],
  );
  const relink = useCallback((assetId: string) => void commands.relink(assetId), [commands]);
  const showProgram = useCallback(() => setMode('program'), []);

  const setFrame = useCallback((change: FrameChange) => void commands.setFrame(change), [commands]);

  const checkpoint = useCallback(() => {
    void commands.checkpoint().then((saved) => saved && setNotice('Checkpoint saved.'));
  }, [commands]);
  const { projectTools } = platform;
  const openVersions = useCallback(() => setDialog('versions'), []);
  const copyProject = useCallback(async () => {
    const copy = await commands.copyProject();
    if (copy) setNotice(`Copied as ${copy.name}. You find it in your projects.`);
  }, [commands]);
  const restoreVersion = async (version: ProjectVersionView) => {
    const next = await commands.restoreVersion(version.id);
    if (next) setNotice(`${version.name} is back. Undo takes you to where you were.`);
    return next !== null;
  };
  const [savingFrame, setSavingFrame] = useState(false);
  const saveFrame = useMemo(
    () =>
      projectTools && composition
        ? {
            busy: savingFrame,
            save: async (format: FrameFormat) => {
              clock.pause();
              setSavingFrame(true);
              const result = await commands.saveFrame(composition, { seconds: clock.getTime(), format });
              setSavingFrame(false);
              if (result?.saved) setNotice('Picture saved.');
            },
          }
        : undefined,
    [clock, commands, composition, projectTools, savingFrame],
  );
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const canUndo = history.data?.canUndo ?? false;
  const canRedo = history.data?.canRedo ?? false;
  const revision = data?.revision ?? 0;
  const undo = useCallback(
    () =>
      void commands
        .undo()
        .then((next) => next && assistantThreads.stepped(projectId, 'undo', revision, next.revision)),
    [commands, projectId, revision],
  );
  const redo = useCallback(
    () =>
      void commands
        .redo()
        .then((next) => next && assistantThreads.stepped(projectId, 'redo', revision, next.revision)),
    [commands, projectId, revision],
  );
  const onDrag = useCallback((asset: LocalMediaAsset | null) => {
    dragAsset.current = asset;
  }, []);
  const rename = useCallback((name: string) => void commands.rename(name), [commands]);
  const openExport = useCallback(() => {
    clock.pause();
    setDialog('export');
  }, [clock]);
  const openShortcuts = useCallback(() => setDialog('shortcuts'), []);
  const openReplace = () => (actions.replaceable ? setDialog('replace') : setNotice('Select one clip to replace its file.'));
  const openGroup = () => (actions.canGroup ? setDialog('group') : setNotice('Select at least two clips to group.'));
  const pasteTitle = async (title: TextTitle) => {
    const added = { ...title, id: crypto.randomUUID(), startSeconds: clock.getTime() };
    if (await commands.setVisuals((now) => ({ titles: [...(now.titles ?? []), added] }))) selectTitle(added.id);
  };
  const importMedia = useCallback(() => void commands.importMedia(), [commands]);

  const transport = (run: () => void) => () => {
    showProgram();
    run();
  };
  useShortcuts({
    toggle: transport(clock.toggle),
    faster: transport(() => clock.play(clock.getState().playing ? 2 : 1)),
    pause: clock.pause,
    step: (frames) => transport(() => clock.step(frames))(),
    jump: (seconds) =>
      transport(() => {
        clock.pause();
        clock.seek(clock.getTime() + seconds);
      })(),
    start: transport(() => {
      clock.pause();
      clock.seek(0);
    }),
    end: transport(() => {
      clock.pause();
      clock.seek(clock.getDuration());
    }),
    split: actions.split,
    splitAll: actions.splitAll,
    copy: () => {
      if (!chosenTitle) return actions.copy();
      setCopiedTitle(chosenTitle);
      setNotice('Text copied.');
    },
    cut: () => {
      if (!chosenTitle) return actions.cut();
      setCopiedTitle(chosenTitle);
      void visuals.removeTitle(chosenTitle.id);
    },
    paste: () => void (copiedTitle ? pasteTitle(copiedTitle) : actions.paste()),
    duplicate: () => void (chosenTitle ? visuals.copyTitle(chosenTitle.id) : actions.duplicate()),
    replace: openReplace,
    group: openGroup,
    ungroup: actions.ungroup,
    selectAfter: actions.selectAfter,
    marker: markers.add,
    toMarker: markers.jump,
    removeGap: actions.removeGap,
    remove: () => (visuals.title && selectedIds.length === 0 ? void visuals.removeTitle(visuals.title.id) : actions.remove()),
    undo: () => canUndo && undo(),
    redo: () => canRedo && redo(),
    nudge: actions.nudge,
    trim: actions.trimToPlayhead,
    zoom: (direction) => timeline.current?.zoom(direction),
    fit: () => timeline.current?.fit(),
    snap: () => setSnap((on) => !on),
    tool: setTool,
    deselect: () => {
      setSelection([]);
      selectTitle(null);
      setTool('select');
    },
    help: openShortcuts,
  });

  const failure = project.error ?? content.error ?? media.error ?? history.error;
  if (!project.data || !data || !composition || !media.data || !history.data) {
    return failure ? (
      <main className="page">
        <Notice tone="error">{describeError(failure)}</Notice>
        <div>
          <Button onClick={onClose}>Back to local projects</Button>
        </div>
      </main>
    ) : (
      <div className="splash">
        <Spinner label="Opening local project" />
      </div>
    );
  }

  const primaryAsset = primary ? assets.find((asset) => asset.id === primary.clip.assetId) : undefined;
  const mediaAsset = assets.find((asset) => asset.id === mediaId) ?? null;
  const groups = data.linkGroups ?? [];
  const started = assets.length > 0 || items.length > 0 || visuals.titles.length > 0;
  // An empty project has nothing to inspect, so the simple view gives that room to the picture.
  const inspectorShown = layout.inspector && (view === 'full' || started || captionsShown || transcriptShown);
  const message = editor.error ?? notice;

  return (
    <div
      className={`ed-app${view === 'simple' ? ' is-simple' : ''}`}
      style={
        {
          '--media-w': layout.media ? `${layout.mediaWidth}px` : '0px',
          '--inspector-w': inspectorShown ? `${layout.inspectorWidth}px` : '0px',
          '--assistant-w': layout.assistant ? `${layout.assistantWidth}px` : '0px',
          '--timeline-h': `${layout.timelineHeight}px`,
        } as CSSProperties
      }
    >
      <TopBar
        name={project.data.name}
        saving={editor.saving}
        canUndo={canUndo}
        canRedo={canRedo}
        canExport={items.length > 0}
        exportState={exporter.state}
        layout={topBarLayout}
        onClose={onClose}
        onRename={rename}
        onUndo={undo}
        onRedo={redo}
        onCheckpoint={checkpoint}
        onVersions={projectTools ? openVersions : undefined}
        onCopy={projectTools ? copyProject : undefined}
        onShortcuts={openShortcuts}
        onResetLayout={reset}
        onToggle={togglePanel}
        captions={captionsButton}
        transcript={transcriptButton}
        onExport={openExport}
        questions={agents.overview?.approvals.length ?? 0}
        started={started}
      />
      <main className="ed-work">
        <div className="ed-upper">
          {layout.media ? (
            <>
              <MediaPool
                assets={assets}
                usedAssetIds={usedAssetIds}
                selectedId={mode === 'source' ? mediaId : null}
                importing={editor.importing}
                started={started}
                onSelect={selectMedia}
                onAdd={addWhole}
                onRelink={relink}
                onImport={importMedia}
                onDragAsset={onDrag}
                onAddMusic={addMusic}
                onAddSound={addSound}
                onAddSticker={addSticker}
                visuals={visuals}
                onRecord={platform.recording && !isHidden('part:record') ? recordVideo : undefined}
                voiceover={platform.addLocalRecording ? { ...voiceover, start: recordVoiceover } : null}
              />
              <Resizer
                label="Resize media panel"
                size="mediaWidth"
                value={layout.mediaWidth}
                edge="end"
                onResize={resize}
              />
            </>
          ) : null}
          <Viewer
            mode={mode}
            composition={composition}
            plan={plan}
            clock={clock}
            live={live}
            source={played.find((asset) => asset.id === mediaId) ?? null}
            smooth={smooth}
            moment={moment}
            onMode={setMode}
            onFrame={setFrame}
            saveFrame={saveFrame}
            onRelink={relink}
            onAppend={append}
            onInsertAtPlayhead={insertAtPlayhead}
          />
          {inspectorShown ? (
            <>
              <Resizer
                label="Resize inspector"
                size="inspectorWidth"
                value={layout.inspectorWidth}
                edge="start"
                onResize={resize}
              />
              {captionsShown ? (
                <CaptionsPanel
                  projectId={projectId}
                  composition={composition}
                  targetClipId={captionTarget(primary, composition, groups, assets)}
                  hasVideo={items.some(
                    ({ clip, track }) =>
                      track.kind === 'VIDEO' && assets.some((asset) => asset.id === clip.assetId && asset.kind === 'VIDEO'),
                  )}
                  clock={clock}
                  tools={captionTools}
                  live={live}
                  onJump={showProgram}
                  onClose={toggleCaptions}
                />
              ) : transcriptShown ? (
                <TranscriptPanel
                  projectId={projectId}
                  composition={composition}
                  assets={assets}
                  clock={clock}
                  tools={transcriptTools}
                  onJump={showProgram}
                  onShowFile={showInFile}
                  onClose={toggleTranscript}
                />
              ) : visuals.title && hasGraphic(visuals.title) && selectedIds.length === 0 ? (
                <GraphicInspector key={visuals.title.id} title={visuals.title} composition={composition} duration={plan.duration} live={live} visuals={visuals} />
              ) : visuals.title && selectedIds.length === 0 ? (
                <TextInspector key={visuals.title.id} title={visuals.title} composition={composition} duration={plan.duration} live={live} visuals={visuals} />
              ) : (
                <Inspector
                  visuals={visuals}
                  composition={composition}
                  project={project.data}
                  assets={assets}
                  clip={primary?.clip ?? null}
                  track={primary?.track ?? null}
                  selectedCount={selectedIds.length}
                  linkedCount={
                    primary
                      ? (groups.find((group) => group.clipIds.includes(primary.clip.id))?.clipIds.length ?? 1)
                      : 1
                  }
                  mediaAsset={mode === 'source' ? mediaAsset : null}
                  live={live}
                  commands={commands}
                  onRelink={relink}
                />
              )}
            </>
          ) : null}
        </div>
        <FirstCutBar cut={firstCut} />
        <Resizer
          label="Resize timeline"
          size="timelineHeight"
          value={layout.timelineHeight}
          edge="start"
          onResize={resize}
        />
        <Timeline
          content={data}
          assets={assets}
          clock={clock}
          selectedIds={selectedIds}
          tool={tool}
          snap={snap}
          commands={commands}
          actions={actions}
          dragAsset={dragAsset}
          handle={timeline}
          onTool={setTool}
          onSnap={setSnap}
          onSelect={select}
          onDropAsset={dropAsset}
          onNotice={setNotice}
          onReplace={openReplace}
          onGroup={openGroup}
          onFindCuts={() => setDialog('cuts')}
          markers={markers}
          visuals={visuals}
        />
      </main>
      {layout.assistant ? (
        <>
          <Resizer
            label="Resize assistant"
            size="assistantWidth"
            value={layout.assistantWidth}
            edge="start"
            onResize={resize}
          />
          <AssistantPanel
            projectId={projectId}
            agents={agents}
            starts={starts}
            projectName={project.data.name}
            composition={composition}
            selected={
              primary
                ? {
                    id: primary.clip.id,
                    name: primaryAsset?.fileName ?? 'Selected clip',
                    start: clipStart(primary.clip),
                    end: clipEnd(primary.clip),
                    hasPicture: primary.track.kind === 'VIDEO',
                    hasSound: primaryAsset?.kind !== 'IMAGE',
                  }
                : null
            }
            clock={clock}
            fps={fps}
            thread={assistant.thread}
            working={assistant.working}
            revision={data.revision}
            onSend={assistant.send}
            onStop={() => void assistant.stop()}
            onApply={() => void assistant.apply()}
            onReject={assistant.reject}
            onUndo={undo}
            onClear={assistant.clear}
            onClose={() => toggle('assistant')}
          />
        </>
      ) : null}
      {message ? (
        <div
          className={`ed-toast${editor.error ? ' is-error' : ''}`}
          role={editor.error ? 'alert' : 'status'}
        >
          <span>{message}</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              editor.clearError();
              setNotice(null);
            }}
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <VoiceoverBar voiceover={voiceover} />
      <FirstCutDialog cut={firstCut} withoutAsking={neverAsks} />
      {platform.recording && dialog === 'record' ? (
        <RecordDialog
          projectId={projectId}
          api={platform.recording}
          projectShape={shapeOf(composition)?.id ?? DEFAULT_FRAME_SHAPE}
          inBrowser={platform.kind === 'web'}
          onSaved={saveTake}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {platform.recording ? <UnfinishedTakes projectId={projectId} api={platform.recording} hidden={dialog !== null} onSaved={saveTake} /> : null}
      {dialog === 'export' ? (
        <ExportDialog
          composition={composition}
          revision={data.revision}
          plan={plan}
          state={exporter.state}
          onStart={(options) => void exporter.start(data.revision, composition, options)}
          onCancel={() => void exporter.cancel()}
          onSave={() => void exporter.save()}
          {...(platform.posting && !isHidden('part:posting') ? { posting: platform.posting } : {})}
          onClose={() => {
            setDialog(null);
            // A finished or failed run has been read; the next visit starts from the settings again.
            if (['failed', 'cancelled', 'saved'].includes(exporter.state.phase)) exporter.reset();
          }}
        />
      ) : null}
      {dialog === 'replace' && actions.replaceable ? (
        <ReplaceDialog
          clip={actions.replaceable.clip}
          track={actions.replaceable.track}
          assets={assets}
          onClose={() => setDialog(null)}
          onReplace={(asset) => {
            setDialog(null);
            void actions.replace(actions.replaceable!.clip, asset);
          }}
        />
      ) : null}
      {dialog === 'cuts' && actions.searchable ? (
        <FindCutsDialog
          clip={actions.searchable.clip}
          asset={actions.searchable.asset}
          fps={framesPerSecond(composition)}
          onClose={() => setDialog(null)}
          onSplit={(frames) => {
            setDialog(null);
            void actions.splitAtCuts(actions.searchable!.clip, frames);
          }}
        />
      ) : null}
      {dialog === 'group' ? (
        <GroupDialog
          suggestion={actions.groupName}
          onClose={() => setDialog(null)}
          onGroup={(name) => {
            setDialog(null);
            void actions.group(name);
          }}
        />
      ) : null}
      {dialog === 'versions' && projectTools ? <VersionsDialog projectId={projectId} tools={projectTools} onRestore={restoreVersion} onClose={() => setDialog(null)} /> : null}
      {dialog === 'shortcuts' ? <ShortcutsDialog onClose={() => setDialog(null)} /> : null}
      {editor.relinkPrompt ? (
        <Modal
          title="Use a different file?"
          onClose={() => void commands.confirmRelink(editor.relinkPrompt!.assetId, false)}
          footer={
            <>
              <Button
                variant="ghost"
                onClick={() => void commands.confirmRelink(editor.relinkPrompt!.assetId, false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => void commands.confirmRelink(editor.relinkPrompt!.assetId, true)}
              >
                Relink anyway
              </Button>
            </>
          }
        >
          <p>{editor.relinkPrompt.fileName}</p>
          <p>{editor.relinkPrompt.reason}</p>
        </Modal>
      ) : null}
      <TooltipLayer />
    </div>
  );
}
