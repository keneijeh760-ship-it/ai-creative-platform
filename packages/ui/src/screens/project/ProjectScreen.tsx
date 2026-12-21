import { TERMINAL_GENERATION_STATUSES, rationalSeconds, type ProjectDetailView } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { WorkspaceModeSwitch } from '../../components/AppHeader';
import { ConfirmCommandDialog } from '../../components/ConfirmCommandDialog';
import { Badge, Button, Notice, Spinner, TextInput } from '../../components/primitives';
import { describeError } from '../../errors';
import { type LeaseState, useEditLease } from '../../hooks/useEditLease';
import { type ProjectCommands, useProjectCommands } from '../../hooks/useProjectCommands';
import type { LocalMediaAsset } from '../../platform';
import { queryKeys } from '../../queryKeys';
import { useApi, useMe } from '../../session';
import { AgentTab } from './editor/AgentTab';
import { ClipInspector } from './editor/ClipInspector';
import { ColorPage } from './editor/ColorPage';
import { DeliverPage } from './editor/DeliverPage';
import { DualViewers } from './editor/DualViewers';
import { findClip } from './editor/editorTime';
import { MediaBin } from './editor/MediaBin';
import { PageBar, type EditorPageId } from './editor/PageBar';
import { PropertiesPanel } from './editor/PropertiesPanel';
import { TimelinePanel } from './editor/TimelinePanel';

const ACTIVE_POLL_MS = 1_500;
const IDLE_POLL_MS = 15_000;

function hasActiveWork(p: ProjectDetailView | undefined): boolean {
  if (!p) return false;
  return (
    p.agentRuns.some((r) => r.status === 'QUEUED' || r.status === 'RUNNING') ||
    p.generations.some((g) => !TERMINAL_GENERATION_STATUSES.includes(g.status))
  );
}

