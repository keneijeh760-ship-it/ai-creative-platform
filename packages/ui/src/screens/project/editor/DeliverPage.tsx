import type { InterchangeFormat, ProjectDetailView } from '@acp/contracts';
import { useEffect, useState } from 'react';
import { Button, EmptyState, Notice } from '../../../components/primitives';
import type { ProjectCommands } from '../../../hooks/useProjectCommands';
import type { LocalRenderJobView } from '../../../platform';
import { useSession } from '../../../session';
import { compositionDuration, formatTimecode } from './editorTime';

const FORMATS: { id: InterchangeFormat; label: string }[] = [
  { id: 'STILLS_ZIP', label: 'Stills ZIP' },
  { id: 'FCPXML', label: 'FCPXML' },
  { id: 'PREMIERE_XML', label: 'Premiere XML' },
  { id: 'CAPCUT_JSON', label: 'CapCut JSON' },
];

export function DeliverPage({
  project,
  canEdit,
  commands,
}: {
  project: ProjectDetailView;
  canEdit: boolean;
  commands: ProjectCommands;
}) {
  const { platform } = useSession();
  const [renderJob, setRenderJob] = useState<LocalRenderJobView | null>(null);
  const duration = compositionDuration(project.composition);
  const hasClips = !!project.composition?.tracks.some((t) => t.clips.length > 0);

  useEffect(() => {
    if (renderJob?.status !== 'RUNNING' || !platform.getLocalRenderJob) return;
    const timer = window.setInterval(() => {
      void platform.getLocalRenderJob!(renderJob.id).then((job) => job && setRenderJob(job));
    }, 500);
    return () => window.clearInterval(timer);
  }, [renderJob?.id, renderJob?.status, platform]);

  const startRender = async () => {
    if (!project.composition || !platform.renderLocalComposition) return;
    setRenderJob(await platform.renderLocalComposition(project.id, project.revision, project.composition));
  };

  return (
    <section className="deliver-page" aria-label="Deliver">
      <div className="deliver-settings">
        <div className="nle-panel-title">Render Settings</div>
        <p className="field-hint">
          Local masters stay on this device. Render writes a composition MP4; interchange packages reuse the command bus.
        </p>
        <dl>
          <dt>Duration</dt>
          <dd>{formatTimecode(duration)}</dd>
          <dt>Frame</dt>
          <dd>
            {project.composition ? `${project.composition.width}×${project.composition.height}` : '—'}
          </dd>
        </dl>
        {!hasClips ? <EmptyState title="Nothing to deliver">Add clips on the Edit page first.</EmptyState> : null}
        {platform.renderLocalComposition && project.composition ? (
          <Button variant="primary" busy={renderJob?.status === 'RUNNING'} disabled={!canEdit || !hasClips} onClick={() => void startRender()}>
            Render local MP4
          </Button>
        ) : (
          <Notice tone="info">Local render is available in the desktop app.</Notice>
        )}
        {renderJob?.status === 'RUNNING' && platform.cancelLocalRender ? (
          <Button variant="ghost" onClick={() => void platform.cancelLocalRender!(renderJob.id)}>
            Cancel {renderJob.progress}%
          </Button>
        ) : null}
        {renderJob?.status === 'FAILED' ? <Notice tone="error">{renderJob.error ?? 'Render failed'}</Notice> : null}
        {renderJob?.status === 'SUCCEEDED' && platform.exportLocalRender ? (
          <Button variant="secondary" onClick={() => void platform.exportLocalRender!(renderJob.id)}>
            Export MP4
          </Button>
        ) : null}
        <h3>Interchange</h3>
        <div className="inspector-actions">
          {FORMATS.map((format) => (
            <Button
              key={format.id}
              variant="ghost"
              disabled={!canEdit || !hasClips}
              busy={commands.busy === 'ExportComposition'}
              onClick={() => void commands.run('ExportComposition', { format: format.id })}
            >
              {format.label}
            </Button>
          ))}
        </div>
        {project.exports[0] ? (
          <p className="field-hint">
            Latest export: {project.exports[0].format} · {project.exports[0].status}
          </p>
        ) : null}
      </div>
      <div className="deliver-preview">
        {renderJob?.status === 'SUCCEEDED' && renderJob.previewUrl ? (
          <video key={renderJob.id} src={renderJob.previewUrl} controls />
        ) : (
          <EmptyState title="Deliver viewer">Rendered picture appears here after a local render.</EmptyState>
        )}
      </div>
    </section>
  );
}
