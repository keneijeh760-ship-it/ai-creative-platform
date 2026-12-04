import { useQuery } from '@tanstack/react-query';
import { Badge, Notice, Spinner, formatDate } from '../../components/primitives';
import { describeError } from '../../errors';
import { queryKeys } from '../../queryKeys';
import { useApi } from '../../session';

/** Operation log for the project: every applied command, who issued it and at which revision. */
export function HistoryPanel({ projectId, revision }: { projectId: string; revision: number }) {
  const api = useApi();
  const ops = useQuery({ queryKey: [...queryKeys.operations(projectId), revision], queryFn: () => api.operations(projectId) });
  return (
    <section className="panel" aria-labelledby="history-heading">
      <div className="panel-header">
        <h2 id="history-heading">History</h2>
        <span className="panel-meta">Revision {revision}</span>
      </div>
      {ops.isPending ? <Spinner label="Loading history" /> : null}
      {ops.isError ? <Notice tone="error">{describeError(ops.error)}</Notice> : null}
      <ol className="history">
        {ops.data?.map((op) => (
          <li key={op.id}>
            <div className="history-line">
              <span className="history-rev">r{op.revision}</span>
              <span className="history-summary">{op.summary}</span>
            </div>
            <div className="history-meta">
              {op.actorType === 'AGENT' ? <Badge tone="accent">Agent</Badge> : null}
              {op.riskLevel !== 'LOW' ? <Badge tone={op.riskLevel === 'HIGH' ? 'danger' : 'warning'}>{op.riskLevel} risk</Badge> : null}
              <span>{op.actorDisplayName ?? op.actorType}</span>
              <span>{formatDate(op.createdAt)}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
