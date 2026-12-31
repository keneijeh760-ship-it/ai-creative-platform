import type { CompositionView } from '@acp/contracts';
import { type CSSProperties, useState } from 'react';
import { EXPORT_FRAME_RATES, EXPORT_QUALITIES, EXPORT_SIZES, type ExportOptions, exportSize } from '../../../media-local/src/export-options';
import { Icon } from '../components/icons';
import { PostExport } from '../posting/PostDialog';
import type { PostingApi } from '../posting/types';
import { Button, Field, Modal, Select } from '../components/primitives';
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
  posting,
}: {
  composition: CompositionView;
  revision: number;
  plan: PlaybackPlan;
  state: ExportState;
  onStart: (options: ExportOptions) => void;
  onCancel: () => void;
  onSave: () => void;
  onClose: () => void;
  posting?: PostingApi;
}) {
  const projectFps = framesPerSecond(composition);
  const [options, setOptions] = useState(state.options);
  const change = (part: Partial<ExportOptions>) => setOptions((current) => ({ ...current, ...part }));
  const fps = options.frameRate ?? projectFps;
  const size = exportSize(composition, options.size);
  const video = options.kind === 'VIDEO';
  const hasSound = plan.entries.some((entry) => entry.hasSound);
  const { phase, error, job } = state;
  const busy = phase === 'starting' || phase === 'running';
  const progress = job?.progress ?? 0;
  const done = phase === 'ready' || phase === 'saved';
  const outdated = done && state.revision !== revision;
  const changed = done && JSON.stringify(state.options) !== JSON.stringify(options);
  const again = outdated || changed;
  const savedVideo = state.options.kind === 'VIDEO';
  const facts: [string, string][] = [
    ['Format', video ? 'MP4, H.264' : 'M4A, AAC'],
    ...(video ? ([['Resolution', `${size.width} x ${size.height}`]] as [string, string][]) : []),
    ['Duration', timecode(plan.duration, fps)],
    ['Audio', hasSound ? 'AAC' : 'None in this timeline'],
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
            <Button variant={done && !again ? 'secondary' : 'primary'} disabled={!video && !hasSound} onClick={() => onStart(options)}>
              {phase === 'idle' ? 'Start export' : 'Export again'}
            </Button>
          )}
          {posting && done && !again && savedVideo && job ? <PostExport api={posting} job={job} /> : null}
          {done ? (
            <Button variant={again ? 'secondary' : 'primary'} onClick={onSave}>
              {phase === 'saved' ? 'Save another copy' : savedVideo ? 'Save MP4' : 'Save M4A'}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="ex-options">
        <Field label="Export">
          {(id) => (
            <Select id={id} disabled={busy} value={options.kind} onChange={(event) => change({ kind: event.target.value as ExportOptions['kind'] })}>
              <option value="VIDEO">Video</option>
              <option value="SOUND">Sound only</option>
            </Select>
          )}
        </Field>
        {video ? (
          <>
            <Field label="Size">
              {(id) => (
                <Select id={id} disabled={busy} value={options.size ?? ''} onChange={(event) => change({ size: (Number(event.target.value) || null) as ExportOptions['size'] })}>
                  <option value="">Same as project</option>
                  {EXPORT_SIZES.map((item) => (
                    <option key={item} value={item}>
                      {item === 2160 ? '4K' : `${item}p`}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Frame rate">
              {(id) => (
                <Select id={id} disabled={busy} value={options.frameRate ?? ''} onChange={(event) => change({ frameRate: (Number(event.target.value) || null) as ExportOptions['frameRate'] })}>
                  <option value="">Same as project ({Number(projectFps.toFixed(2))} fps)</option>
                  {EXPORT_FRAME_RATES.map((item) => (
                    <option key={item} value={item}>
                      {item} fps
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Quality">
              {(id) => (
                <Select id={id} disabled={busy} value={options.quality} onChange={(event) => change({ quality: event.target.value as ExportOptions['quality'] })}>
                  {EXPORT_QUALITIES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        ) : null}
      </div>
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
      {done && job?.previewUrl && !savedVideo ? <audio className="ex-preview is-sound" src={job.previewUrl} controls preload="metadata" aria-label="Exported sound" /> : null}
      {done && job?.previewUrl && savedVideo ? (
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
      {outdated ? <p className="ex-result is-warning">The timeline has changed since this export.</p> : changed ? <p className="ex-result is-warning">These choices are not in the finished file. Export again to use them.</p> : null}
      {error ? (
        <p className="ex-result is-bad" role="alert">
          <Icon name="warning" size={14} /> {error}
        </p>
      ) : null}
    </Modal>
  );
}
