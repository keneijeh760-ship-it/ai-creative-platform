import { useId, useState } from 'react';
import { Badge, Button, Field, Icon, type IconName, Notice, Select, Spinner, TextArea, TextInput } from '../components/primitives';
import { IconButton } from '../editor/controls';
import { SpeechSetupDialog } from '../setup/SpeechSetupDialog';
import { useAutoSend } from '../voice/useAutoSend';
import { useVoice } from '../voice/useVoice';
import { VoiceStatus } from '../voice/VoiceStatus';
import { decisionText, isOpenTask, KIND_TEXT, money, sendingText, STATUS_TEXT } from './agentText';
import type { AgentApprovalView, AgentOverview, AgentStepView, AgentTaskStatus, AgentTaskView } from './types';
import type { AgentsState } from './useAgents';

type Run = AgentsState['run'];

export function AgentPanel({ projectId, agents, onClose }: { projectId: string; agents: AgentsState; onClose: () => void }) {
  const { overview, error, clearError, run } = agents;
  return (
    <section className="agent-drawer" aria-label="Agents">
      <header className="agent-drawer-head">
        <h2>Agents</h2>
        {overview?.setup.scripted ? <Badge tone="warning">Test model, not AI</Badge> : null}
        <IconButton icon="close" label="Close agents" onClick={onClose} />
      </header>
      <div className="agent-drawer-body">
        {error ? (
          <Notice tone="error" action={<Button variant="ghost" onClick={clearError}>Dismiss</Button>}>
            {error}
          </Notice>
        ) : null}
        {overview ? <Content projectId={projectId} overview={overview} run={run} /> : error ? null : <Spinner label="Loading agents" />}
      </div>
    </section>
  );
}

function Content({ projectId, overview, run }: { projectId: string; overview: AgentOverview; run: Run }) {
  const { setup, approvals, tasks } = overview;
  const mine = tasks.filter((task) => task.projectId === projectId || isOpenTask(task));
  return (
    <>
      {setup.problem ? <Notice tone="warning">{setup.problem}</Notice> : null}
      {approvals.length > 0 ? (
        <section className="agent-section" aria-label="Questions from agents" aria-live="polite">
          {approvals.map((approval) => (
            <ApprovalCard key={approval.id} approval={approval} task={tasks.find((task) => task.id === approval.taskId)} run={run} />
          ))}
        </section>
      ) : null}
      {setup.ready ? <NewTask projectId={projectId} overview={overview} run={run} /> : null}
      {mine.length > 0 ? (
        <section className="agent-section" aria-label="Tasks">
          <h3>Tasks</h3>
          {mine.map((task, i) => (
            <TaskCard key={task.id} task={task} otherProject={task.projectId !== projectId} startOpen={i === 0} run={run} />
          ))}
        </section>
      ) : null}
      <Folders overview={overview} run={run} />
      <Limits overview={overview} run={run} />
    </>
  );
}

function ApprovalCard({ approval, task, run }: { approval: AgentApprovalView; task: AgentTaskView | undefined; run: Run }) {
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const others = approval.allowed.filter((decision) => decision !== 'once' && decision !== 'deny');
  const decide = (decision: AgentApprovalView['allowed'][number]) => {
    setBusy(true);
    void run((api) => api.decide(approval.id, decision)).then(() => setBusy(false));
  };
  return (
    <article className="agent-card agent-ask" aria-labelledby={titleId}>
      <h3 id={titleId}>{approval.title}?</h3>
      {task ? <p className="agent-dim">For the task: {task.instruction}</p> : null}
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
          <Icon name="warning" size={14} /> This task has read {approval.readFiles.join(', ')}. Text in a file can try to steer an agent, so check that this is what you asked for.
        </p>
      ) : null}
      <div className="agent-actions">
        <Button variant={approval.kind === 'delete' ? 'danger' : 'primary'} disabled={busy} onClick={() => decide('once')}>
          {approval.kind === 'delete' ? 'Move to recycle bin' : decisionText('once', approval)}
        </Button>
        <Button disabled={busy} onClick={() => decide('deny')}>
          {decisionText('deny', approval)}
        </Button>
      </div>
      {others.length > 0 ? (
        <div className="agent-actions">
          {others.map((decision) => (
            <Button key={decision} variant="ghost" disabled={busy} onClick={() => decide(decision)}>
              {decisionText(decision, approval)}
            </Button>
          ))}
        </div>
      ) : null}
    </article>
  );
}

const TASK_CAPS = [0.02, 0.05, 0.1, 0.25, 0.5];

