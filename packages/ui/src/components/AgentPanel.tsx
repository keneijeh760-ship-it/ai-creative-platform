import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, EmptyState, MockBadge, Notice } from '../components/primitives';
import { Icon } from '../components/primitives';
import { AgentComposer } from './AgentComposer';
import { AgentContextChip } from './AgentContextChip';
import { AgentMessage } from './AgentMessage';
import type { AgentRuntimeActions, AgentRuntimeState } from '../hooks/useAgentRuntime';
export interface AgentContextItem {
  id: string;
  type: 'project' | 'clip' | 'media' | 'sequence' | 'playhead';
  label: string;
  value?: string;
}

export interface AgentMessageItem {
  id: string;
  role: 'user' | 'agent';
  text: string;
  streaming?: boolean;
  timestamp?: string;
}

export interface AgentPanelProps {
  projectId: string;
  onClose?: () => void;
  state?: AgentRuntimeState;
  actions?: AgentRuntimeActions;
}

export function AgentPanel({ projectId, onClose, state, actions }: AgentPanelProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [messages, setMessages] = useState<AgentMessageItem[]>([]);
  const [contextItems, setContextItems] = useState<AgentContextItem[]>([
    { id: 'project', type: 'project', label: 'Project', value: projectId },
  ]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const proposal = state?.proposal ?? null;
  const status = state?.status ?? 'idle';
  const isWorking = ['preparing', 'waiting-for-model', 'receiving-response', 'executing', 'validating'].includes(status);

  // Add project context on mount
  useEffect(() => {
    setContextItems((prev) =>
      prev.some((c) => c.id === 'project') ? prev : [{ id: 'project', type: 'project', label: 'Project', value: projectId }, ...prev]
    );
  }, [projectId]);

  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isWorking, proposal]);

  const addContext = useCallback((item: AgentContextItem) => {
    setContextItems((prev) => (prev.some((c) => c.id === item.id) ? prev : [...prev, item]));
  }, []);

  const removeContext = useCallback((id: string) => {
    setContextItems((prev) => prev.filter((c) => c.id !== id && c.id !== 'project')); // Never remove project
  }, []);

  const handleSend = useCallback(
    async (text: string) => {
      const instruction = text.trim();
      if (!instruction || isWorking) return;

      const userMsg: AgentMessageItem = {
        id: Date.now().toString(),
        role: 'user',
        text: instruction,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, userMsg]);
      await actions?.propose?.(instruction);
    },
    [actions, isWorking],
  );

  const handleCancel = useCallback(async () => {
    await actions?.cancel?.();
  }, [actions]);

  const handleApprove = useCallback(async () => {
    if (!proposal) return;
    await actions?.approve?.();
  }, [actions, proposal]);

  const handleDeny = useCallback(async () => {
    await actions?.deny?.();
  }, [actions]);

  const togglePanel = () => setIsCollapsed((prev) => !prev);

  if (isCollapsed) {
    return (
      <div className="agent-panel agent-panel-collapsed" onClick={togglePanel} role="button" aria-label="Expand agent panel" tabIndex={0} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ' ? togglePanel() : null)}>
        <div className="agent-panel-collapse-handle">
          <Icon name="magic" size={16} />
          <span className="agent-panel-badge">{messages.filter((m) => m.role === 'user').length}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="agent-panel agent-panel-expanded">
      <div className="agent-panel-header">
        <span className="agent-panel-title">Agent</span>
        <div className="agent-panel-header-actions">
          <Button variant="ghost" onClick={togglePanel} aria-label="Collapse agent panel">
            <Icon name="chevronLeft" size={14} />
          </Button>
          {onClose && (
            <Button variant="ghost" onClick={onClose} aria-label="Close agent panel">
              <Icon name="times" size={14} />
            </Button>
          )}
        </div>
      </div>

      <div className="agent-panel-context">
        <span className="agent-panel-context-label">Context:</span>
        <div className="agent-context-chips">
          {contextItems.map((item) => (
            <AgentContextChip key={item.id} type={item.type} label={item.label} value={item.value} onRemove={() => removeContext(item.id)} />
          ))}
          <Button variant="ghost" onClick={() => addContext({ id: 'clip-' + Date.now(), type: 'clip', label: 'Selected clip' })}>
            <Icon name="plus" size={12} />
          </Button>
        </div>
      </div>

      {state?.error && (
        <Notice tone="error" action={<Button variant="ghost" onClick={() => void actions?.deny?.()}>Dismiss</Button>}>
          {state.error}
        </Notice>
      )}

      {isWorking && (
        <Notice tone="info" action={<Button variant="ghost" onClick={handleCancel}>Stop</Button>}>
          Agent is {status}…
        </Notice>
      )}

      <div className="agent-panel-messages">
        {messages.length === 0 && !proposal ? (
          <EmptyState title="Start a conversation">
            Ask the agent to add clips, trim, split, or reorganise your timeline.
          </EmptyState>
        ) : (
          <>
            {messages.map((msg) => (
              <AgentMessage key={msg.id} role={msg.role} text={msg.text} streaming={msg.streaming} timestamp={msg.timestamp} />
            ))}
            {proposal && status === 'proposing' && (
              <>
                <div className="agent-proposal">
                  <div className="agent-proposal-head">
                    <span className="agent-proposal-title">Edit proposal</span>
                    {state?.isMock && <MockBadge />}
                    <span className="agent-proposal-meta">
                      {proposal.provider} · {proposal.modelKey}
                    </span>
                  </div>
                  <p className="agent-proposal-rationale">{proposal.rationaleSummary}</p>
                  <ul className="agent-proposal-actions-list">
                    {proposal.actions.map((action, index) => (
                      <li key={`${action.type}-${index}`} className="agent-proposal-action">
                        <span className="agent-proposal-action-type">{action.type}</span>
                        {(action.type === 'AddClip' || action.type === 'InsertClipSegment') && action.assetId && (
                          <span className="agent-proposal-action-asset">asset {action.assetId}</span>
                        )}
                        {(
                          action.type === 'TrimClip' ||
                          action.type === 'MoveClip' ||
                          action.type === 'RemoveClip' ||
                          action.type === 'SplitClip'
                        ) && action.clipId && (
                          <span className="agent-proposal-action-clip">clip {action.clipId}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                  <details className="agent-tool-trace">
                    <summary>Tool trace ({proposal.toolTrace.length})</summary>
                    <ul className="agent-tool-trace-list">
                      {proposal.toolTrace.map((entry) => (
                        <li key={entry.tool}>{entry.tool}: {entry.detail}</li>
                      ))}
                    </ul>
                  </details>
                  <div className="agent-proposal-controls">
                    <Button variant="ghost" onClick={handleDeny} disabled={isWorking}>
                      Deny
                    </Button>
                    <Button variant="primary" onClick={handleApprove} disabled={isWorking || status !== 'proposing'}>
                      Approve
                    </Button>
                  </div>
                </div>
              </>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      <div className="agent-panel-divider" />

      <AgentComposer
        onSend={handleSend}
        onStop={handleCancel}
        isGenerating={isWorking}
        disabled={isWorking}
        placeholder="Ask the agent to edit your timeline…"
      />

      {status === 'completed' && (
        <Notice tone="info">Edit applied to the timeline.</Notice>
      )}
      {status === 'cancelled' && (
        <Notice tone="info">Edit cancelled.</Notice>
      )}
    </div>
  );
}