export function ProjectScreen({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const api = useApi();
  const me = useMe();
  const [leaseToken, setLeaseToken] = useState<string | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [selectedLocalId, setSelectedLocalId] = useState<string | null>(null);
  const [localAssets, setLocalAssets] = useState<LocalMediaAsset[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playheadSeconds, setPlayheadSeconds] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [page, setPage] = useState<EditorPageId>('edit');
  const [mediaView, setMediaView] = useState<'grid' | 'list'>('grid');
  const onLocalAssetsChange = useCallback((assets: LocalMediaAsset[]) => setLocalAssets(assets), []);

  const project = useQuery({
    queryKey: queryKeys.project(projectId),
    queryFn: () => api.project(projectId, leaseToken),
    refetchInterval: (q) => (hasActiveWork(q.state.data) ? ACTIVE_POLL_MS : IDLE_POLL_MS),
  });
  const mayEdit = !!project.data && project.data.permissions.includes('project.edit');
  const { lease: rawLease, retry } = useEditLease(projectId, mayEdit);
  const lease: LeaseState = mayEdit && rawLease.status === 'viewOnly' ? { status: 'acquiring' } : rawLease;
  const heldToken = lease.status === 'held' ? lease.token : null;
  if (heldToken !== leaseToken) setLeaseToken(heldToken);

  const commands = useProjectCommands(projectId, project.data?.revision ?? 0, heldToken);
  const canEdit = !!project.data && mayEdit && !project.data.archived && lease.status === 'held';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName ?? '')) return;
      if (e.key === ' ' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        setPlaying((value) => !value);
      } else if (e.shiftKey && e.key === '2') {
        e.preventDefault();
        setPage('media');
      } else if (e.shiftKey && e.key === '4') {
        e.preventDefault();
        setPage('edit');
      } else if (e.shiftKey && e.key === '6') {
        e.preventDefault();
        setPage('color');
      } else if (e.shiftKey && e.key === '8') {
        e.preventDefault();
        setPage('deliver');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlaying(false);
        setPlayheadSeconds((t) => Math.max(0, t - (e.shiftKey ? 1 : 1 / 30)));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlaying(false);
        setPlayheadSeconds((t) => t + (e.shiftKey ? 1 : 1 / 30));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && canEdit && project.data) {
        e.preventDefault();
        void api.operations(projectId).then((ops) => {
          const latest = ops.find((op) => op.revision === project.data!.revision && op.reversible);
          if (latest) void commands.run('UndoOperation', { operationId: latest.id });
        });
      } else if (e.shiftKey && (e.key === 'Delete' || e.key === 'Backspace') && selectedClipId && canEdit && project.data) {
        e.preventDefault();
        const found = findClip(project.data.composition, selectedClipId);
        if (found) {
          void commands
            .run('RippleDeleteRange', { trackId: found.trackId, start: found.clip.start, duration: found.clip.duration })
            .then(() => setSelectedClipId(null));
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('RemoveClip', { clipId: selectedClipId }).then(() => setSelectedClipId(null));
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('SplitClip', { clipId: selectedClipId, at: rationalSeconds(playheadSeconds) });
      } else if (e.key.toLowerCase() === 'j' && !e.ctrlKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('SetJCut', { clipId: selectedClipId, lead: rationalSeconds(0.4) });
      } else if (e.key.toLowerCase() === 'l' && !e.ctrlKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('SetLCut', { clipId: selectedClipId, lag: rationalSeconds(0.4) });
      } else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('ApplyPrimitive', { name: 'punch_in', clipId: selectedClipId, params: { scale: 1.25 } });
      } else if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('ApplyPrimitive', {
          name: 'captions',
          clipId: selectedClipId,
          params: { preset: 'hormozi_pop' },
        });
      } else if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('ApplyPrimitive', {
          name: 'duck',
          clipId: selectedClipId,
          params: { gainDb: -18 },
        });
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('ApplyPrimitive', { name: 'reframe', clipId: selectedClipId, params: {} });
      } else if (e.key.toLowerCase() === 'g' && !e.ctrlKey && !e.metaKey && selectedClipId && canEdit) {
        e.preventDefault();
        void commands.run('ApplyPrimitive', { name: 'color', clipId: selectedClipId, params: {} });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedClipId, canEdit, commands, playheadSeconds, api, project.data, projectId]);

  if (project.isPending) return <Spinner label="Loading project" />;
  if (project.isError) {
    return (
      <main className="page">
        <Notice tone="error" action={<Button onClick={onClose}>Back to projects</Button>}>
          {describeError(project.error)}
        </Notice>
      </main>
    );
  }

  const p = project.data;
  const canManage = p.permissions.includes('project.manage') && lease.status === 'held';
  const canGenerate = p.permissions.includes('project.generate') && !p.archived && lease.status === 'held';
  const canDelete = p.permissions.includes('asset.delete') && !p.archived && lease.status === 'held';
  const selectedAsset = p.assets.find((a) => a.id === selectedAssetId) ?? null;
  const selectedLocal = localAssets.find((a) => a.id === selectedLocalId) ?? null;
  const selectedClip = findClip(p.composition, selectedClipId);
  const clipLocal = selectedClip ? localAssets.find((a) => a.id === selectedClip.clip.assetId) ?? null : selectedLocal;

  const mediaPool = (
    <MediaBin
      project={p}
      selectedAssetId={selectedAssetId}
      selectedLocalId={selectedLocalId}
      localAssets={localAssets}
      onSelectAsset={(id) => {
        setSelectedAssetId(id);
        if (id) setSelectedClipId(null);
      }}
      onSelectLocal={(id) => {
        setSelectedLocalId(id);
        if (id) setSelectedClipId(null);
      }}
      onLocalAssetsChange={onLocalAssetsChange}
      canEdit={canEdit}
      canUpload={canEdit}
      commands={commands}
      view={page === 'media' ? mediaView : 'grid'}
      onViewChange={page === 'media' ? setMediaView : undefined}
    />
  );

  return (
    <main className="page project-page editor-page">
      <ProjectTitleBar project={p} canManage={canManage} commands={commands} onClose={onClose} />
      <LeaseBanner lease={lease} archived={p.archived} retry={retry} />
      {commands.error ? (
        <Notice tone="error" action={<Button variant="ghost" onClick={commands.clearError}>Dismiss</Button>}>
          {describeError(commands.error)}
        </Notice>
      ) : null}
      <div className={`editor-shell page-${page}`}>
        {page === 'media' ? (
          <div className="media-page">
            {mediaPool}
            <PropertiesPanel
              project={p}
              asset={selectedAsset}
              localAsset={selectedLocal}
              mode={me.workspaceMode}
              canDelete={canDelete}
              commands={commands}
              onDeleted={() => setSelectedAssetId(null)}
              onLocalRelink={(asset) =>
                setLocalAssets((current) => current.map((item) => (item.id === asset.id ? asset : item)))
              }
            />
          </div>
        ) : null}
        {page === 'edit' ? (
          <>
            <div className="editor-workspace">
              {mediaPool}
              <DualViewers
                project={p}
                selectedAssetId={selectedAssetId}
                selectedLocalId={selectedLocalId}
                localAssets={localAssets}
                playheadSeconds={playheadSeconds}
                playing={playing}
                onPlayingChange={setPlaying}
                onPlayheadChange={setPlayheadSeconds}
              />
              <div className="editor-right">
                <ClipInspector
                  project={p}
                  selectedClipId={selectedClipId}
                  selectedAssetId={selectedAssetId}
                  localAsset={clipLocal}
                  mode={me.workspaceMode}
                  canEdit={canEdit}
                  canDelete={canDelete}
                  commands={commands}
                  onDeleted={() => setSelectedAssetId(null)}
                  onLocalRelink={(asset) =>
                    setLocalAssets((current) => current.map((item) => (item.id === asset.id ? asset : item)))
                  }
                />
                <AgentTab
                  project={p}
                  mode={me.workspaceMode}
                  canEdit={canEdit}
                  canGenerate={canGenerate}
                  commands={commands}
                  playheadSeconds={playheadSeconds}
                  selectedClipId={selectedClipId}
                  localAssetCount={localAssets.length}
                />
              </div>
            </div>
            <TimelinePanel
              project={p}
              playheadSeconds={playheadSeconds}
              selectedClipId={selectedClipId}
              canEdit={canEdit}
              commands={commands}
              onSelectClip={(id) => {
                setSelectedClipId(id);
                if (id) {
                  const found = findClip(p.composition, id);
                  if (found) {
                    setSelectedAssetId(found.clip.assetId);
                    setSelectedLocalId(localAssets.some((a) => a.id === found.clip.assetId) ? found.clip.assetId : null);
                  }
                }
              }}
              onPlayheadChange={setPlayheadSeconds}
            />
          </>
        ) : null}
        {page === 'color' ? (
          <ColorPage
            project={p}
            selectedClipId={selectedClipId}
            localAssets={localAssets}
            canEdit={canEdit}
            commands={commands}
            onSelectClip={setSelectedClipId}
          />
        ) : null}
        {page === 'deliver' ? <DeliverPage project={p} canEdit={canEdit} commands={commands} /> : null}
      </div>
      <PageBar page={page} onPage={setPage} />
      {commands.pendingConfirmation ? <ConfirmCommandDialog pending={commands.pendingConfirmation} /> : null}
    </main>
  );
}

