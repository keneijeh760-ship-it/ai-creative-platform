import type { ProjectSummaryView } from '@acp/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { describeError } from '../errors';
import { queryKeys } from '../queryKeys';
import { useApi } from '../session';
import { Badge, Button, EmptyState, Field, Modal, Notice, Spinner, TextArea, TextInput, formatDate } from '../components/primitives';

export function ProjectsScreen({ onOpen, onOpenLocalProjects }: { onOpen: (projectId: string) => void; onOpenLocalProjects?: () => void }) {
  const api = useApi();
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const projects = useQuery({ queryKey: [...queryKeys.projects, showArchived], queryFn: () => api.listProjects(showArchived) });

  return (
    <main className="page">
      <div className="page-header">
        <h1>Projects</h1>
        <label className="checkbox">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived
        </label>
        {onOpenLocalProjects ? (
          <Button variant="ghost" onClick={onOpenLocalProjects}>
            Local projects
          </Button>
        ) : null}
        <Button variant="primary" onClick={() => setCreating(true)}>
          New project
        </Button>
      </div>
      {projects.isPending ? <Spinner label="Loading projects" /> : null}
      {projects.isError ? <Notice tone="error">{describeError(projects.error)}</Notice> : null}
      {projects.data && projects.data.length === 0 ? (
        <EmptyState
          title="No projects yet"
          action={
            <Button variant="primary" onClick={() => setCreating(true)}>
              Create your first project
            </Button>
          }
        >
          A project holds your brief, creative directions, generations and assets.
        </EmptyState>
      ) : null}
      {projects.data && projects.data.length > 0 ? (
        <ul className="project-grid">
          {projects.data.map((p) => (
            <ProjectCard key={p.id} project={p} onOpen={() => onOpen(p.id)} />
          ))}
        </ul>
      ) : null}
      {creating ? (
        <CreateProjectDialog
          onClose={() => setCreating(false)}
          onCreated={async (id) => {
            setCreating(false);
            await queryClient.invalidateQueries({ queryKey: queryKeys.projects });
            onOpen(id);
          }}
        />
      ) : null}
    </main>
  );
}

function ProjectCard({ project, onOpen }: { project: ProjectSummaryView; onOpen: () => void }) {
  return (
    <li>
      <button type="button" className="project-card" onClick={onOpen}>
        <span className="project-card-name">{project.name}</span>
        {project.description ? <span className="project-card-desc">{project.description}</span> : null}
        <span className="project-card-meta">
          {project.owner.type === 'ORGANIZATION' ? <Badge>{project.owner.name}</Badge> : null}
          {project.archived ? <Badge tone="warning">Archived</Badge> : null}
          <span>Updated {formatDate(project.updatedAt)}</span>
        </span>
      </button>
    </li>
  );
}

function CreateProjectDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => Promise<void> }) {
  const api = useApi();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [idempotencyKey] = useState(() => globalThis.crypto.randomUUID());
  const create = useMutation({
    mutationFn: () => api.createProject({ name: name.trim(), description: description.trim() || null, idempotencyKey }),
    onSuccess: (p) => onCreated(p.id),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) create.mutate();
  };

  return (
    <Modal
      title="New project"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" busy={create.isPending} disabled={!name.trim()} onClick={() => create.mutate()}>
            Create project
          </Button>
        </>
      }
    >
      <form onSubmit={submit}>
        {create.isError ? <Notice tone="error">{describeError(create.error)}</Notice> : null}
        <Field label="Name">{(id) => <TextInput id={id} autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Description" hint="Optional. Only you and people you share the project with can see it.">
          {(id) => <TextArea id={id} rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}
