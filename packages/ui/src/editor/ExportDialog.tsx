import type { CompositionView } from '@acp/contracts';
import type { CSSProperties } from 'react';
import { Icon } from '../components/icons';
import { Button, Modal } from '../components/primitives';
import { framesPerSecond, type PlaybackPlan, timecode } from './composition';
import type { ExportState } from './useExport';

export function ExportDialog({
  composition,
  revision,
  plan,
  state,
  onStart,
  onCancel,
  onSave,
  onClose,
}: {
  composition: CompositionView;
  revision: number;
  plan: PlaybackPlan;
  state: ExportState;
  onStart: () => void;
  onCancel: () => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const fps = framesPerSecond(composition);
  const { phase, error, job } = state;
  const busy = phase === 'starting' || phase === 'running';
  const progress = job?.progress ?? 0;
  const done = phase === 'ready' || phase === 'saved';
  const outdated = done && state.revision !== revision;
  const facts: [string, string][] = [
    ['Format', 'MP4, H.264'],
    ['Resolution', `${composition.width} x ${composition.height}`],
    ['Frame rate', `${Number(fps.toFixed(2))} fps`],
    ['Duration', timecode(plan.duration, fps)],
    ['Audio', plan.entries.some((entry) => entry.hasSound) ? 'AAC' : 'None in this timeline'],
  ];
  return (
    <Modal
      title="Export video"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {busy ? 'Keep working' : 'Close'}
          </Button>
          {busy ? (
            <Button variant="secondary" disabled={phase === 'starting'} onClick={onCancel}>
              Cancel export
            </Button>
          ) : (
            <Button variant={done && !outdated ? 'secondary' : 'primary'} onClick={onStart}>
              {phase === 'idle' ? 'Start export' : 'Export again'}
            </Button>
          )}
          {done ? (
            <Button variant={outdated ? 'secondary' : 'primary'} onClick={onSave}>
              {phase === 'saved' ? 'Save another copy' : 'Save MP4'}
            </Button>
          ) : null}
        </>
      }
    >
      <dl className="ed-facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {busy ? (
        <div className="ex-progress">
          <div
            role="progressbar"
            aria-label="Export progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
            style={{ '--progress': progress / 100 } as CSSProperties}
          />
          <span>Rendering on this computer</span>
          <span className="ed-timecode">{Math.round(progress)}%</span>
        </div>
      ) : null}
      {done && job?.previewUrl ? (
        <video
          className="ex-preview"
          src={job.previewUrl}
          controls
          preload="metadata"
          aria-label="Exported video"
        />
      ) : null}
      {phase === 'saved' ? (
        <p className="ex-result is-good" role="status">
          <Icon name="check" size={14} /> Export complete.
        </p>
      ) : phase === 'ready' ? (
        <p className="ex-result" role="status">
          Rendering finished. Choose where to save the file.
        </p>
      ) : phase === 'cancelled' ? (
        <p className="ex-result" role="status">
          Export cancelled.
        </p>
      ) : null}
      {outdated ? <p className="ex-result is-warning">The timeline has changed since this export.</p> : null}
      {error ? (
        <p className="ex-result is-bad" role="alert">
          <Icon name="warning" size={14} /> {error}
        </p>
      ) : null}
    </Modal>
  );
}
