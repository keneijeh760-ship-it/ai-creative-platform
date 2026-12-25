import { AspectRatio, type BriefContent, type BriefView, type WorkspaceMode } from '@acp/contracts';
import { useEffect, useState } from 'react';
import type { ProjectCommands } from '../../hooks/useProjectCommands';
import { Button, Field, Notice, Select, TagListInput, TextArea, TextInput, formatDate } from '../../components/primitives';

const EMPTY_BRIEF: BriefContent = { text: '', audience: null, tone: null, format: null, aspectRatio: null, mustInclude: [], avoid: [] };

const toContent = (b: BriefView | null): BriefContent =>
  b ? { text: b.text, audience: b.audience, tone: b.tone, format: b.format, aspectRatio: b.aspectRatio, mustInclude: b.mustInclude, avoid: b.avoid } : EMPTY_BRIEF;

const same = (a: BriefContent, b: BriefContent) => JSON.stringify(a) === JSON.stringify(b);
const nullIfBlank = (v: string) => (v.trim() ? v : null);

export function BriefPanel({ brief, mode, canEdit, commands }: { brief: BriefView | null; mode: WorkspaceMode; canEdit: boolean; commands: ProjectCommands }) {
  const serverContent = toContent(brief);
  const [draft, setDraft] = useState<BriefContent>(serverContent);
  const [baseVersion, setBaseVersion] = useState(brief?.version ?? 0);
  const dirty = !same(draft, serverContent);
  const changedElsewhere = dirty && (brief?.version ?? 0) !== baseVersion;

  // Adopt server changes when there are no local edits to protect.
  useEffect(() => {
    if (!dirty || !brief) {
      setDraft(toContent(brief));
      setBaseVersion(brief?.version ?? 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief?.version]);

  const save = async () => {
    const result = await commands.run('UpdateBrief', draft);
    if (result) setBaseVersion((brief?.version ?? 0) + 1);
  };

  const update = <K extends keyof BriefContent>(k: K, v: BriefContent[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const showDetail = mode !== 'SIMPLE';
  const guided = mode === 'GUIDED';

  return (
    <section className="panel" aria-labelledby="brief-heading">
      <div className="panel-header">
        <h2 id="brief-heading">Brief</h2>
        {brief ? (
          <span className="panel-meta">
            Version {brief.version} · {formatDate(brief.updatedAt)}
          </span>
        ) : null}
      </div>
      {guided ? (
        <p className="panel-intro">Tell the Creative Director what you need. The more context you give, the better the proposed directions.</p>
      ) : null}
      {changedElsewhere ? (
        <Notice
          tone="warning"
          action={
            <Button
              variant="ghost"
              onClick={() => {
                setDraft(serverContent);
                setBaseVersion(brief?.version ?? 0);
              }}
            >
              Discard my edits
            </Button>
          }
        >
          This brief was updated in another session while you were editing. Saving will be rejected until you review the latest version.
        </Notice>
      ) : null}
      <Field label="What do you want to create?" hint={guided ? 'Describe the subject, purpose and where it will be used.' : undefined}>
        {(id) => (
          <TextArea
            id={id}
            rows={mode === 'SIMPLE' ? 4 : 6}
            maxLength={8000}
            disabled={!canEdit}
            value={draft.text}
            placeholder="A launch visual for a solar-powered phone charger aimed at students…"
            onChange={(e) => update('text', e.target.value)}
          />
        )}
      </Field>
      <div className="field-row">
        <Field label="Aspect ratio">
          {(id) => (
            <Select id={id} disabled={!canEdit} value={draft.aspectRatio ?? ''} onChange={(e) => update('aspectRatio', e.target.value ? AspectRatio.parse(e.target.value) : null)}>
              <option value="">Let the Creative Director suggest</option>
              {AspectRatio.options.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {showDetail ? (
          <Field label="Format" hint={guided ? 'e.g. Social post, poster, product page hero.' : undefined}>
            {(id) => <TextInput id={id} maxLength={200} disabled={!canEdit} value={draft.format ?? ''} onChange={(e) => update('format', nullIfBlank(e.target.value))} />}
          </Field>
        ) : null}
      </div>
      {showDetail ? (
        <>
          <div className="field-row">
            <Field label="Audience">
              {(id) => <TextInput id={id} maxLength={500} disabled={!canEdit} value={draft.audience ?? ''} onChange={(e) => update('audience', nullIfBlank(e.target.value))} />}
            </Field>
            <Field label="Tone">
              {(id) => <TextInput id={id} maxLength={200} disabled={!canEdit} value={draft.tone ?? ''} onChange={(e) => update('tone', nullIfBlank(e.target.value))} />}
            </Field>
          </div>
          <div className="field-row">
            <Field label="Must include" hint="Press Enter after each item.">
              {(id) => <TagListInput id={id} disabled={!canEdit} value={draft.mustInclude} onChange={(v) => update('mustInclude', v)} />}
            </Field>
            <Field label="Avoid" hint="Press Enter after each item.">
              {(id) => <TagListInput id={id} disabled={!canEdit} value={draft.avoid} onChange={(v) => update('avoid', v)} />}
            </Field>
          </div>
        </>
      ) : null}
      {canEdit ? (
        <div className="panel-actions">
          {dirty ? <span className="unsaved">Unsaved changes</span> : null}
          <Button variant="primary" disabled={!dirty || !draft.text.trim() || changedElsewhere} busy={commands.busy === 'UpdateBrief'} onClick={() => void save()}>
            Save brief
          </Button>
        </div>
      ) : null}
    </section>
  );
}
