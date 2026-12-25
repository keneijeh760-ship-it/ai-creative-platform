import {
  AspectRatio,
  type GenerationView,
  type ModelSelectionMode,
  type ModelView,
  type ProjectDetailView,
  TERMINAL_GENERATION_STATUSES,
  type WorkspaceMode,
} from '@acp/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Badge, Button, Field, MockBadge, Notice, Select, TextArea, formatDate } from '../../components/primitives';
import type { ProjectCommands } from '../../hooks/useProjectCommands';
import { queryKeys } from '../../queryKeys';
import { useApi } from '../../session';

const STATUS_TONE: Record<GenerationView['status'], 'neutral' | 'accent' | 'success' | 'warning' | 'danger'> = {
  QUEUED: 'neutral',
  RUNNING: 'accent',
  SUCCEEDED: 'success',
  PARTIALLY_SUCCEEDED: 'warning',
  FAILED: 'danger',
  CANCELED: 'neutral',
};
const STATUS_LABEL: Record<GenerationView['status'], string> = {
  QUEUED: 'Queued',
  RUNNING: 'Generating',
  SUCCEEDED: 'Done',
  PARTIALLY_SUCCEEDED: 'Partly done',
  FAILED: 'Failed',
  CANCELED: 'Cancelled',
};

export function GeneratePanel({ project, mode, canGenerate, commands }: { project: ProjectDetailView; mode: WorkspaceMode; canGenerate: boolean; commands: ProjectCommands }) {
  const api = useApi();
  const approved = project.directions.find((d) => d.status === 'APPROVED') ?? null;
  const [prompt, setPrompt] = useState(approved?.promptSeed ?? '');
  const [seededFrom, setSeededFrom] = useState(approved?.promptSeed ?? '');
  const [useDirection, setUseDirection] = useState(true);
  const [negativePrompt, setNegativePrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>(project.brief?.aspectRatio ?? '1:1');
  const [variations, setVariations] = useState(mode === 'SIMPLE' ? 2 : 1);
  const [selection, setSelection] = useState<ModelSelectionMode>('AUTO');
  const [modelKey, setModelKey] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const advanced = mode === 'ADVANCED';

  // Follow the approved direction's prompt seed until the user writes their own prompt.
  useEffect(() => {
    const seed = approved?.promptSeed ?? '';
    if (prompt === seededFrom) setPrompt(seed);
    setSeededFrom(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approved?.id, approved?.promptSeed]);

  const preview = useQuery({
    queryKey: [...queryKeys.models, 'route-preview', aspectRatio, variations],
    queryFn: () => api.routePreview({ operation: 'TEXT_TO_IMAGE', aspectRatio, variations }),
    enabled: canGenerate,
  });
  const models = useQuery({ queryKey: queryKeys.models, queryFn: () => api.models(), enabled: canGenerate && advanced });
  const imageModels = (models.data ?? []).filter((m) => m.operations.includes('TEXT_TO_IMAGE') && m.available && m.aspectRatios.includes(aspectRatio));
  const effectiveMode: ModelSelectionMode = advanced ? selection : 'AUTO';
  const manualModel: ModelView | undefined = effectiveMode === 'AUTO' ? undefined : imageModels.find((m) => m.key === (modelKey ?? preview.data?.recommendedModelKey));
  const routedModel = manualModel ?? preview.data?.candidates.find((m) => m.key === preview.data?.recommendedModelKey);
  const estimate = manualModel ? manualModel.creditWeight * variations : preview.data?.estimatedCredits;

  const active = project.generations.filter((g) => !TERMINAL_GENERATION_STATUSES.includes(g.status));
  const recent = project.generations.slice(0, advanced ? 10 : 5);

  const generate = async () => {
    await commands.run('GenerateImage', {
      prompt: prompt.trim(),
      negativePrompt: advanced && negativePrompt.trim() ? negativePrompt.trim() : null,
      aspectRatio,
      variations,
      creativeDirectionId: approved && useDirection ? approved.id : null,
      model: effectiveMode === 'AUTO' ? { mode: 'AUTO' } : { mode: effectiveMode, modelKey: manualModel?.key ?? null, locked: effectiveMode === 'MANUAL' && locked },
    });
  };

  return (
    <section className="panel" aria-labelledby="generate-heading">
      <div className="panel-header">
        <h2 id="generate-heading">Generate images</h2>
      </div>
      {mode === 'GUIDED' ? (
        <p className="panel-intro">
          Generate from the approved direction or your own prompt. You see the credit estimate first; only delivered images are charged.
        </p>
      ) : null}
      {canGenerate ? (
        <>
          {approved ? (
            <label className="checkbox">
              <input type="checkbox" checked={useDirection} onChange={(e) => setUseDirection(e.target.checked)} />
              Based on the approved direction <strong>{approved.title}</strong>
            </label>
          ) : (
            <p className="muted">No approved direction yet. You can still generate from a prompt.</p>
          )}
          <Field label="Prompt">
            {(id) => <TextArea id={id} rows={mode === 'SIMPLE' ? 3 : 4} maxLength={4000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />}
          </Field>
          {advanced ? (
            <Field label="Negative prompt" hint="Things the model should avoid.">
              {(id) => <TextArea id={id} rows={2} maxLength={2000} value={negativePrompt} onChange={(e) => setNegativePrompt(e.target.value)} />}
            </Field>
          ) : null}
          <div className="field-row">
            <Field label="Aspect ratio">
              {(id) => (
                <Select id={id} value={aspectRatio} onChange={(e) => setAspectRatio(AspectRatio.parse(e.target.value))}>
                  {AspectRatio.options.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Images">
              {(id) => (
                <Select id={id} value={variations} onChange={(e) => setVariations(Number(e.target.value))}>
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {advanced ? (
            <div className="field-row">
              <Field label="Model selection">
                {(id) => (
                  <Select id={id} value={selection} onChange={(e) => setSelection(e.target.value as ModelSelectionMode)}>
                    <option value="AUTO">Automatic</option>
                    <option value="RECOMMENDED">Use recommended</option>
                    <option value="MANUAL">Choose model</option>
                  </Select>
                )}
              </Field>
              {selection !== 'AUTO' ? (
                <Field label="Model" hint={selection === 'MANUAL' ? undefined : 'Falls back to other authorised models if it fails.'}>
                  {(id) => (
                    <Select id={id} value={manualModel?.key ?? ''} onChange={(e) => setModelKey(e.target.value)}>
                      {imageModels.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.displayName}
                          {m.isMock ? ' (mock)' : ''} · {m.creditWeight} credit{m.creditWeight === 1 ? '' : 's'}/image
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              ) : null}
              {selection === 'MANUAL' ? (
                <label className="checkbox">
                  <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
                  Lock model (no fallback)
                </label>
              ) : null}
            </div>
          ) : null}
          <div className="panel-actions">
            <span className="estimate" aria-live="polite">
              {preview.isError ? (
                'No model is available for this request.'
              ) : estimate === undefined ? (
                'Estimating…'
              ) : (
                <>
                  Estimated <strong>{estimate}</strong> credit{estimate === 1 ? '' : 's'}
                  {routedModel ? ` · ${routedModel.displayName}` : ''}
                </>
              )}
            </span>
            {routedModel?.isMock ? <MockBadge /> : null}
            <Button variant="primary" disabled={!prompt.trim() || preview.isError || (effectiveMode !== 'AUTO' && !manualModel)} busy={commands.busy === 'GenerateImage'} onClick={() => void generate()}>
              Generate
            </Button>
          </div>
        </>
      ) : (
        <p className="muted">You can view generations here. Editing access is needed to start new ones.</p>
      )}

      {active.length === 0 && recent.length === 0 ? null : (
        <div className="history" aria-label="Generations">
          {recent.map((g) => (
            <GenerationRow key={g.id} generation={g} advanced={advanced} canCancel={canGenerate} commands={commands} />
          ))}
        </div>
      )}
    </section>
  );
}

function GenerationRow({ generation: g, advanced, canCancel, commands }: { generation: GenerationView; advanced: boolean; canCancel: boolean; commands: ProjectCommands }) {
  const running = !TERMINAL_GENERATION_STATUSES.includes(g.status);
  return (
    <div className="generation-row" aria-label={`Generation: ${g.prompt}`}>
      <div className="generation-row-head">
        <Badge tone={STATUS_TONE[g.status]}>{STATUS_LABEL[g.status]}</Badge>
        {g.isMock ? <MockBadge /> : null}
        <span className="generation-prompt" title={g.prompt}>
          {g.prompt}
        </span>
        {running && canCancel && !g.cancelRequested ? (
          <Button variant="ghost" busy={commands.busy === 'CancelGeneration'} onClick={() => void commands.run('CancelGeneration', { generationId: g.id })}>
            Cancel
          </Button>
        ) : null}
      </div>
      {running ? (
        <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={g.progress} aria-label="Generation progress">
          <span style={{ width: `${Math.max(4, g.progress)}%` }} />
        </div>
      ) : null}
      <div className="history-meta">
        <span>{g.progressMessage ?? ''}</span>
        <span>
          {g.outputAssetIds.length} of {g.variations} images
        </span>
        <span>
          {g.settledCredits === null ? `up to ${g.estimatedCredits} credits reserved` : `${g.settledCredits} credit${g.settledCredits === 1 ? '' : 's'} charged`}
        </span>
        <span>{formatDate(g.createdAt)}</span>
        {advanced && g.usedModelKeys.length > 0 ? <span>{g.usedModelKeys.join(', ')}</span> : null}
      </div>
      {g.errorMessage && (g.status === 'FAILED' || g.status === 'PARTIALLY_SUCCEEDED') ? <Notice tone={g.status === 'FAILED' ? 'error' : 'warning'}>{g.errorMessage}</Notice> : null}
      {advanced && g.attempts.some((a) => a.status === 'FAILED') ? (
        <ul className="reasons">
          {g.attempts
            .filter((a) => a.status === 'FAILED')
            .map((a) => (
              <li key={a.id}>
                Image {a.variationIndex + 1}, attempt {a.attemptNumber} on {a.modelKey}: {a.errorMessage ?? a.errorCode}
              </li>
            ))}
        </ul>
      ) : null}
    </div>
  );
}
