import type { AssetView, CommandPayloadInput, CommandResult, CommandType } from '@acp/contracts';
import { compareRational, rationalSeconds } from '@acp/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Field, Modal, Notice, Spinner, TextInput } from '../components/primitives';
import { describeError } from '../errors';
import type { ProjectCommands } from '../hooks/useProjectCommands';
import type { LocalMediaAsset, LocalProjectContentView, LocalRenderJobView } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { useAgentRuntime } from '../hooks/useAgentRuntime';
import { DualViewers } from './project/editor/DualViewers';
import { InspectorPanel } from '../components/InspectorPanel';
import { AgentPanel } from '../components/AgentPanel';
import { LocalTimelinePanel } from './LocalTimelinePanel';

export function LocalEditorScreen({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { platform } = useSession();
  const queryClient = useQueryClient();
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const selectedClipId = selectedClipIds[0] ?? null;
  const [selectedLocalId, setSelectedLocalId] = useState<string | null>(null);
  const [playheadSeconds, setPlayheadSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [renderJob, setRenderJob] = useState<LocalRenderJobView | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [relinkPrompt, setRelinkPrompt] = useState<{ assetId: string; fileName: string; reason: string } | null>(null);

  const project = useQuery({ queryKey: queryKeys.localProject(projectId), queryFn: () => platform.getLocalProject!(projectId) });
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

  const { state: agentState, actions: agentActions } = useAgentRuntime({ projectId, refresh });

  const importMedia = useMutation({
    mutationFn: () => platform.importLocalProjectMedia!(projectId),
    onSuccess: refresh,
    onError: (err) => setError(describeError(err)),
  });
  const checkpoint = useMutation({
    mutationFn: () => platform.checkpointLocalProject!(projectId),
    onError: (err) => setError(describeError(err)),
  });
  const renameProject = useMutation({
    mutationFn: (name: string) => platform.renameLocalProject!(projectId, name),
    onSuccess: async () => {
      setRenaming(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.localProject(projectId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.localProjects }),
      ]);
    },
    onError: (err) => setError(describeError(err)),
  });
  const relinkMedia = useMutation({
    mutationFn: (assetId: string) => platform.relinkLocalProjectMedia!(projectId, assetId),
    onSuccess: async (result, assetId) => {
      if (result.status === 'needs_confirmation') {
        setRelinkPrompt({ assetId, fileName: result.fileName, reason: result.reason });
        return;
      }
      if (result.status === 'relinked') await refresh();
    },
    onError: (err) => setError(describeError(err)),
  });

  const commands = useMemo<ProjectCommands>(
    () => ({
      busy: null,
      error: null,
      pendingConfirmation: null,
      clearError: () => setError(null),
      async run<T extends CommandType, R = unknown>(type: T, payload: CommandPayloadInput<T>) {
        try {
          if (type === 'AddClip') {
            const result = await platform.addLocalClip!(projectId, payload as CommandPayloadInput<'AddClip'>);
            await refresh();
            return { operationId: result.clipId, revision: result.revision, replayed: false, result: { clipId: result.clipId } } as CommandResult<R>;
          }
          if (type === 'MoveClip') {
            const result = await platform.moveLocalClip!(projectId, payload as CommandPayloadInput<'MoveClip'>);
            await refresh();
            return { operationId: (payload as CommandPayloadInput<'MoveClip'>).clipId, revision: result.revision, replayed: false, result: { clipId: (payload as CommandPayloadInput<'MoveClip'>).clipId } } as CommandResult<R>;
          }
          if (type === 'TrimClip') {
            const result = await platform.trimLocalClip!(projectId, payload as CommandPayloadInput<'TrimClip'>);
            await refresh();
            return { operationId: (payload as CommandPayloadInput<'TrimClip'>).clipId, revision: result.revision, replayed: false, result: { clipId: (payload as CommandPayloadInput<'TrimClip'>).clipId } } as CommandResult<R>;
          }
          if (type === 'SplitClip') {
            const result = await platform.splitLocalClip!(projectId, payload as CommandPayloadInput<'SplitClip'>);
            await refresh();
            return { operationId: (payload as CommandPayloadInput<'SplitClip'>).clipId, revision: result.revision, replayed: false, result: { clipId: (payload as CommandPayloadInput<'SplitClip'>).clipId } } as CommandResult<R>;
          }
          if (type === 'RemoveClip') {
            const result = await platform.removeLocalClip!(projectId, payload as CommandPayloadInput<'RemoveClip'>);
            await refresh();
            return { operationId: (payload as CommandPayloadInput<'RemoveClip'>).clipId, revision: result.revision, replayed: false, result: { clipId: (payload as CommandPayloadInput<'RemoveClip'>).clipId } } as CommandResult<R>;
          }
          setError('This local editor does not support that command.');
          return null;
        } catch (err) {
          setError(describeError(err));
          return null;
        }
      },
    }),
    [platform, projectId, refresh],
  );

  const undo = useCallback(async () => {
    if (!history.data?.canUndo) return;
    try {
      await platform.undoLocalEdit!(projectId);
      await refresh();
    } catch (err) {
      setError(describeError(err));
    }
  }, [history.data?.canUndo, platform, projectId, refresh]);

  const redo = useCallback(async () => {
    if (!history.data?.canRedo) return;
    try {
      await platform.redoLocalEdit!(projectId);
      await refresh();
    } catch (err) {
      setError(describeError(err));
    }
  }, [history.data?.canRedo, platform, projectId, refresh]);

  useEffect(() => {
    if (renderJob?.status !== 'RUNNING' || !platform.getLocalRenderJob) return;
    const timer = window.setInterval(() => {
      void platform.getLocalRenderJob!(renderJob.id).then((job) => {
        if (job) setRenderJob(job);
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [platform, renderJob?.id, renderJob?.status]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName ?? '')) return;
      if (e.key === ' ' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setPlaying((value) => !value);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlaying(false);
        setPlayheadSeconds((t) => Math.max(0, t - (e.shiftKey ? 1 : 1 / 30)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlaying(false);
        setPlayheadSeconds((t) => t + (e.shiftKey ? 1 : 1 / 30));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.shiftKey) {
        e.preventDefault();
        void redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        void undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        void redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId) {
        e.preventDefault();
        void commands.run('RemoveClip', { clipId: selectedClipId }).then((result) => {
          if (result) setSelectedClipIds([]);
        });
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && selectedClipId && content.data) {
        const clip = content.data.composition.tracks.flatMap((track) => track.clips).find((item) => item.id === selectedClipId);
        const at = rationalSeconds(playheadSeconds);
        const end = clip
          ? {
              numerator: clip.start.numerator * clip.duration.denominator + clip.duration.numerator * clip.start.denominator,
              denominator: clip.start.denominator * clip.duration.denominator,
            }
          : null;
        if (!clip || !end || compareRational(at, clip.start) <= 0 || compareRational(at, end) >= 0) return;
        e.preventDefault();
        void commands.run('SplitClip', { clipId: selectedClipId, at });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [commands, content.data, playheadSeconds, redo, selectedClipId, undo]);

  if (project.isPending || content.isPending || media.isPending || history.isPending) {
    return (
      <div className="splash">
        <Spinner label="Opening local project" />
      </div>
    );
  }
  if (project.isError || content.isError || media.isError || history.isError || !project.data || !content.data || !history.data) {
    return (
      <main className="page">
        <Notice tone="error">{describeError(project.error ?? content.error ?? media.error ?? history.error)}</Notice>
        <Button onClick={onClose}>Back to local projects</Button>
      </main>
    );
  }

  const localAssets = media.data ?? [];
  const previewProject = {
    composition: content.data.composition,
    assets: localAssets.map(toAssetView),
  };
  const hasClips = content.data.composition.tracks.some((track) => track.clips.length > 0);
  const canRender = Boolean(platform.renderLocalComposition && hasClips);
  const renderBusy = renderJob?.status === 'RUNNING';

  const startLocalExport = async () => {
    if (!platform.renderLocalComposition || !content.data) return;
    if (!hasClips) {
      setExportNotice({ tone: 'error', text: 'Add clips before exporting.' });
      return;
    }
    setExportNotice(null);
    setError(null);
    try {
      const job = await platform.renderLocalComposition(projectId, content.data.revision, content.data.composition);
      setRenderJob(job);
      if (job.status === 'FAILED') {
        setExportNotice({ tone: 'error', text: job.error ?? 'Export render failed.' });
      }
    } catch (err) {
      setExportNotice({ tone: 'error', text: describeError(err) });
    }
  };

  const saveLocalExport = async () => {
    if (!renderJob || renderJob.status !== 'SUCCEEDED' || !platform.exportLocalRender) return;
    setExportNotice(null);
    try {
      const result = await platform.exportLocalRender(renderJob.id);
      if (result.saved) {
        setExportNotice({ tone: 'info', text: 'Export complete.' });
      } else {
        setExportNotice({ tone: 'info', text: 'Export cancelled.' });
      }
    } catch (err) {
      setExportNotice({ tone: 'error', text: describeError(err) });
    }
  };

  return (
    <div className="app app-nle">
      <main className="page project-page editor-page">
        <div className="page-header editor-titlebar">
          <Button variant="ghost" onClick={onClose} aria-label="Back to local projects">
            Local projects
          </Button>
          <h1>{project.data.name}</h1>
          <Button variant="ghost" onClick={() => setRenaming(true)}>
            Rename
          </Button>
          <div className="header-spacer" />
          <Button variant="ghost" disabled={!history.data.canUndo} onClick={() => void undo()}>
            Undo
          </Button>
          <Button variant="ghost" disabled={!history.data.canRedo} onClick={() => void redo()}>
            Redo
          </Button>
          <Button variant="ghost" busy={checkpoint.isPending} onClick={() => checkpoint.mutate()}>
            Checkpoint
          </Button>
          {platform.renderLocalComposition ? (
            <Button variant="secondary" busy={renderBusy} disabled={!canRender || renderBusy} onClick={() => void startLocalExport()}>
              Export MP4
            </Button>
          ) : null}
          {renderJob?.status === 'RUNNING' && platform.cancelLocalRender ? (
            <Button
              variant="ghost"
              onClick={() => {
                void platform.cancelLocalRender!(renderJob.id);
                setExportNotice({ tone: 'info', text: 'Export cancelled.' });
              }}
            >
              Cancel export {renderJob.progress}%
            </Button>
          ) : null}
          {renderJob?.status === 'SUCCEEDED' && platform.exportLocalRender ? (
            <Button variant="primary" onClick={() => void saveLocalExport()}>
              Save MP4
            </Button>
          ) : null}
          <Button variant="primary" busy={importMedia.isPending} onClick={() => importMedia.mutate()}>
            Import local
          </Button>
        </div>
        {error ? (
          <Notice tone="error" action={<Button variant="ghost" onClick={() => setError(null)}>Dismiss</Button>}>
            {error}
          </Notice>
        ) : null}
        {exportNotice ? (
          <Notice tone={exportNotice.tone} action={<Button variant="ghost" onClick={() => setExportNotice(null)}>Dismiss</Button>}>
            {exportNotice.text}
          </Notice>
        ) : null}
        {renderJob?.status === 'FAILED' && !exportNotice ? (
          <Notice tone="error" action={<Button variant="ghost" onClick={() => setRenderJob(null)}>Dismiss</Button>}>
            {renderJob.error ?? 'Export render failed.'}
          </Notice>
        ) : null}
        {renderJob?.status === 'CANCELLED' && !exportNotice ? (
          <Notice tone="info" action={<Button variant="ghost" onClick={() => setRenderJob(null)}>Dismiss</Button>}>
            Export cancelled.
          </Notice>
        ) : null}
        {renaming ? (
          <RenameLocalProjectDialog
            initialName={project.data.name}
            busy={renameProject.isPending}
            error={renameProject.isError ? describeError(renameProject.error) : null}
            onClose={() => setRenaming(false)}
            onSave={(name) => renameProject.mutate(name)}
          />
        ) : null}
        {relinkPrompt ? (
          <Notice
            tone="warning"
            action={
              <>
                <Button
                  variant="primary"
                  onClick={() => {
                    void platform.confirmLocalProjectRelink!(projectId, relinkPrompt.assetId, true).then(async () => {
                      setRelinkPrompt(null);
                      await refresh();
                    }).catch((err) => setError(describeError(err)));
                  }}
                >
                  Relink anyway
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    void platform.confirmLocalProjectRelink!(projectId, relinkPrompt.assetId, false).finally(() => setRelinkPrompt(null));
                  }}
                >
                  Cancel
                </Button>
              </>
            }
          >
            {relinkPrompt.reason} Selected file: {relinkPrompt.fileName}
          </Notice>
        ) : null}
        <div className="editor-shell page-edit">
          <div className="editor-workspace">
            <LocalMediaPool
              assets={localAssets}
              selectedLocalId={selectedLocalId}
              onSelect={setSelectedLocalId}
              onAdd={(asset) => void commands.run('AddClip', { assetId: asset.id, trackKind: asset.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO' })}
              onRelink={(assetId) => relinkMedia.mutate(assetId)}
            />
            <DualViewers
              project={previewProject}
              selectedAssetId={selectedLocalId}
              selectedLocalId={selectedLocalId}
              localAssets={localAssets}
              playheadSeconds={playheadSeconds}
              playing={playing}
              onPlayingChange={setPlaying}
              onPlayheadChange={setPlayheadSeconds}
            />
            <InspectorPanel
              selectedClipId={selectedClipId}
              selectedAssetId={selectedLocalId}
              localAsset={localAssets.find((a) => a.id === selectedLocalId) ?? null}
              project={project.data}
              content={content.data}
              assets={localAssets}
              commands={commands}
              canEdit={true}
              onLocalRelink={(assetId) => relinkMedia.mutate(assetId)}
            />
            <AgentPanel projectId={projectId} state={agentState} actions={agentActions} />
          </div>
          <LocalTimelinePanel
            content={content.data}
            assets={localAssets.map((asset) => ({ id: asset.id, fileName: asset.fileName }))}
            playheadSeconds={playheadSeconds}
            selectedClipIds={selectedClipIds}
            onSelectClips={setSelectedClipIds}
            onPlayheadChange={setPlayheadSeconds}
            onMove={async (clipId, start) => {
              await platform.moveLocalClip!(projectId, { clipId, start });
              await refresh();
            }}
            onTrim={async (payload) => {
              await platform.trimLocalClip!(projectId, payload);
              await refresh();
            }}
            onSplit={async (clipId, at) => {
              await platform.splitLocalClip!(projectId, { clipId, at });
              await refresh();
            }}
            onRemove={async (clipId) => {
              await platform.removeLocalClip!(projectId, { clipId });
              setSelectedClipIds([]);
              await refresh();
            }}
            onAddTrack={async (kind) => {
              await platform.addLocalTrack!(projectId, { kind });
              await refresh();
            }}
            onRenameTrack={async (trackId, name) => {
              await platform.renameLocalTrack!(projectId, { trackId, name });
              await refresh();
            }}
            onReorderTracks={async (trackIds) => {
              await platform.reorderLocalTracks!(projectId, { trackIds });
              await refresh();
            }}
            onRemoveTrack={async (trackId, relocateToTrackId) => {
              await platform.removeLocalTrack!(projectId, { trackId, relocateToTrackId });
              await refresh();
            }}
            onLink={async (clipIds) => {
              await platform.linkLocalClips!(projectId, { clipIds });
              await refresh();
            }}
            onUnlink={async (clipIds) => {
              await platform.unlinkLocalClips!(projectId, { clipIds });
              await refresh();
            }}
          />
        </div>
      </main>
    </div>
  );
}

function RenameLocalProjectDialog({
  initialName,
  busy,
  error,
  onClose,
  onSave,
}: {
  initialName: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim());
  };
  return (
    <Modal
      title="Rename local project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} disabled={!name.trim()} onClick={() => onSave(name.trim())}>
            Save name
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field label="Name">
          {(id) => <TextInput id={id} autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

function LocalMediaPool({
  assets,
  selectedLocalId,
  onSelect,
  onAdd,
  onRelink,
}: {
  assets: LocalMediaAsset[];
  selectedLocalId: string | null;
  onSelect: (id: string | null) => void;
  onAdd: (asset: LocalMediaAsset) => void;
  onRelink: (assetId: string) => void;
}) {
  return (
    <section className="editor-panel media-bin" aria-label="Media">
      <div className="nle-panel-title">
        <span>Media Pool</span>
        <span className="nle-panel-meta">{assets.length}</span>
      </div>
      <div className="media-pool-body">
        <div className="media-pool-main">
          {assets.length === 0 ? <p className="field-hint">Import local video or audio to add it to the timeline.</p> : null}
          <div className="media-grid" role="list">
            {assets.map((asset, index) => (
              <div
                key={asset.id}
                role="listitem"
                className={`media-item${asset.id === selectedLocalId ? ' selected' : ''}`}
                draggable={asset.bindingStatus === 'available'}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-acp-asset', asset.id);
                  e.dataTransfer.effectAllowed = 'copy';
                }}
              >
                <button
                  type="button"
                  className="media-item-select"
                  aria-label={`Local media ${index + 1}: ${asset.fileName}`}
                  onClick={() => onSelect(asset.id === selectedLocalId ? null : asset.id)}
                >
                  <span className="media-thumb">
                    {asset.bindingStatus !== 'available' ? (
                      <span className="media-fallback">{asset.bindingStatus === 'missing' ? 'Missing' : asset.bindingStatus === 'unsupported' ? 'Unsupported' : 'Unreadable'}</span>
                    ) : asset.kind === 'VIDEO' ? (
                      <video src={asset.previewUrl} muted preload="metadata" className="media-thumb-video" />
                    ) : (
                      <span className="media-fallback">{asset.kind}</span>
                    )}
                  </span>
                  <span className="media-local-name">{asset.fileName}</span>
                </button>
                {asset.bindingStatus === 'available' ? (
                  <button type="button" className="add-clip" aria-label="Add local media to timeline" onClick={() => onAdd(asset)}>
                    +
                  </button>
                ) : (
                  <button type="button" className="relink-media" aria-label={`Relink ${asset.fileName}`} onClick={() => onRelink(asset.id)}>
                    Relink
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function toAssetView(asset: LocalMediaAsset): AssetView {
  return {
    id: asset.id,
    kind: asset.kind,
    source: 'LOCAL_IMPORT',
    locality: 'LOCAL_ONLY',
    fileName: asset.fileName,
    mimeType: asset.mimeType,
    sizeBytes: asset.sizeBytes,
    width: asset.width,
    height: asset.height,
    sha256: asset.sha256,
    durationSeconds: asset.durationSeconds,
    codec: asset.codec,
    frameRate: asset.frameRate,
    mediaIndexVersion: null,
    previewUrl: asset.previewUrl,
    previewUrlExpiresAt: null,
    createdAt: asset.probedAt,
    provenance: {
      generationId: null,
      prompt: null,
      negativePrompt: null,
      provider: null,
      modelKey: null,
      isMock: false,
      creativeDirectionId: null,
      aspectRatio: null,
      seed: null,
      variationIndex: null,
      revisedPrompt: null,
      creditsCharged: null,
    },
  };
}

export type { LocalProjectContentView };
