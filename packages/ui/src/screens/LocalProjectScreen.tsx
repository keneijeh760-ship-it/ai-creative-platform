import { useQuery } from '@tanstack/react-query';
import { describeError } from '../errors';
import { queryKeys } from '../queryKeys';
import { useSession } from '../session';
import { Button, Notice, Spinner, formatDate } from '../components/primitives';

export function LocalProjectScreen({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { platform } = useSession();
  const project = useQuery({
    queryKey: queryKeys.localProject(projectId),
    queryFn: () => platform.getLocalProject!(projectId),
  });

  return (
    <div className="app">
      <header className="app-header">
        <button type="button" className="brand" onClick={onClose} aria-label="All local projects">
          <span className="brand-mark" aria-hidden="true" />
          <span>Creative Studio</span>
        </button>
        <div className="header-spacer" />
        <Button variant="ghost" onClick={onClose}>
          Back to local projects
        </Button>
      </header>
      <main className="page">
        {project.isPending ? <Spinner label="Opening local project" /> : null}
        {project.isError ? (
          <>
            <Notice tone="error">{describeError(project.error)}</Notice>
            <Button onClick={onClose}>Back to local projects</Button>
          </>
        ) : null}
        {project.data ? (
          <>
            <div className="page-header">
              <h1>{project.data.name}</h1>
            </div>
            <p>This local project is stored on this computer. It is not a cloud project.</p>
            <dl className="local-project-meta">
              <div>
                <dt>Project id</dt>
                <dd>{project.data.projectId}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{formatDate(project.data.createdAt)}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{formatDate(project.data.updatedAt)}</dd>
              </div>
            </dl>
          </>
        ) : null}
      </main>
    </div>
  );
}
