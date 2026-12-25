import type { ClipView, ProjectDetailView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState } from '../../../components/primitives';
import type { ProjectCommands } from '../../../hooks/useProjectCommands';
import type { LocalMediaAsset } from '../../../platform';
import { useStablePreviewUrls } from './MediaBin';

export function ColorPage({
  project,
  selectedClipId,
  localAssets,
  canEdit,
  commands,
  onSelectClip,
}: {
  project: ProjectDetailView;
  selectedClipId: string | null;
  localAssets: LocalMediaAsset[];
  canEdit: boolean;
  commands: ProjectCommands;
  onSelectClip: (clipId: string | null) => void;
}) {
  const previewUrl = useStablePreviewUrls(project.assets);
  const clips = useMemo(() => {
    const video = project.composition?.tracks.filter((t) => t.kind === 'VIDEO') ?? [];
    return video.flatMap((t) => t.clips);
  }, [project.composition]);
  const clip = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
  const asset = clip ? project.assets.find((a) => a.id === clip.assetId) ?? null : null;
  const local = asset ? localAssets.find((a) => a.id === asset.id) ?? null : null;
  const url = asset ? (asset.locality === 'LOCAL_ONLY' ? local?.previewUrl : previewUrl(asset)) : undefined;
  const grade = clip?.effects?.color;

  return (
    <section className="color-page" aria-label="Color">
      <div className="color-main">
        <aside className="color-gallery" aria-label="Gallery">
          <div className="nle-panel-title">Gallery</div>
          <div className="color-gallery-list" role="list">
            {clips.map((item) => {
              const media = project.assets.find((a) => a.id === item.assetId);
              const thumb = media
                ? media.locality === 'LOCAL_ONLY'
                  ? localAssets.find((a) => a.id === media.id)?.previewUrl
                  : previewUrl(media)
                : undefined;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`color-thumb${item.id === clip?.id ? ' selected' : ''}`}
                  onClick={() => onSelectClip(item.id)}
                >
                  {media?.mimeType.startsWith('image/') ? (
                <img src={thumb} alt="" />
              ) : media?.mimeType.startsWith('video/') ? (
                <video
                  src={thumb}
                  muted
                  preload="metadata"
                  onLoadedData={(e) => {
                    if (e.currentTarget.currentTime < 0.01) e.currentTarget.currentTime = 0.04;
                  }}
                />
              ) : (
                <span>{item.label ?? 'Clip'}</span>
              )}
                </button>
              );
            })}
          </div>
        </aside>
        <div className="nle-viewer">
          <div className="viewer-titlebar">
            <span>Viewer</span>
            <span className="viewer-clipname">{clip?.label ?? asset?.kind ?? 'No clip'}</span>
          </div>
          <div className="preview-stage">
            {asset?.mimeType.startsWith('image/') ? (
              <img src={url} alt="" />
            ) : asset?.mimeType.startsWith('video/') ? (
              <video
                key={asset.id}
                src={url}
                muted
                playsInline
                preload="auto"
                onLoadedData={(e) => {
                  if (e.currentTarget.currentTime < 0.01) e.currentTarget.currentTime = 0.04;
                }}
              />
            ) : (
              <EmptyState title="No clip">Select a clip on the strip to grade.</EmptyState>
            )}
          </div>
        </div>
        <aside className="color-nodes" aria-label="Nodes">
          <div className="nle-panel-title">Nodes</div>
          <div className="color-node-graph">
            <div className="color-node">01 Source</div>
            <div className="color-node-link" />
            <div className={`color-node${grade ? ' active' : ''}`}>02 Primary</div>
            <div className="color-node-link" />
            <div className="color-node">03 Output</div>
          </div>
          <p className="field-hint">Primary writes the same clip color effects as Inspector. A full node engine is a later page.</p>
          {canEdit && clip ? (
            <Button variant="secondary" onClick={() => void commands.run('ApplyPrimitive', { name: 'color', clipId: clip.id, params: {} })}>
              Apply primary grade
            </Button>
          ) : null}
        </aside>
      </div>
      <div className="color-strip" role="list" aria-label="Clip strip">
        {clips.length === 0 ? <p className="field-hint">Add clips on Edit to grade them here.</p> : null}
        {clips.map((item) => {
          const media = project.assets.find((a) => a.id === item.assetId);
          const thumb = media
            ? media.locality === 'LOCAL_ONLY'
              ? localAssets.find((a) => a.id === media.id)?.previewUrl
              : previewUrl(media)
            : undefined;
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={`color-thumb${item.id === clip?.id ? ' selected' : ''}`}
              onClick={() => onSelectClip(item.id)}
            >
              {media?.mimeType.startsWith('image/') ? (
                <img src={thumb} alt="" />
              ) : media?.mimeType.startsWith('video/') ? (
                <video
                  src={thumb}
                  muted
                  preload="metadata"
                  onLoadedData={(e) => {
                    if (e.currentTarget.currentTime < 0.01) e.currentTarget.currentTime = 0.04;
                  }}
                />
              ) : (
                <span>{item.label ?? 'Clip'}</span>
              )}
              <em>{rationalToSeconds(item.duration).toFixed(1)}s</em>
            </button>
          );
        })}
      </div>
      <div className="color-deck">
        <ColorWheels clip={clip} canEdit={canEdit} commands={commands} />
        <div className="color-curves">
          <div className="nle-panel-title">Curves</div>
          <svg viewBox="0 0 160 100" className="curve-plot" aria-hidden="true">
            <path d="M8 92 H152 M8 92 V8" />
            <path d="M8 92 C 48 88, 70 40, 152 12" />
          </svg>
        </div>
        <div className="color-scopes">
          <div className="nle-panel-title">Scopes</div>
          <div className="scope-grid">
            <div className="scope-pane parade" />
            <div className="scope-pane wave" />
            <div className="scope-pane vector" />
          </div>
          <p className="field-hint">Parade, waveform and vectorscope land with the dedicated Color engine.</p>
        </div>
      </div>
    </section>
  );
}

