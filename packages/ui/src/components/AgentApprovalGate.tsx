import React, { useState } from 'react';
import { Button } from '../components/primitives';

export interface AgentPlanStep {
  id: string;
  description: string;
  type: 'add' | 'trim' | 'move' | 'remove' | 'split' | 'link' | 'unlink';
  target?: string;
  before?: string;
  after?: string;
}

export interface AgentApprovalGateProps {
  planTitle: string;
  planDescription: string;
  steps: AgentPlanStep[];
  onApprove: () => void;
  onDeny: () => void;
  autoDenySeconds?: number;
}

export function AgentApprovalGate({
  planTitle,
  planDescription,
  steps,
  onApprove,
  onDeny,
  autoDenySeconds,
}: AgentApprovalGateProps) {
  const [autoDenyRemaining, setAutoDenyRemaining] = useState(autoDenySeconds ?? null);

  return (
    <div className="agent-approval-gate">
      <div className="agent-approval-header">
        <h4 className="agent-approval-title">{planTitle}</h4>
        <span className="agent-approval-badge">Awaiting approval</span>
      </div>
      <p className="agent-approval-description">{planDescription}</p>

      <div className="agent-approval-steps">
        {steps.map((step) => (
          <div key={step.id} className="agent-approval-step">
            <span className="agent-approval-step-type">{step.type}</span>
            <span className="agent-approval-step-desc">{step.description}</span>
            {step.target && <span className="agent-approval-step-target">{step.target}</span>}
            {step.before && step.after && (
              <span className="agent-approval-step-change">{step.before} → {step.after}</span>
            )}
          </div>
        ))}
      </div>

      {autoDenyRemaining !== null && autoDenyRemaining > 0 && (
        <div className="agent-approval-countdown">Auto-deny in {autoDenyRemaining}s</div>
      )}

      <div className="agent-approval-actions">
        <Button variant="ghost" onClick={onDeny}>
          Deny
        </Button>
        <Button variant="primary" onClick={onApprove}>
          Approve
        </Button>
      </div>
    </div>
  );
}
