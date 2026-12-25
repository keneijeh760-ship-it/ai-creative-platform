import type { ClipEffects, ClipView, RationalTime } from '@acp/contracts';
import type { LocalMediaAsset } from '../platform';
import type { ProjectCommands } from '../hooks/useProjectCommands';
import { Button } from './primitives';
import { Field } from './primitives';

export interface InspectorPanelProps {
  selectedClipId: string | null;
  selectedAssetId: string | null;
  localAsset: LocalMediaAsset | null;
  project: { name: string; createdAt: string; updatedAt: string } | undefined;
  content: { composition: { tracks: Array<{ clips: ClipView[] }> }; assets: { id: string }[] } | undefined;
  assets: LocalMediaAsset[];
  commands: ProjectCommands;
  canEdit: boolean;
  onLocalRelink: (assetId: string) => void;
}

function rationalSeconds(rt: RationalTime | undefined | null): number {
  if (!rt) return 0;
  return (rt.numerator ?? 0) / (rt.denominator ?? 1);
}

export function InspectorPanel({
  selectedClipId,
  selectedAssetId,
  localAsset,
  project,
  content,
  assets,
  commands,
  canEdit,
  onLocalRelink,
}: InspectorPanelProps) {
  const clip = content?.composition.tracks.flatMap((track) => track.clips).find((c) => c.id === selectedClipId);
  const asset = assets.find((a) => a.id === (clip?.assetId ?? selectedAssetId ?? ''));
  const effects = clip?.effects ?? {};

  if (!selectedClipId && !selectedAssetId) {
    const clipCount = content?.composition.tracks.reduce((n, t) => n + t.clips.length, 0) ?? 0;
    return (
      <section className="editor-panel inspector-panel" aria-label="Inspector">
        <div className="nle-panel-title">
          <span>Project</span>
        </div>
        <dl className="inspector-properties">
          <dt>Name</dt>
          <dd>{project?.name ?? '—'}</dd>
          <dt>Created</dt>
          <dd>{project?.createdAt ?? '—'}</dd>
          <dt>Updated</dt>
          <dd>{project?.updatedAt ?? '—'}</dd>
          <dt>Clips</dt>
          <dd>{clipCount}</dd>
          <dt>Media</dt>
          <dd>{assets.length}</dd>
        </dl>
        <p className="field-hint">Select a clip to inspect its properties.</p>
      </section>
    );
  }

  if (clip) {
    return (
      <section className="editor-panel inspector-panel" aria-label="Inspector">
        <div className="nle-panel-title">
          <span>Inspector</span>
        </div>
        <dl className="inspector-properties">
          <dt>Clip</dt>
          <dd>{clip.label ?? asset?.fileName ?? 'Clip'}</dd>
          <dt>Start</dt>
          <dd>{rationalSeconds(clip.start).toFixed(2)}s</dd>
          <dt>Duration</dt>
          <dd>{rationalSeconds(clip.duration).toFixed(2)}s</dd>
          <dt>In point</dt>
          <dd>{rationalSeconds(clip.inPoint).toFixed(2)}s</dd>
          <dt>Link</dt>
          <dd>{clip.linkedClipId ? 'Linked A/V' : 'Unlinked'}</dd>
        </dl>

        <h3 className="inspector-section-title">Transform</h3>
        <div className="inspector-controls">
          <Field label="Scale">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={1}
                max={4}
                step={0.05}
                disabled={!canEdit}
                value={(effects.transform?.scale ?? 1)}
                onChange={(e) => {
                  const scale = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: {
                      ...effects,
                      transform: { scale, x: effects.transform?.x ?? 0.5, y: effects.transform?.y ?? 0.5 },
                    } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
          <Field label="Position X">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={0}
                max={1}
                step={0.01}
                disabled={!canEdit}
                value={(effects.transform?.x ?? 0.5)}
                onChange={(e) => {
                  const x = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: {
                      ...effects,
                      transform: { scale: effects.transform?.scale ?? 1, x, y: effects.transform?.y ?? 0.5 },
                    } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
          <Field label="Position Y">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={0}
                max={1}
                step={0.01}
                disabled={!canEdit}
                value={(effects.transform?.y ?? 0.5)}
                onChange={(e) => {
                  const y = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: {
                      ...effects,
                      transform: { scale: effects.transform?.scale ?? 1, x: effects.transform?.x ?? 0.5, y },
                    } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
        </div>

        <h3 className="inspector-section-title">Color</h3>
        <div className="inspector-controls">
          <Field label="Brightness">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                disabled={!canEdit}
                value={(effects.color?.brightness ?? 0)}
                onChange={(e) => {
                  const brightness = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: {
                      ...effects,
                      color: {
                        brightness,
                        contrast: effects.color?.contrast ?? 1,
                        saturation: effects.color?.saturation ?? 1,
                      },
                    } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
          <Field label="Contrast">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                disabled={!canEdit}
                value={(effects.color?.contrast ?? 1)}
                onChange={(e) => {
                  const contrast = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: {
                      ...effects,
                      color: {
                        brightness: effects.color?.brightness ?? 0,
                        contrast,
                        saturation: effects.color?.saturation ?? 1,
                      },
                    } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
          <Field label="Saturation">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={0}
                max={3}
                step={0.05}
                disabled={!canEdit}
                value={(effects.color?.saturation ?? 1)}
                onChange={(e) => {
                  const saturation = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: {
                      ...effects,
                      color: {
                        brightness: effects.color?.brightness ?? 0,
                        contrast: effects.color?.contrast ?? 1,
                        saturation,
                      },
                    } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
        </div>

        <h3 className="inspector-section-title">Audio</h3>
        <div className="inspector-controls">
          <Field label="Gain (dB)">
            {(id) => (
              <input
                id={id}
                className="input"
                type="range"
                min={-40}
                max={12}
                step={1}
                disabled={!canEdit}
                value={(effects.audio?.gainDb ?? 0)}
                onChange={(e) => {
                  const gainDb = Number(e.target.value);
                  void commands.run('SetClipEffects', {
                    clipId: clip.id,
                    effects: { ...effects, audio: { ...effects.audio, gainDb } } as ClipEffects,
                  });
                }}
              />
            )}
          </Field>
        </div>

        <div className="inspector-actions">
          <Button variant="ghost" onClick={() => void commands.run('SetJCut', { clipId: clip.id, lead: { numerator: 4, denominator: 10 } })}>
            J-cut
          </Button>
          <Button variant="ghost" onClick={() => void commands.run('SetLCut', { clipId: clip.id, lag: { numerator: 4, denominator: 10 } })}>
            L-cut
          </Button>
          <Button variant="danger" onClick={() => void commands.run('RemoveClip', { clipId: clip.id })}>
            Remove clip
          </Button>
        </div>

        {localAsset?.bindingStatus === 'missing' && (
          <div className="inspector-actions">
            <Button variant="ghost" onClick={() => void onLocalRelink(localAsset.id)}>
              Relink media
            </Button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="editor-panel inspector-panel" aria-label="Inspector">
      <div className="nle-panel-title">
        <span>Media</span>
      </div>
      {asset ? (
        <>
          <dl className="inspector-properties">
            <dt>File</dt>
            <dd>{asset.fileName}</dd>
            <dt>Kind</dt>
            <dd>{asset.kind}</dd>
            <dt>Status</dt>
            <dd>{asset.bindingStatus}</dd>
            <dt>Duration</dt>
            <dd>{asset.durationSeconds?.toFixed(2) ?? '—'}s</dd>
            <dt>Resolution</dt>
            <dd>{asset.width && asset.height ? `${asset.width}x${asset.height}` : '—'}</dd>
            <dt>Codec</dt>
            <dd>{asset.codec ?? '—'}</dd>
          </dl>
          <div className="inspector-actions">
            <Button variant="ghost" onClick={() => void onLocalRelink(asset.id)}>
              Relink
            </Button>
          </div>
        </>
      ) : (
        <p className="field-hint">No item selected.</p>
      )}
    </section>
  );
}
