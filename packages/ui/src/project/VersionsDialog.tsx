import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Button, Field, formatDate, Modal, Notice, Spinner, TextInput } from '../components/primitives';
import { describeError } from '../errors';
import type { ProjectToolsApi, ProjectVersionView } from './types';

/** Named versions of one project. A version is the whole timeline as it was. */
export function VersionsDialog({ projectId, tools, onRestore, onClose }: {
  projectId: string;
  tools: ProjectToolsApi;
  /** False when the version could not be brought back. The editor says why. */
  onRestore: (version: ProjectVersionView) => Promise<boolean>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<string | null>(null);
  const queryKey = ['local-project-versions', projectId];
  const versions = useQuery({ queryKey, queryFn: () => tools.versions(projectId) });
  const keep = (next: ProjectVersionView[]) => queryClient.setQueryData(queryKey, next);
  const save = useMutation({
    mutationFn: () => tools.saveVersion(projectId, name),
    onSuccess(next) {
      keep(next);
      setName('');
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => tools.removeVersion(projectId, id),
    onSuccess: keep,
    onSettled: () => setRemoving(null),
  });
  const restore = useMutation({ mutationFn: onRestore, onSuccess: (done) => done && onClose() });
  const busy = save.isPending || remove.isPending || restore.isPending;
  const problem = versions.error ?? save.error ?? remove.error;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim() && !busy) save.mutate();
  };
  return (
    <Modal title="Saved versions" onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      {problem ? <Notice tone="error">{describeError(problem)}</Notice> : null}
      <p>Save the video as it is now, and bring it back later. Your other versions and your media stay.</p>
      <form className="versions-new" onSubmit={submit}>
        <Field label="Name of this version">
          {(id) => <TextInput id={id} autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Button type="submit" variant="primary" busy={save.isPending} disabled={!name.trim() || busy}>
          Save version
        </Button>
      </form>
      {versions.isPending ? <Spinner label="Loading versions" /> : null}
      {versions.data?.length === 0 ? <p className="field-hint">No versions yet.</p> : null}
      {versions.data && versions.data.length > 0 ? (
        <ul className="versions" aria-label="Saved versions">
          {[...versions.data].reverse().map((version) => (
            <li key={version.id}>
              <span className="versions-name">
                <strong>{version.name}</strong>
                <small>{formatDate(version.createdAt)}</small>
              </span>
              {removing === version.id ? (
                <>
                  <Button variant="danger" autoFocus disabled={busy} aria-label={`Delete ${version.name} for good`} onClick={() => remove.mutate(version.id)}>
                    Delete
                  </Button>
                  <Button variant="ghost" onClick={() => setRemoving(null)}>
                    Keep
                  </Button>
                </>
              ) : (
                <>
                  <Button disabled={busy} aria-label={`Bring back ${version.name}`} onClick={() => restore.mutate(version)}>
                    Bring back
                  </Button>
                  <Button variant="ghost" disabled={busy} aria-label={`Delete ${version.name}`} onClick={() => setRemoving(version.id)}>
                    Delete
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </Modal>
  );
}
