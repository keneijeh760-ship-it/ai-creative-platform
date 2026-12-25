import { Button } from '../components/primitives';

export interface AgentMessageProps {
  role: 'user' | 'agent';
  text: string;
  streaming?: boolean;
  timestamp?: string;
}

export function AgentMessage({ role, text, streaming = false, timestamp }: AgentMessageProps) {
  return (
    <div className={`agent-message agent-message-${role}`}>
      <div className="agent-message-avatar">
        {role === 'user' ? <span>U</span> : <span>A</span>}
      </div>
      <div className="agent-message-content">
        <div className="agent-message-text">{text}</div>
        {streaming && <span className="agent-message-cursor">▋</span>}
        {timestamp && <span className="agent-message-time">{timestamp}</span>}
      </div>
    </div>
  );
}
