import { type ProjectDetailView, TimelineEditAction, type WorkspaceMode } from '@acp/contracts';
import { useEffect, useId, useRef, useState } from 'react';
import { Badge, Button, MockBadge, Notice } from '../../../components/primitives';
import type { ProjectCommands } from '../../../hooks/useProjectCommands';
import type { LocalEditProposalView } from '../../../platform';
import { useSession } from '../../../session';
import { BriefPanel } from '../BriefPanel';
import { DirectionsPanel } from '../DirectionsPanel';
import { GeneratePanel } from '../GeneratePanel';
import { HistoryPanel } from '../HistoryPanel';
import { AgentComposer } from './AgentComposer';
import { classifyAgentIntent, stripIntentPrefix } from './agentIntent';

type AgentTabId = 'chat' | 'tools' | 'history';

type ChatMessage =
  | { id: string; role: 'user'; text: string; via: 'text' | 'voice' }
  | { id: string; role: 'assistant'; kind: 'status'; text: string }
  | { id: string; role: 'assistant'; kind: 'error'; text: string }
  | { id: string; role: 'assistant'; kind: 'edit-proposal' }
  | { id: string; role: 'assistant'; kind: 'local-proposal'; proposal: LocalEditProposalView }
  | { id: string; role: 'assistant'; kind: 'directions' };

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function AgentTab({
  project,
  mode,
  canEdit,
  canGenerate,
  commands,
  playheadSeconds,
  selectedClipId = null,
  localAssetCount = 0,
}: {
  project: ProjectDetailView;
  mode: WorkspaceMode;
  canEdit: boolean;
  canGenerate: boolean;
  commands: ProjectCommands;
  playheadSeconds: number;
  selectedClipId?: string | null;
  localAssetCount?: number;
}) {
  const { platform } = useSession();
  const [tab, setTab] = useState<AgentTabId>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      kind: 'status',
      text: 'Creative Director is ready. Import local footage (stays on device), then ask me to tighten pacing, drop silences, or match a vibe. I propose inspectable edits — you approve.',
    },
  ]);
  const [sending, setSending] = useState(false);
  const [compilingId, setCompilingId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const proposalRunId = project.editProposal?.agentRunId ?? null;
  const directionRunId = project.latestInterpretation?.agentRunId ?? null;
  const seenProposal = useRef<string | null>(null);
  const seenDirections = useRef<string | null>(null);
  const supportsLocalAgent = !!platform.runLocalEditAgent;

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, project.editProposal?.status, project.directions.length]);

  useEffect(() => {
    if (proposalRunId && project.editProposal?.proposal && seenProposal.current !== proposalRunId) {
      seenProposal.current = proposalRunId;
      setMessages((m) => [...m, { id: newId(), role: 'assistant', kind: 'edit-proposal' }]);
    }
  }, [proposalRunId, project.editProposal?.proposal]);

  useEffect(() => {
    if (directionRunId && project.directions.length > 0 && seenDirections.current !== directionRunId) {
      seenDirections.current = directionRunId;
      setMessages((m) => [...m, { id: newId(), role: 'assistant', kind: 'directions' }]);
    }
  }, [directionRunId, project.directions.length]);

  const push = (msg: ChatMessage) => setMessages((m) => [...m, msg]);

  const selectionRange = (() => {
    if (!selectedClipId || !project.composition) return null;
    for (const track of project.composition.tracks) {
      const clip = track.clips.find((candidate) => candidate.id === selectedClipId);
      if (!clip) continue;
      const start = clip.start.numerator / clip.start.denominator;
      const end = start + clip.duration.numerator / clip.duration.denominator;
      return { start, end };
    }
    return null;
  })();

  const runLocalEdit = async (body: string) => {
    if (!platform.runLocalEditAgent) throw new Error('Local edit agent unavailable');
    push({ id: newId(), role: 'assistant', kind: 'status', text: 'Indexing / inspecting local media on device…' });
    const proposal = await platform.runLocalEditAgent(project.id, body, {
      playheadSeconds,
      selectedClipId,
      selectionStartSeconds: selectionRange?.start,
      selectionEndSeconds: selectionRange?.end,
    });
    const saved = await commands.run<'PersistLocalEditProposal', { agentRunId: string }>('PersistLocalEditProposal', {
      instruction: body,
      // The cloud takes its own kinds of edits only.
      proposal: { rationaleSummary: proposal.rationaleSummary, actions: TimelineEditAction.array().parse(proposal.actions) },
      toolTrace: proposal.toolTrace,
      director: {
        mode: proposal.directorMode,
        provider: proposal.provider,
        modelKey: proposal.modelKey,
        isMock: proposal.isMock,
        fallbackReason: proposal.fallbackReason,
        inspectCalls: proposal.inspectCalls,
        inspectedFrames: proposal.inspectedFrames,
        egressBytes: proposal.egressBytes,
      },
    });
    if (!saved) throw new Error('Could not persist the local edit proposal');
    // Persistence updates project.editProposal too; mark this run as represented
    // so the generic cloud-proposal effect does not duplicate the local card.
    seenProposal.current = saved.result.agentRunId;
    push({
      id: newId(),
      role: 'assistant',
      kind: 'local-proposal',
      proposal: { ...proposal, agentRunId: saved.result.agentRunId },
    });
  };

  const handleSend = async (raw: string, via: 'text' | 'voice') => {
    const text = raw.trim();
    if (!text || !canEdit) return;
    push({ id: newId(), role: 'user', text, via });
    setSending(true);
    try {
      const intent = classifyAgentIntent(text, project, localAssetCount);
      const body = stripIntentPrefix(text);
      const rangeHint = selectionRange
        ? ` · selection ${selectionRange.start.toFixed(1)}–${selectionRange.end.toFixed(1)}s`
        : '';
      const contextHint = `Playhead ${playheadSeconds.toFixed(1)}s${rangeHint} · ${localAssetCount} local · ${project.assets.length} cloud · ${project.composition?.tracks.reduce((n, t) => n + t.clips.length, 0) ?? 0} clips`;

      if (intent === 'brief') {
        const ok = await commands.run('UpdateBrief', {
          text: body,
          audience: project.brief?.audience ?? null,
          tone: project.brief?.tone ?? null,
          format: project.brief?.format ?? null,
          aspectRatio: project.brief?.aspectRatio ?? '16:9',
          mustInclude: project.brief?.mustInclude ?? [],
          avoid: project.brief?.avoid ?? [],
        });
        push({
          id: newId(),
          role: 'assistant',
          kind: 'status',
          text: ok
            ? `Saved as the project brief. Say “interpret” for creative directions.${via === 'voice' ? ' (from voice)' : ''}`
            : 'Could not save the brief.',
        });
        return;
      }

      if (intent === 'directions') {
        if (!project.brief && body.length >= 24) {
          await commands.run('UpdateBrief', {
            text: body,
            audience: null,
            tone: null,
            format: null,
            aspectRatio: '16:9',
            mustInclude: [],
            avoid: [],
          });
        }
        if (!project.brief && body.length < 24) {
          push({ id: newId(), role: 'assistant', kind: 'error', text: 'Save a brief first (describe the video), then ask for directions.' });
          return;
        }
        push({ id: newId(), role: 'assistant', kind: 'status', text: `Asking the Creative Director for directions… (${contextHint})` });
        await commands.run('InterpretBrief', { directionCount: 3 });
        return;
      }

      if (intent === 'generate') {
        if (!canGenerate) {
          push({ id: newId(), role: 'assistant', kind: 'error', text: 'You need generate access to create images.' });
          return;
        }
        const approved = project.directions.find((d) => d.status === 'APPROVED') ?? null;
        const prompt = body || approved?.promptSeed || project.brief?.text || '';
        if (!prompt.trim()) {
          push({ id: newId(), role: 'assistant', kind: 'error', text: 'Give me a prompt, or approve a direction first.' });
          return;
        }
        push({ id: newId(), role: 'assistant', kind: 'status', text: `Starting generation… ${approved ? `Using “${approved.title}”.` : ''}` });
        await commands.run('GenerateImage', {
          prompt: prompt.trim(),
          negativePrompt: null,
          aspectRatio: project.brief?.aspectRatio ?? '1:1',
          variations: mode === 'SIMPLE' ? 2 : 1,
          creativeDirectionId: approved?.id ?? null,
          model: { mode: 'AUTO' },
        });
        return;
      }

      // Prefer on-device local agent when local footage exists (ADR-026).
      const wantsLocal =
        supportsLocalAgent &&
        localAssetCount > 0 &&
        (/\b(silence|tighten|b-?roll|local|pacing|on device)\b/i.test(body) || project.assets.length === 0);
      if (wantsLocal) {
        try {
          await runLocalEdit(body);
          return;
        } catch (err) {
          push({
            id: newId(),
            role: 'assistant',
            kind: 'error',
            text: err instanceof Error ? err.message : 'Local edit agent failed',
          });
          return;
        }
      }

      const rangedBody = selectionRange
        ? `${body}\n\n[editor-range:${selectionRange.start.toFixed(2)}-${selectionRange.end.toFixed(2)} playhead:${playheadSeconds.toFixed(2)}]`
        : /playhead|here|this moment/i.test(body)
          ? `${body}\n\n[editor-range:playhead:${playheadSeconds.toFixed(2)}]`
          : body;
      push({ id: newId(), role: 'assistant', kind: 'status', text: `Proposing cloud timeline edits… (${contextHint})` });
      await commands.run('ProposeTimelineEdits', { instruction: rangedBody });
    } finally {
      setSending(false);
    }
  };

  const compileLocal = async (proposal: LocalEditProposalView) => {
    if (!platform.compileLocalPreview) return;
    setCompilingId(proposal.id);
    try {
      const { previewUrl } = await platform.compileLocalPreview(project.id, proposal.id);
      setMessages((msgs) =>
        msgs.map((m) =>
          m.role === 'assistant' && m.kind === 'local-proposal' && m.proposal.id === proposal.id
            ? { ...m, proposal: { ...m.proposal, previewUrl } }
            : m,
        ),
      );
    } catch (err) {
      push({ id: newId(), role: 'assistant', kind: 'error', text: err instanceof Error ? err.message : 'Compile failed' });
    } finally {
      setCompilingId(null);
    }
  };

  const exportLocal = async (proposal: LocalEditProposalView) => {
    if (!platform.exportLocalPreview) return;
    setCompilingId(proposal.id);
    try {
      const result = await platform.exportLocalPreview(project.id, proposal.id);
      push({
        id: newId(),
        role: 'assistant',
        kind: 'status',
        text: result.saved ? `Exported local preview${result.path ? ` to ${result.path}` : ''}.` : 'Export cancelled.',
      });
    } catch (err) {
      push({ id: newId(), role: 'assistant', kind: 'error', text: err instanceof Error ? err.message : 'Export failed' });
    } finally {
      setCompilingId(null);
    }
  };

  const tabs: { id: AgentTabId; label: string }[] = [
    { id: 'chat', label: 'Chat' },
    { id: 'tools', label: 'Tools' },
    { id: 'history', label: 'History' },
  ];
  const labelId = useId();
  const chips =
    localAssetCount > 0
      ? ['Drop silences', 'Tighten pacing', 'Add B-roll in the middle', 'Put talking-head first']
      : ['Interpret brief', 'Generate stills', 'Describe the video I want'];

  return (
    <section className="editor-panel agent-tab" aria-labelledby={labelId}>
      <div className="agent-tab-header nle-panel-title">
        <h2 id={labelId}>Agent</h2>
        {project.editProposal?.isMock || project.agentRuns.some((r) => r.isMock) ? <MockBadge /> : null}
        {localAssetCount > 0 ? (
          <Badge tone="accent" title="Local masters on device">
            {localAssetCount} local
          </Badge>
        ) : null}
      </div>
      <div className="agent-tab-bar" role="tablist" aria-label="Agent views">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`agent-tab-${t.id}`}
            aria-selected={tab === t.id}
            className={`agent-tab-chip${tab === t.id ? ' active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'chat' ? (
        <div className="agent-chat" role="tabpanel" aria-labelledby="agent-tab-chat">
          <div className="agent-chat-thread" ref={listRef} aria-label="Agent conversation">
            {messages.map((m) => (
              <ChatBubble
                key={m.id}
                message={m}
                project={project}
                canEdit={canEdit}
                commands={commands}
                compilingId={compilingId}
                onOpenTools={() => setTab('tools')}
                onCompileLocal={(p) => void compileLocal(p)}
                onExportLocal={(p) => void exportLocal(p)}
              />
            ))}
            {project.editProposal?.status === 'QUEUED' || project.editProposal?.status === 'RUNNING' ? (
              <div className="agent-bubble assistant">
                <Notice tone="info">Edit agent is working…</Notice>
              </div>
            ) : null}
          </div>
          <AgentComposer disabled={!canEdit} busy={sending || !!commands.busy || !!compilingId} chips={chips} onSend={(text, via) => void handleSend(text, via)} />
          {!canEdit ? <p className="field-hint">View-only — take the edit lease to talk to the agent.</p> : null}
          <p className="field-hint agent-slash-hint">
            Local edits stay on device. Cloud timeline edits use uploaded/generated assets. Playhead context: {playheadSeconds.toFixed(1)}s.
          </p>
        </div>
      ) : null}

      {tab === 'tools' ? (
        <div className="agent-tools" role="tabpanel" aria-labelledby="agent-tab-tools" aria-label="AI Studio tools">
          <BriefPanel brief={project.brief} mode={mode} canEdit={canEdit} commands={commands} />
          <DirectionsPanel project={project} mode={mode} canEdit={canEdit} commands={commands} />
          <GeneratePanel project={project} mode={mode} canGenerate={canGenerate} commands={commands} />
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="agent-history" role="tabpanel" aria-labelledby="agent-tab-history">
          {mode === 'SIMPLE' ? (
            <p className="field-hint">Switch to Guided or Advanced for the full operation log.</p>
          ) : (
            <HistoryPanel projectId={project.id} revision={project.revision} />
          )}
        </div>
      ) : null}
    </section>
  );
}

function ChatBubble({
  message,
  project,
  canEdit,
  commands,
  compilingId,
  onOpenTools,
  onCompileLocal,
  onExportLocal,
}: {
  message: ChatMessage;
  project: ProjectDetailView;
  canEdit: boolean;
  commands: ProjectCommands;
  compilingId: string | null;
  onOpenTools: () => void;
  onCompileLocal: (p: LocalEditProposalView) => void;
  onExportLocal: (p: LocalEditProposalView) => void;
}) {
  if (message.role === 'user') {
    return (
      <div className="agent-bubble user">
        <div className="agent-bubble-meta">
          You{message.via === 'voice' ? <Badge tone="accent">Voice</Badge> : null}
        </div>
        <p>{message.text}</p>
      </div>
    );
  }

  if (message.kind === 'error') {
    return (
      <div className="agent-bubble assistant">
        <Notice tone="error">{message.text}</Notice>
      </div>
    );
  }

  if (message.kind === 'status') {
    return (
      <div className="agent-bubble assistant">
        <p>{message.text}</p>
      </div>
    );
  }

  if (message.kind === 'local-proposal') {
    const p = message.proposal;
    return (
      <div className="agent-bubble assistant agent-card" aria-label="Local edit proposal">
        <div className="agent-bubble-meta">
          <strong>Local edit diff</strong>
          {p.isMock ? <MockBadge /> : <Badge tone="accent">{p.modelKey}</Badge>}
          <Badge tone="accent">On device</Badge>
        </div>
        {p.fallbackReason ? (
          <Notice tone="warning">Vision direction fell back to the deterministic local director: {p.fallbackReason}</Notice>
        ) : null}
        <p>{p.rationaleSummary}</p>
        <ol className="agent-tool-trace">
          {p.toolTrace.map((t, i) => (
            <li key={`${t.tool}-${i}`}>
              <code>{t.tool}</code> — {t.detail}
            </li>
          ))}
        </ol>
        <ol>
          {p.actions.map((a, i) => {
            const action = a as { type: string };
            return (
              <li key={`${action.type}-${i}`}>
                <code>{action.type}</code>
              </li>
            );
          })}
        </ol>
        {p.previewUrl ? <video className="agent-preview-video" src={p.previewUrl} controls preload="metadata" /> : null}
        {canEdit ? (
          <div className="agent-card-actions">
            {p.agentRunId ? (
              <Button
                variant="primary"
                busy={commands.busy === 'ApplyEditProposal'}
                onClick={() => void commands.run('ApplyEditProposal', { agentRunId: p.agentRunId! })}
              >
                Apply proposal
              </Button>
            ) : null}
            <Button variant="primary" busy={compilingId === p.id} onClick={() => onCompileLocal(p)}>
              {p.previewUrl ? 'Recompile preview' : 'Compile preview'}
            </Button>
            <Button variant="secondary" busy={compilingId === p.id} onClick={() => onExportLocal(p)}>
              Export MP4
            </Button>
          </div>
        ) : null}
      </div>
    );
  }

  if (message.kind === 'edit-proposal') {
    const proposal = project.editProposal;
    if (!proposal?.proposal) {
      return (
        <div className="agent-bubble assistant">
          <p>Edit proposal is ready in Tools if it no longer shows here.</p>
        </div>
      );
    }
    return (
      <div className="agent-bubble assistant agent-card" aria-label="Edit proposal">
        <div className="agent-bubble-meta">
          <strong>Timeline proposal</strong>
          {proposal.isMock ? <MockBadge /> : null}
        </div>
        <p>{proposal.rationaleSummary ?? proposal.proposal.rationaleSummary}</p>
        <ol>
          {proposal.proposal.actions.map((a, i) => (
            <li key={`${a.type}-${i}`}>
              <code>{a.type}</code>
            </li>
          ))}
        </ol>
        {canEdit ? (
          <Button
            variant="primary"
            busy={commands.busy === 'ApplyEditProposal'}
            onClick={() => void commands.run('ApplyEditProposal', { agentRunId: proposal.agentRunId })}
          >
            Apply proposal
          </Button>
        ) : null}
      </div>
    );
  }

  const directions = project.directions.filter((d) => d.status === 'PROPOSED' || d.status === 'APPROVED');
  return (
    <div className="agent-bubble assistant agent-card" aria-label="Creative directions">
      <div className="agent-bubble-meta">
        <strong>Creative directions</strong>
        {project.agentRuns.find((r) => r.id === project.latestInterpretation?.agentRunId)?.isMock ? <MockBadge /> : null}
      </div>
      {project.latestInterpretation ? <p>{project.latestInterpretation.interpretation.summary}</p> : null}
      <ul className="agent-direction-list">
        {directions.slice(0, 3).map((d) => (
          <li key={d.id}>
            <span>
              {d.title}
              {d.status === 'APPROVED' ? ' · Approved' : ''}
            </span>
            {canEdit && d.status === 'PROPOSED' ? (
              <Button
                variant="primary"
                busy={commands.busy === 'ApproveCreativeDirection'}
                onClick={() => void commands.run('ApproveCreativeDirection', { directionId: d.id })}
              >
                Approve
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      <Button variant="ghost" onClick={onOpenTools}>
        Open in Tools
      </Button>
    </div>
  );
}
