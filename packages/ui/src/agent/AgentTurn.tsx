import { useId, useState } from 'react';
import { Button, Icon, type IconName, Spinner } from '../components/primitives';
import { type MenuItem, MenuButton } from '../editor/controls';
import { decisionText, isOpenTask, KIND_TEXT } from './agentText';
import type { AgentApprovalView, AgentFolderView, AgentStepView, AgentTaskView } from './types';
import type { AgentsState } from './useAgents';

type Run = AgentsState['run'];

const STEP_ICON: Record<AgentStepView['status'], { icon: IconName; label: string }> = {
  running: { icon: 'play', label: 'Now' },
  done: { icon: 'check', label: 'Done' },
  failed: { icon: 'warning', label: 'Did not work' },
  denied: { icon: 'close', label: 'Not allowed' },
};

/** One job in the conversation: what was asked, what is being done, the questions, and the result. */
export function AgentTurn({ task, approvals, run }: { task: AgentTaskView; approvals: AgentApprovalView[]; run: Run }) {
  const { report } = task;
  const open = isOpenTask(task);
  const now = task.steps.findLast((step) => step.status === 'running')?.label ?? task.plan.find((step) => step.status === 'doing')?.title;
  return (
    <article className="agent-turn" aria-label={`Task: ${task.instruction.slice(0, 80)}`}>
      <div className="as-request">
        <p>{task.instruction}</p>
      </div>
      {open ? <Steps steps={task.steps.filter((step) => step.status !== 'running')} /> : null}
      {task.status === 'running' ? (
        <div className="as-working">
          <Spinner label="Working" />
          <span>{now ?? 'Thinking'}</span>
        </div>
      ) : task.status === 'queued' ? (
        <p className="as-outcome">Starts when another job is done.</p>
      ) : null}
      {approvals.map((approval) => (
        <ApprovalCard key={approval.id} approval={approval} run={run} />
      ))}
      {report ? <p>{report.summary}</p> : null}
      {report && report.leftUndone.length > 0 ? (
        <div>
          <p>Not done:</p>
          <ul className="agent-details">
            {report.leftUndone.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {report?.checks.filter((check) => !check.ok).map((check, i) => (
        <p key={i} className="as-warning">
          <Icon name="warning" size={13} />
          <span>
            {check.label}: {check.note}
          </span>
        </p>
      ))}
      {task.status === 'finished' ? (
        <p className="as-outcome is-good">
          <Icon name="check" size={13} />
          <span>Done</span>
        </p>
      ) : task.status === 'cancelled' ? (
        <p className="as-outcome">Stopped. What was already done is kept.</p>
      ) : task.status === 'paused' ? (
        <p className="as-outcome">{task.error ?? 'Paused.'}</p>
      ) : task.status === 'failed' ? (
        <p className="as-outcome is-bad" role="alert">
          <Icon name="warning" size={13} />
          <span>{task.error ?? 'It did not work.'}</span>
        </p>
      ) : null}
      {!open && task.steps.length > 0 ? (
        <details className="agent-steps-all">
          <summary>{task.steps.length === 1 ? '1 step' : `${task.steps.length} steps`}</summary>
          <Steps steps={task.steps} />
          {report?.checks.some((check) => check.ok) ? (
            <>
              <p className="agent-dim">Checked by the app, not by the AI:</p>
              <ul className="agent-steps" aria-label="Checks">
                {report.checks.filter((check) => check.ok).map((check, i) => (
                  <li key={i} data-status="done">
                    <Icon name="check" size={13} />
                    <span>
                      {check.label}: {check.note}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </details>
      ) : null}
      {task.canResume && !open ? (
        <div className="agent-actions">
          <Button onClick={() => void run((api) => api.control(task.id, 'resume'))}>Continue</Button>
        </div>
      ) : null}
    </article>
  );
}

function Steps({ steps }: { steps: AgentStepView[] }) {
  if (steps.length === 0) return null;
  return (
    <ul className="agent-steps" aria-label="Steps">
      {steps.map((step) => (
        <li key={step.id} data-status={step.status}>
          <span role="img" aria-label={STEP_ICON[step.status].label}>
            <Icon name={STEP_ICON[step.status].icon} size={13} />
          </span>
          <span>
            {step.label}
            {step.note ? <span className="agent-dim agent-block">{step.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ApprovalCard({ approval, run, about }: { approval: AgentApprovalView; run: Run; about?: string }) {
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const others = approval.allowed.filter((decision) => decision !== 'once' && decision !== 'deny');
  const decide = (decision: AgentApprovalView['allowed'][number]) => {
    setBusy(true);
    void run((api) => api.decide(approval.id, decision)).then(() => setBusy(false));
  };
  return (
    <section className="agent-card" role="group" aria-labelledby={titleId}>
      {about ? <p className="agent-dim">{about}</p> : null}
      <h3 id={titleId}>{approval.title}?</h3>
      <ul className="agent-details">
        {approval.details.map((detail, i) => (
          <li key={i}>{detail}</li>
        ))}
      </ul>
      {approval.preview ? (
        <details>
          <summary>{approval.kind === 'send_content' ? 'Text that would be sent' : 'New text'}</summary>
          <pre className="agent-preview">{approval.preview}</pre>
        </details>
      ) : null}
      {approval.readFiles.length > 0 ? (
        <p className="agent-warning">
          <Icon name="warning" size={14} /> The AI has read {approval.readFiles.join(', ')}. Text in a file can try to steer it, so check that this is what you asked for.
        </p>
      ) : null}
      <div className="agent-actions">
        <Button variant={approval.kind === 'delete' ? 'danger' : 'primary'} disabled={busy} onClick={() => decide('once')}>
          {approval.kind === 'delete' ? 'Move to recycle bin' : decisionText('once', approval)}
        </Button>
        <Button disabled={busy} onClick={() => decide('deny')}>
          {decisionText('deny', approval)}
        </Button>
        {others.map((decision) => (
          <Button key={decision} variant="ghost" disabled={busy} onClick={() => decide(decision)}>
            {decisionText(decision, approval)}
          </Button>
        ))}
      </div>
    </section>
  );
}

/** What the assistant keeps in mind for every video. Choosing one takes it away. */
export function NotesChip({ notes, run }: { notes: string[]; run: Run }) {
  return (
    <MenuButton label={`Remembered for every video: ${notes.length}. Open to forget one`} className="as-chip" items={notes.map((note): MenuItem => ({ label: `Forget: ${note}`, icon: 'close', onSelect: () => void run(async (api) => api.removeNote?.(note)) }))}>
      <Icon name="edit" size={12} />
      <span>Remembered {notes.length}</span>
    </MenuButton>
  );
}

/** What was measured in the user's finished videos. Each line can be taken away. */
export function StyleChip({ style, learning, run }: { style: string[]; learning: { done: number; of: number } | null; run: Run }) {
  if (learning)
    return (
      <span className="as-chip" role="status">
        Watching your videos{learning.of ? `: ${learning.done} of ${learning.of}` : ''}
      </span>
    );
  return (
    <MenuButton label="Your style, learned from your videos. Open to see or forget it" className="as-chip" items={style.map((line): MenuItem => ({ label: `Forget: ${line}`, icon: 'close', onSelect: () => void run((api) => api.removeNote?.(line) ?? Promise.resolve()) }))}>
      <Icon name="effects" size={12} />
      <span>Your style</span>
    </MenuButton>
  );
}

/** A folder the assistant may use. Its menu holds everything that can be changed about it. */
export function FolderChip({ folder, learning, run }: { folder: AgentFolderView; learning: boolean; run: Run }) {
  const access = (value: 'read' | 'write', label: string): MenuItem => ({
    label,
    checked: folder.access === value,
    onSelect: () => void run((api) => api.setFolderAccess(folder.id, value)),
  });
  return (
    <MenuButton
      label={`Folder ${folder.name}, ${folder.access === 'write' ? 'may change files' : 'read only'}`}
      className="as-chip"
      items={[
        access('read', 'Read only'),
        access('write', 'May change files'),
        ...folder.rules.map((kind): MenuItem => ({ label: `Ask again before it may ${KIND_TEXT[kind]}`, onSelect: () => void run((api) => api.removeRule(folder.id, kind)) })),
        { label: learning ? 'Watching your videos…' : 'Learn my style from these videos', hint: 'For finished videos. They stay on this computer', disabled: learning, separated: true, onSelect: () => void run((api) => api.learnStyle?.(folder.id) ?? Promise.resolve()) },
        { label: `Stop using ${folder.name}`, icon: 'close', separated: true, onSelect: () => void run((api) => api.removeFolder(folder.id)) },
      ]}
    >
      <Icon name="bin" size={12} />
      <span>{folder.name}</span>
      {folder.access === 'write' ? <Icon name="edit" size={11} /> : null}
    </MenuButton>
  );
}
