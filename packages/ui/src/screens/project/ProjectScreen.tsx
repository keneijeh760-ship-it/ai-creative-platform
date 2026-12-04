import { TERMINAL_GENERATION_STATUSES, type ProjectDetailView } from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ConfirmCommandDialog } from '../../components/ConfirmCommandDialog';
import { Badge, Button, Notice, Spinner, TextInput } from '../../components/primitives';
import { describeError } from '../../errors';
import { type LeaseState, useEditLease } from '../../hooks/useEditLease';
import { type ProjectCommands, useProjectCommands } from '../../hooks/useProjectCommands';
import { queryKeys } from '../../queryKeys';
import { useApi, useMe } from '../../session';
import { BriefPanel } from './BriefPanel';
import { DirectionsPanel } from './DirectionsPanel';
import { GalleryPanel } from './GalleryPanel';
import { GeneratePanel } from './GeneratePanel';
import { HistoryPanel } from './HistoryPanel';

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
  // The lease is requested only once we know the user may edit, so viewers never contend for it.
  const [leaseToken, setLeaseToken] = useState<string | null>(null);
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
  const canEdit = mayEdit && !p.archived && lease.status === 'held';
  const canManage = p.permissions.includes('project.manage') && lease.status === 'held';
  const canGenerate = p.permissions.includes('project.generate') && !p.archived && lease.status === 'held';
  const canDelete = p.permissions.includes('asset.delete') && !p.archived && lease.status === 'held';

  return (
    <main className="page project-page">
      <ProjectTitleBar project={p} canManage={canManage} commands={commands} onClose={onClose} />
      <LeaseBanner lease={lease} archived={p.archived} retry={retry} />
      {commands.error ? (
        <Notice tone="error" action={<Button variant="ghost" onClick={commands.clearError}>Dismiss</Button>}>
          {describeError(commands.error)}
        </Notice>
      ) : null}
      <div className="project-layout">
        <div className="project-main">
          <BriefPanel brief={p.brief} mode={me.workspaceMode} canEdit={canEdit} commands={commands} />
          <DirectionsPanel project={p} mode={me.workspaceMode} canEdit={canEdit} commands={commands} />
          <GeneratePanel project={p} mode={me.workspaceMode} canGenerate={canGenerate} commands={commands} />
          <GalleryPanel project={p} mode={me.workspaceMode} canDelete={canDelete} commands={commands} />
        </div>
        {me.workspaceMode === 'ADVANCED' ? (
          <aside className="project-side">
            <HistoryPanel projectId={p.id} revision={p.revision} />
          </aside>
        ) : null}
      </div>
      {commands.pendingConfirmation ? <ConfirmCommandDialog pending={commands.pendingConfirmation} /> : null}
    </main>
  );
}

function ProjectTitleBar({ project, canManage, commands, onClose }: { project: ProjectDetailView; canManage: boolean; commands: ProjectCommands; onClose: () => void }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);

  const rename = async () => {
    const trimmed = name.trim();
    if (!trimmed || trimmed === project.name) return setRenaming(false);
    if (await commands.run('UpdateProjectMetadata', { name: trimmed })) setRenaming(false);
  };

  return (
    <div className="page-header">
      <Button variant="ghost" onClick={onClose} aria-label="Back to projects">
        ← Projects
      </Button>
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