function ColorWheels({
  clip,
  canEdit,
  commands,
}: {
  clip: ClipView | null;
  canEdit: boolean;
  commands: ProjectCommands;
}) {
  const [brightness, setBrightness] = useState(clip?.effects?.color?.brightness ?? 0);
  const [contrast, setContrast] = useState(clip?.effects?.color?.contrast ?? 1);
  const [saturation, setSaturation] = useState(clip?.effects?.color?.saturation ?? 1);

  useEffect(() => {
    setBrightness(clip?.effects?.color?.brightness ?? 0);
    setContrast(clip?.effects?.color?.contrast ?? 1);
    setSaturation(clip?.effects?.color?.saturation ?? 1);
  }, [clip]);

  return (
    <div className="color-wheels">
      <Wheel label="Lift" value={brightness} min={-1} max={1} disabled={!canEdit || !clip} onChange={setBrightness} />
      <Wheel label="Gamma" value={contrast} min={0.5} max={2} disabled={!canEdit || !clip} onChange={setContrast} />
      <Wheel label="Gain" value={saturation} min={0} max={3} disabled={!canEdit || !clip} onChange={setSaturation} />
      <Wheel label="Sat" value={saturation} min={0} max={3} disabled={!canEdit || !clip} onChange={setSaturation} />
      {canEdit && clip ? (
        <Button
          variant="primary"
          onClick={() =>
            void commands.run('SetClipEffects', {
              clipId: clip.id,
              effects: { ...(clip.effects ?? {}), color: { brightness, contrast, saturation } },
            })
          }
        >
          Apply wheels
        </Button>
      ) : null}
    </div>
  );
}

function Wheel({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="color-wheel">
      <span className="color-wheel-disc" aria-hidden="true">
        <span className="color-wheel-knob" />
      </span>
      <span className="color-wheel-label">
        {label} {value.toFixed(2)}
      </span>
      <input type="range" min={min} max={max} step={0.01} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
