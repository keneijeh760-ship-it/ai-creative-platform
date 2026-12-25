import type { AgentRunView, CreativeDirectionView, DirectionContent, ProjectDetailView, WorkspaceMode } from '@acp/contracts';
import { useState } from 'react';
import { Badge, Button, Field, MockBadge, Modal, Notice, Select, Spinner, TagListInput, TextArea, TextInput } from '../../components/primitives';
import type { ProjectCommands } from '../../hooks/useProjectCommands';

const INTERPRET_TASK = 'interpret-brief';
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const isActive = (r: AgentRunView | undefined) => r?.status === 'QUEUED' || r?.status === 'RUNNING';

export function DirectionsPanel({ project, mode, canEdit, commands }: { project: ProjectDetailView; mode: WorkspaceMode; canEdit: boolean; commands: ProjectCommands }) {
  const [count, setCount] = useState(3);
  const [editing, setEditing] = useState<CreativeDirectionView | null>(null);
  const latestRun = project.agentRuns.find((r) => r.task === INTERPRET_TASK);
  const interpretation = project.latestInterpretation;
  const sourceRun = interpretation ? project.agentRuns.find((r) => r.id === interpretation.agentRunId) : undefined;
  const directions = project.directions.filter((d) => mode !== 'SIMPLE' || d.status !== 'REJECTED');
  const working = isActive(latestRun);
  const hasDirections = project.directions.length > 0;
  const briefIsNewer = !!interpretation && !!project.brief && project.brief.version > interpretation.briefVersion;

  const interpret = () => void commands.run('InterpretBrief', { directionCount: count });

  return (
    <section className="panel" aria-labelledby="directions-heading">
      <div className="panel-header">
        <h2 id="directions-heading">Creative directions</h2>
        {sourceRun?.isMock ? <MockBadge /> : null}
      </div>
      {mode === 'GUIDED' ? (
        <p className="panel-intro">
          The Creative Director reads your brief and proposes distinct directions. Nothing is final until you approve one; the approved direction guides
          image generation.
        </p>
      ) : null}

      {!project.brief ? <p className="muted">Save a brief first, then ask the Creative Director for directions.</p> : null}

      {working ? (
        <div className="notice notice-info" role="status">
          <div className="notice-body">
            <Spinner /> The Creative Director is reading your brief…
            {latestRun?.isMock ? ' (mock provider)' : ''}
          </div>
        </div>
      ) : null}

      {latestRun?.status === 'FAILED' ? (
        <Notice tone="error" action={canEdit ? <Button onClick={interpret}>Try again</Button> : undefined}>
          The Creative Director could not interpret the brief. {latestRun.errorMessage ?? ''}
        </Notice>
      ) : null}

      {briefIsNewer && !working ? (
        <Notice tone="info">The brief has changed since these directions were proposed (version {interpretation!.briefVersion}). Ask again to reflect the latest brief.</Notice>
      ) : null}

      {interpretation ? <InterpretationSummary interpretation={interpretation.interpretation} mode={mode} /> : null}

      {directions.length > 0 ? (
        <div className="direction-grid">
          {directions.map((d) => (
            <DirectionCard key={d.id} direction={d} mode={mode} canEdit={canEdit} commands={commands} onEdit={() => setEditing(d)} />
          ))}
        </div>
      ) : null}

      {canEdit && project.brief ? (
        <div className="panel-actions">
          {mode === 'ADVANCED' ? (
            <Field label="Directions">
              {(id) => (
                <Select id={id} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                </Select>
              )}
            </Field>
          ) : null}
          <Button variant={hasDirections ? 'secondary' : 'primary'} disabled={working} busy={commands.busy === 'InterpretBrief'} onClick={interpret}>
            {hasDirections ? 'Ask for new directions' : 'Interpret brief'}
          </Button>
        </div>
      ) : null}

      {editing ? <EditDirectionDialog direction={editing} commands={commands} onClose={() => setEditing(null)} /> : null}
    </section>
  );
}

function InterpretationSummary({ interpretation, mode }: { interpretation: NonNullable<ProjectDetailView['latestInterpretation']>['interpretation']; mode: WorkspaceMode }) {
  if (mode === 'SIMPLE') return <p className="interpretation">{interpretation.summary}</p>;
  const list = (title: string, items: string[]) =>
    items.length > 0 ? (
      <div>
        <strong>{title}</strong>
        <ul>
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      </div>
    ) : null;
  return (
    <div className="interpretation">
      <p>{interpretation.summary}</p>
      <p>
        <strong>Objective:</strong> {interpretation.objective}
        {interpretation.audience ? (
          <>
            {' '}
            · <strong>Audience:</strong> {interpretation.audience}
          </>
        ) : null}
      </p>
      {list('Key elements', interpretation.keyElements)}
      {list('Constraints', interpretation.constraints)}
      {list('Open questions', interpretation.openQuestions)}
    </div>
  );
}