function ProjectTitleBar({
  project,
  canManage,
  commands,
  onClose,
}: {
  project: ProjectDetailView;
  canManage: boolean;
  commands: ProjectCommands;
  onClose: () => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === project.name) return setRenaming(false);
    if (await commands.run('UpdateProjectMetadata', { name: trimmed })) setRenaming(false);
  };

  return (
    <div className="page-header editor-titlebar">
      <Button variant="ghost" onClick={onClose} aria-label="Back to projects">
        Projects
      </Button>
      <span className="editor-menu">File</span>
      <span className="editor-menu">Edit</span>
      <span className="editor-menu">Timeline</span>
      <span className="editor-menu">View</span>
      {renaming ? (
        <form
          className="rename-form"
          onSubmit={(e) => {
            e.preventDefault();
            void rename();
          }}
        >
          <TextInput aria-label="Project name" autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="primary" busy={commands.busy === 'UpdateProjectMetadata'}>
            Save
          </Button>
          <Button variant="ghost" onClick={() => (setName(project.name), setRenaming(false))}>
            Cancel
          </Button>
        </form>
      ) : (
        <h1>{project.name}</h1>
      )}
      {project.archived ? <Badge tone="warning">Archived</Badge> : null}
      <div className="header-spacer" />
      <WorkspaceModeSwitch />
      {canManage && !renaming && !project.archived ? (
        <>
          <Button variant="ghost" onClick={() => setRenaming(true)}>
            Rename
          </Button>
          <Button variant="ghost" busy={commands.busy === 'ArchiveProject'} onClick={() => void commands.run('ArchiveProject', {})}>
            Archive
          </Button>
        </>
      ) : null}
      {canManage && project.archived ? (
        <Button busy={commands.busy === 'UnarchiveProject'} onClick={() => void commands.run('UnarchiveProject', {})}>
          Restore project
        </Button>
      ) : null}
    </div>
  );
}

function LeaseBanner({ lease, archived, retry }: { lease: LeaseState; archived: boolean; retry: () => void }) {
  if (archived) return <Notice tone="info">This project is archived and read-only. Restore it to make changes.</Notice>;
  switch (lease.status) {
    case 'held':
    case 'acquiring':
      return null;
    case 'viewOnly':
      return <Notice tone="info">You have view access to this project.</Notice>;
    case 'readOnly':
      return (
        <Notice tone="warning" action={<Button onClick={retry}>Try again</Button>}>
          {lease.holderDisplayName} is editing this project, so it is read-only here.
          {lease.expiresAt ? ' Editing becomes available if their session ends.' : ''}
        </Notice>
      );
    case 'unavailable':
      return (
        <Notice tone="info" action={<Button onClick={retry}>Resume editing</Button>}>
          {lease.message}
        </Notice>
      );
  }
}
