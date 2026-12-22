import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { describeError } from '../errors';
import type { LocalProjectManifest, PlatformAdapter } from '../platform';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { Button, EmptyState, Field, Modal, Notice, Spinner, TextInput, formatDate } from '../components/primitives';

export function localProjectsAvailable(platform: PlatformAdapter): boolean {
  return Boolean(
    platform.listLocalProjects &&
      platform.createLocalProject &&
      platform.renameLocalProject &&
      platform.getLocalProject &&
      platform.getLocalProjectContent &&
      platform.importLocalProjectMedia &&
      platform.addLocalClip &&
      platform.moveLocalClip &&
      platform.trimLocalClip &&
      platform.splitLocalClip &&
      platform.removeLocalClip &&
      platform.undoLocalEdit &&
      platform.redoLocalEdit &&
      platform.getLocalProjectHistory &&
      platform.checkpointLocalProject &&
      platform.relinkLocalProjectMedia &&
      platform.confirmLocalProjectRelink &&
      platform.addLocalTrack &&
      platform.renameLocalTrack &&
      platform.reorderLocalTracks &&
      platform.removeLocalTrack &&
      platform.linkLocalClips &&
      platform.unlinkLocalClips,
  );
}

export function LocalProjectsScreen({
  notice,
  onOpen,
  onSignIn,
  onBack,
}: {
  notice: string | null;
  onOpen: (projectId: string) => void;
  onSignIn?: () => void;
  onBack?: () => void;
}) {
  const { platform } = useSession();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<LocalProjectManifest | null>(null);
  const projects = useQuery({
    queryKey: queryKeys.localProjects,
    queryFn: () => platform.listLocalProjects!(),
  });

  return (
    <div className="app">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span>Creative Studio</span>
        </div>
        <div className="header-spacer" />
        {onBack ? (
          <Button variant="ghost" onClick={onBack}>
            Cloud projects
          </Button>
        ) : null}
        {onSignIn ? (
          <Button variant="ghost" onClick={onSignIn}>
            Sign in
          </Button>
        ) : null}
      </header>
      <main className="page">
        <div className="page-header">
          <h1>Local projects</h1>
          <Button variant="primary" onClick={() => setCreating(true)}>
            New local project
          </Button>
        </div>
        {notice ? <Notice tone="info">{notice}</Notice> : null}
        <p className="field-hint">Local projects stay on this computer. Sign in to work with cloud projects.</p>
        {projects.isPending ? <Spinner label="Loading local projects" /> : null}
        {projects.isError ? <Notice tone="error">{describeError(projects.error)}</Notice> : null}
        {projects.data?.issues.map((issue) => (
          <Notice key={`${issue.projectId}-${issue.reason}`} tone="error">
            {issue.message}
          </Notice>
        ))}
        {projects.data && projects.data.projects.length === 0 && projects.data.issues.length === 0 ? (
          <EmptyState
            title="No local projects yet"
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Create your first local project
              </Button>
            }
          >
            Create a project on this computer without signing in. It will still be here after you restart the app.
          </EmptyState>
        ) : null}
        {projects.data && projects.data.projects.length > 0 ? (
          <ul className="project-grid">
            {projects.data.projects.map((project) => (
              <LocalProjectCard
                key={project.projectId}
                project={project}
                onOpen={() => onOpen(project.projectId)}
                onRename={() => setRenaming(project)}
              />
            ))}
          </ul>
        ) : null}
        {creating ? (
          <CreateLocalProjectDialog
            onClose={() => setCreating(false)}
            onCreated={async (projectId) => {
              setCreating(false);
              await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
              onOpen(projectId);
            }}
          />
        ) : null}
        {renaming ? (
          <RenameLocalProjectDialog
            project={renaming}
            onClose={() => setRenaming(null)}
            onRenamed={async () => {
              setRenaming(null);
              await queryClient.invalidateQueries({ queryKey: queryKeys.localProjects });
            }}
          />
        ) : null}
      </main>
    </div>
  );
}

function LocalProjectCard({
  project,
  onOpen,
  onRename,
}: {
  project: LocalProjectManifest;
  onOpen: () => void;
  onRename: () => void;
}) {
  return (
    <li className="project-card-wrap">
      <button type="button" className="project-card" onClick={onOpen}>
        <span className="project-card-name">{project.name}</span>
        <span className="project-card-meta">
          <span>Local</span>
          <span>Updated {formatDate(project.updatedAt)}</span>
        </span>
      </button>
      <Button
        variant="ghost"
        aria-label={`Rename ${project.name}`}
        onClick={(event) => {
          event.stopPropagation();
          onRename();
        }}
      >
        Rename
      </Button>
    </li>
  );
}

function CreateLocalProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (projectId: string) => Promise<void> }) {
  const { platform } = useSession();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => platform.createLocalProject!(name.trim() || 'Untitled Project'),
    onSuccess: (project) => onCreated(project.projectId),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <Modal
      title="New local project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={create.isPending} onClick={() => create.mutate()}>
            Create local project
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        {create.isError ? <Notice tone="error">{describeError(create.error)}</Notice> : null}
        <Field label="Name" hint="Leave blank to use Untitled Project.">
          {(id) => <TextInput id={id} autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

function RenameLocalProjectDialog({
  project,
  onClose,
  onRenamed,
}: {
  project: LocalProjectManifest;
  onClose: () => void;
  onRenamed: () => Promise<void>;
}) {
  const { platform } = useSession();
  const [name, setName] = useState(project.name);
  const rename = useMutation({
    mutationFn: () => platform.renameLocalProject!(project.projectId, name.trim()),
    onSuccess: () => onRenamed(),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    rename.mutate();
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
          <Button variant="primary" busy={rename.isPending} disabled={!name.trim()} onClick={() => rename.mutate()}>
            Save name
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        {rename.isError ? <Notice tone="error">{describeError(rename.error)}</Notice> : null}
        <Field label="Name">
          {(id) => <TextInput id={id} autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