function DirectionCard({ direction: d, mode, canEdit, commands, onEdit }: { direction: CreativeDirectionView; mode: WorkspaceMode; canEdit: boolean; commands: ProjectCommands; onEdit: () => void }) {
  const status = d.status.toLowerCase();
  const busy = (type: string) => commands.busy === type;
  return (
    <article className={`direction-card ${status}`} aria-label={`Direction: ${d.title}`}>
      <div className="generation-row-head">
        <h3>{d.title}</h3>
        {d.status === 'APPROVED' ? <Badge tone="success">Approved</Badge> : null}
        {d.status === 'REJECTED' ? <Badge>Rejected</Badge> : null}
        {d.editedByUser ? <Badge tone="accent">Edited</Badge> : null}
      </div>
      <p>{d.summary}</p>
      {mode !== 'SIMPLE' ? (
        <dl>
          {d.visualStyle ? (
            <>
              <dt>Style</dt>
              <dd>{d.visualStyle}</dd>
            </>
          ) : null}
          {d.mood ? (
            <>
              <dt>Mood</dt>
              <dd>{d.mood}</dd>
            </>
          ) : null}
          {d.composition ? (
            <>
              <dt>Composition</dt>
              <dd>{d.composition}</dd>
            </>
          ) : null}
          {d.palette.length > 0 ? (
            <>
              <dt>Palette</dt>
              <dd className="palette">
                {d.palette.map((c) => (
                  <span key={c} className="swatch" title={c}>
                    {HEX.test(c) ? <span className="swatch-chip" style={{ background: c }} aria-hidden="true" /> : null}
                    {c}
                  </span>
                ))}
              </dd>
            </>
          ) : null}
          {d.rationaleSummary ? (
            <>
              <dt>Why</dt>
              <dd>{d.rationaleSummary}</dd>
            </>
          ) : null}
          {mode === 'ADVANCED' ? (
            <>
              <dt>Prompt seed</dt>
              <dd>{d.promptSeed}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {canEdit && (d.status === 'PROPOSED' || d.status === 'APPROVED') ? (
        <div className="direction-actions">
          {d.status === 'PROPOSED' ? (
            <Button variant="primary" busy={busy('ApproveCreativeDirection')} onClick={() => void commands.run('ApproveCreativeDirection', { directionId: d.id })}>
              Approve
            </Button>
          ) : null}
          {mode !== 'SIMPLE' ? (
            <Button variant="ghost" onClick={onEdit}>
              Edit
            </Button>
          ) : null}
          {d.status === 'PROPOSED' ? (
            <Button variant="ghost" busy={busy('RejectCreativeDirection')} onClick={() => void commands.run('RejectCreativeDirection', { directionId: d.id })}>
              Reject
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

const FIELDS = ['title', 'summary', 'visualStyle', 'mood', 'composition', 'palette', 'promptSeed'] as const;

function EditDirectionDialog({ direction, commands, onClose }: { direction: CreativeDirectionView; commands: ProjectCommands; onClose: () => void }) {
  const [draft, setDraft] = useState<DirectionContent>(() => ({
    title: direction.title,
    summary: direction.summary,
    visualStyle: direction.visualStyle,
    mood: direction.mood,
    composition: direction.composition,
    palette: direction.palette,
    promptSeed: direction.promptSeed,
  }));
  const patch: Partial<DirectionContent> = {};
  for (const k of FIELDS) {
    if (JSON.stringify(draft[k]) !== JSON.stringify(direction[k])) (patch as Record<string, unknown>)[k] = draft[k];
  }
  const changed = Object.keys(patch).length > 0;
  const valid = draft.title.trim() && draft.summary.trim() && draft.promptSeed.trim();
  const set = <K extends keyof DirectionContent>(k: K, v: DirectionContent[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const save = async () => {
    if (await commands.run('UpdateCreativeDirection', { directionId: direction.id, patch })) onClose();
  };

  return (
    <Modal
      title={`Edit direction`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!changed || !valid} busy={commands.busy === 'UpdateCreativeDirection'} onClick={() => void save()}>
            Save direction
          </Button>
        </>
      }
    >
      {direction.status === 'APPROVED' ? <Notice tone="warning">This is the approved direction. Changes apply to future generations.</Notice> : null}
      <Field label="Title">{(id) => <TextInput id={id} maxLength={120} value={draft.title} onChange={(e) => set('title', e.target.value)} />}</Field>
      <Field label="Summary">{(id) => <TextArea id={id} rows={3} maxLength={1500} value={draft.summary} onChange={(e) => set('summary', e.target.value)} />}</Field>
      <div className="field-row">
        <Field label="Style">{(id) => <TextInput id={id} maxLength={500} value={draft.visualStyle} onChange={(e) => set('visualStyle', e.target.value)} />}</Field>
        <Field label="Mood">{(id) => <TextInput id={id} maxLength={300} value={draft.mood} onChange={(e) => set('mood', e.target.value)} />}</Field>
      </div>
      <Field label="Composition">{(id) => <TextInput id={id} maxLength={500} value={draft.composition} onChange={(e) => set('composition', e.target.value)} />}</Field>
      <Field label="Palette" hint="Colours such as #FFAA00. Press Enter after each.">
        {(id) => <TagListInput id={id} value={draft.palette} onChange={(v) => set('palette', v.slice(0, 8))} />}
      </Field>
      <Field label="Prompt seed" hint="Used as the starting prompt when generating from this direction.">
        {(id) => <TextArea id={id} rows={4} maxLength={4000} value={draft.promptSeed} onChange={(e) => set('promptSeed', e.target.value)} />}
      </Field>
    </Modal>
  );
}
