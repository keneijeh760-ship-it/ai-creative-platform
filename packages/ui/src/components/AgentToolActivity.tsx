import { Button } from '../components/primitives';

export interface AgentToolActivityProps {
  title: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  details?: string;
  onToggle: () => void;
  expanded: boolean;
}

export function AgentToolActivity({
  title,
  status,
  details,
  onToggle,
  expanded,
}: AgentToolActivityProps) {
  const statusIcons: Record<string, string> = {
    pending: '⏳',
    running: '🔄',
    completed: '✅',
    failed: '❌',
  };

  return (
    <div className="agent-tool-activity">
      <button
        type="button"
        className="agent-tool-activity-header"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-label={`${title}: ${status}`}
      >
        <span className="agent-tool-activity-icon">{statusIcons[status]}</span>
        <span className="agent-tool-activity-title">{title}</span>
        <span className="agent-tool-activity-status">{status}</span>
        <span className="agent-tool-activity-expand">{expanded ? '▲' : '▼'}</span>
      </button>
      {expanded && details && (
        <div className="agent-tool-activity-details">{details}</div>
      )}
    </div>
  );
}