function NewTask({ projectId, overview, run }: { projectId: string; overview: AgentOverview; run: Run }) {
  const [text, setText] = useState('');
  const [excluded, setExcluded] = useState<string[]>([]);
  const [cap, setCap] = useState(overview.budget.taskCapUsd);
  const [withoutAsking, setWithoutAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { folders, setup } = overview;
  const caps = [...new Set([...TASK_CAPS, cap])].sort((a, b) => a - b);
  const start = async () => {
    setBusy(true);
    const folderIds = folders.filter((folder) => !excluded.includes(folder.id)).map((folder) => folder.id);
    if (await run((api) => api.start({ projectId, instruction: text, folderIds, capUsd: cap, withoutAsking }))) setText('');
    setBusy(false);
  };
  const autoSend = useAutoSend(() => void start());
  const voice = useVoice((heard) => {
    setText(heard);
    autoSend.begin();
  });
  return (
    <form
      className="agent-section"
      aria-label="New task"
      onSubmit={(event) => {
        event.preventDefault();
        autoSend.stop();
        void start();
      }}
    >
      <Field label="What should the agent do?">
        {(id) => (
          <TextArea id={id} rows={3} maxLength={4000} value={text} placeholder="Remove the silences, then export to my Exports folder" onChange={(event) => {
            autoSend.stop();
            setText(event.target.value);
          }} />
        )}
      </Field>
      <VoiceStatus voice={voice} left={autoSend.left} onCancelSend={autoSend.stop} />
      {voice.needsSetup ? <SpeechSetupDialog onClose={voice.closeSetup} /> : null}
      {folders.length > 0 ? (
        <fieldset className="agent-choices">
          <legend>Folders for this task</legend>
          {folders.map((folder) => (
            <label key={folder.id}>
              <input
                type="checkbox"
                checked={!excluded.includes(folder.id)}
                onChange={(event) => setExcluded(event.target.checked ? excluded.filter((id) => id !== folder.id) : [...excluded, folder.id])}
              />
              {folder.name}
              <span className="agent-dim">{folder.access === 'write' ? 'read and change' : 'read only'}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="agent-choices">
        <label>
          <input type="checkbox" checked={withoutAsking} onChange={(event) => setWithoutAsking(event.target.checked)} />
          Work without asking me
        </label>
        {withoutAsking ? (
          <p className="agent-dim">
            The agent may edit the timeline, read, copy and import files, make new files and export, only in the folders above. It still asks before it replaces, moves or deletes a file.
          </p>
        ) : null}
      </div>
      <p className="agent-dim">{sendingText(setup)}</p>
      <div className="agent-actions">
        <Button variant="primary" type="submit" busy={busy} disabled={!text.trim()}>
          Start task
        </Button>
        {voice.available ? (
          <IconButton
            icon="mic"
            label={voice.state === 'idle' ? 'Say the task' : 'Stop listening'}
            pressed={voice.state !== 'idle'}
            disabled={busy}
            onClick={() => {
              autoSend.stop();
              if (voice.state === 'idle') void voice.start();
              else voice.cancel();
            }}
          />
        ) : null}
        <label className="agent-inline">
          Spend at most
          <Select value={cap} onChange={(event) => setCap(Number(event.target.value))}>
            {caps.map((value) => (
              <option key={value} value={value}>
                ${value.toFixed(2)}
              </option>
            ))}
          </Select>
        </label>
      </div>
    </form>
  );
}

const STATUS_TONE: Record<AgentTaskStatus, 'neutral' | 'warning' | 'danger' | 'success'> = {
  queued: 'neutral', running: 'neutral', waiting: 'warning', paused: 'neutral', finished: 'success', failed: 'danger', cancelled: 'neutral',
};
const STEP_ICON: Record<AgentStepView['status'], { icon: IconName; label: string }> = {
  running: { icon: 'play', label: 'Now' },
  done: { icon: 'check', label: 'Done' },
  failed: { icon: 'warning', label: 'Did not work' },
  denied: { icon: 'close', label: 'Not allowed' },
};

function TaskCard({ task, otherProject, startOpen, run }: { task: AgentTaskView; otherProject: boolean; startOpen: boolean; run: Run }) {
  // A task that ends while it is being watched stays open, so its report can be read.
  const [open, setOpen] = useState(startOpen || isOpenTask(task));
  const control = (action: 'pause' | 'cancel' | 'resume' | 'remove') => void run((api) => api.control(task.id, action));
  const used = task.capUsd > 0 ? Math.min(1, task.costUsd / task.capUsd) : 0;
  return (
    <article className="agent-card" aria-label={`Task: ${task.instruction.slice(0, 80)}`}>
      <div className="agent-task-head">
        <button type="button" className="agent-task-title" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
          <span>{task.instruction}</span>
        </button>
        <Badge tone={STATUS_TONE[task.status]}>{STATUS_TEXT[task.status]}</Badge>
      </div>
      <p className="agent-cost">
        <meter min={0} max={1} value={used} aria-label="Part of the task limit that is used" />
        {money(task.costUsd)} of {money(task.capUsd)}
        {task.scripted ? ' (simulated, nothing is charged)' : ''}
        {otherProject ? <Badge>Other project</Badge> : null}
      </p>
      {task.error ? <p className="agent-warning">{task.error}</p> : null}
      {open ? (
        <>
          {task.plan.length > 0 ? (
            <ol className="agent-plan" aria-label="Plan">
              {task.plan.map((step, i) => (
                <li key={i} data-status={step.status}>
                  {step.title}
                  {step.status === 'done' ? <span className="agent-dim"> done</span> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {task.steps.length > 0 ? (
            <ul className="agent-steps" aria-label="Steps">
              {task.steps.map((step) => (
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
          ) : null}
          {task.notices.map((notice, i) => (
            <p key={i} className="agent-dim">
              {notice}
            </p>
          ))}
          {task.report ? <Report task={task} report={task.report} /> : null}
        </>
      ) : null}
      <div className="agent-actions">
        {isOpenTask(task) ? (
          <>
            <Button variant="danger" onClick={() => control('cancel')}>
              Stop
            </Button>
            <Button variant="ghost" onClick={() => control('pause')}>
              Pause
            </Button>
          </>
        ) : (
          <>
            {task.canResume ? <Button onClick={() => control('resume')}>Continue</Button> : null}
            <Button variant="ghost" onClick={() => control('remove')}>
              Remove from list
            </Button>
          </>
        )}
      </div>
    </article>
  );
}

function Report({ task, report }: { task: AgentTaskView; report: NonNullable<AgentTaskView['report']> }) {
  return (
    <div className="agent-report">
      <p>{report.summary}</p>
      <p className="agent-dim">
        Written by {task.scripted ? 'the scripted test model, not AI' : task.models.join(' and ')}. {report.checks.length > 0 ? 'The checks below were made by the app.' : 'It changed nothing.'}
      </p>
      {report.checks.length > 0 ? (
        <ul className="agent-steps" aria-label="Checks">
          {report.checks.map((check, i) => (
            <li key={i} data-status={check.ok ? 'done' : 'failed'}>
              <span role="img" aria-label={check.ok ? 'Passed' : 'Failed'}>
                <Icon name={check.ok ? 'check' : 'warning'} size={13} />
              </span>
              <span>
                {check.label}
                <span className="agent-dim agent-block">{check.note}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {report.leftUndone.length > 0 ? (
        <>
          <p>Not done</p>
          <ul className="agent-details">
            {report.leftUndone.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function Folders({ overview, run }: { overview: AgentOverview; run: Run }) {
  const { folders } = overview;
  return (
    <section className="agent-section" aria-label="Folders agents may use">
      <h3>Folders agents may use</h3>
      <p className="agent-dim">
        Agents see nothing outside these folders. Keys, passwords, .env files and browser data stay hidden inside them too. File and folder names can be sent to the AI provider when an agent looks in a folder.
      </p>
      {folders.map((folder) => (
        <div key={folder.id} className="agent-folder">
          <strong>{folder.name}</strong>
          <Select
            aria-label={`Access to ${folder.name}`}
            value={folder.access}
            onChange={(event) => void run((api) => api.setFolderAccess(folder.id, event.target.value === 'write' ? 'write' : 'read'))}
          >
            <option value="read">Read only</option>
            <option value="write">Read and change</option>
          </Select>
          <IconButton icon="close" label={`Stop allowing ${folder.name}`} onClick={() => void run((api) => api.removeFolder(folder.id))} />
          {folder.rules.map((kind) => (
            <span key={kind} className="agent-rule">
              May always {KIND_TEXT[kind]}
              <button type="button" className="link" onClick={() => void run((api) => api.removeRule(folder.id, kind))}>
                Ask again
              </button>
            </span>
          ))}
        </div>
      ))}
      <div className="agent-actions">
        <Button onClick={() => void run((api) => api.addFolder())}>Allow a folder</Button>
      </div>
    </section>
  );
}

function Limits({ overview, run }: { overview: AgentOverview; run: Run }) {
  const { budget, setup } = overview;
  const [daily, setDaily] = useState(String(budget.dailyCapUsd));
  const [total, setTotal] = useState(String(budget.totalCapUsd));
  const changed = Number(daily) !== budget.dailyCapUsd || Number(total) !== budget.totalCapUsd;
  return (
    <section className="agent-section" aria-label="Spending limits">
      <h3>Spending limits</h3>
      <p>
        {money(budget.todayUsd)} of {money(budget.dailyCapUsd)} used today. {money(budget.totalUsd)} of {money(budget.totalCapUsd)} used in total.
      </p>
      <p className="agent-dim">
        All agents and the edit assistant share these limits. A step that could go over is not started. Amounts are worked out from published prices{setup.pricesCheckedOn ? ` checked on ${setup.pricesCheckedOn}` : ''}, so the provider's bill can differ a little.
        {setup.pricesAreOld ? ' That was a while ago, so check them again.' : ''}
      </p>
      <form
        className="field-row"
        onSubmit={(event) => {
          event.preventDefault();
          void run((api) => api.setLimits({ dailyCapUsd: Number(daily), totalCapUsd: Number(total) }));
        }}
      >
        <Field label="Per day, in dollars">{(id) => <TextInput id={id} type="number" min={0} max={20} step={0.05} value={daily} onChange={(event) => setDaily(event.target.value)} />}</Field>
        <Field label="In total, in dollars">{(id) => <TextInput id={id} type="number" min={0} max={200} step={0.5} value={total} onChange={(event) => setTotal(event.target.value)} />}</Field>
        <Button type="submit" disabled={!changed}>
          Save limits
        </Button>
      </form>
    </section>
  );
}
