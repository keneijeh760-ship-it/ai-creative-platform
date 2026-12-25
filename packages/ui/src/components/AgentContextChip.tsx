import { Button } from '../components/primitives';

export type ContextChipType = 'project' | 'clip' | 'media' | 'sequence' | 'playhead';

export interface AgentContextChipProps {
  type: ContextChipType;
  label: string;
  value?: string;
  onRemove: () => void;
}

export function AgentContextChip({ type, label, value, onRemove }: AgentContextChipProps) {
  const typeColors: Record<ContextChipType, string> = {
    project: '#6b8eaf',
    clip: '#d4783a',
    media: '#3d7a52',
    sequence: '#8a5a3d',
    playhead: '#6a6a6a',
  };

  return (
    <span className="agent-context-chip" style={{ borderColor: typeColors[type] }}>
      <span className="agent-context-chip-dot" style={{ background: typeColors[type] }} aria-hidden="true" />
      <span className="agent-context-chip-label">{label}</span>
      {value && <span className="agent-context-chip-value">{value}</span>}
      <Button variant="ghost" onClick={onRemove} aria-label={`Remove ${label}`}>
        ×
      </Button>
    </span>
  );
}
