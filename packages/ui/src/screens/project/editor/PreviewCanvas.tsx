import type { AssetView, CompositionView, ProjectDetailView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState } from '../../../components/primitives';
import type { LocalMediaAsset, LocalRenderJobView } from '../../../platform';
import { useSession } from '../../../session';
import { useStablePreviewUrls } from './MediaBin';

export function PreviewCanvas({
  project,
  selectedAssetId,
  localAssets,
  playheadSeconds,
  onPlayheadChange,
}: {
  project: ProjectDetailView;
  selectedAssetId: string | null;
  localAssets: LocalMediaAsset[];
  playheadSeconds: number;
  onPlayheadChange: (t: number) => void;
}) {
  const previewUrl = useStablePreviewUrls(project.assets);
  const { platform } = useSession();
  const composition = project.composition;
  const active = useMemo(
    () => resolveFrame(composition, project.assets, playheadSeconds, selectedAssetId),
    [composition, project.assets, playheadSeconds, selectedAssetId],
  );
  const duration = compositionDuration(composition);
  const [playing, setPlaying] = useState(false);
  const [renderJob, setRenderJob] = useState<LocalRenderJobView | null>(null);
  const localBinding = active ? localAssets.find((asset) => asset.id === active.id) ?? null : null;
  const resolvedUrl = active ? localBinding?.previewUrl ?? previewUrl(active) : undefined;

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

  useEffect(() => {
    if (!playing) return;
    const started = performance.now();
    const startT = playheadSeconds;
    let raf = 0;
    const tick = (now: number) => {
      const next = startT + (now - started) / 1000;
      if (next >= duration) {
        onPlayheadChange(duration);
        setPlaying(false);
        return;
      }
      onPlayheadChange(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  return (
    <section className="editor-panel preview-canvas" aria-label="Preview">
      <div className="editor-panel-header">
        <h2>Preview</h2>
        <div className="preview-transport">
          <Button variant="ghost" onClick={() => (setPlaying(false), onPlayheadChange(0))}>
            Reset
          </Button>
          <Button variant="primary" onClick={() => setPlaying((p) => !p)} disabled={duration <= 0 && !active}>
            {playing ? 'Pause' : 'Play'}
          </Button>
          {platform.renderLocalComposition && project.composition ? (
            <Button variant="secondary" busy={renderJob?.status === 'RUNNING'} onClick={() => void startRender()}>
              Render local
            </Button>
          ) : null}
          {renderJob?.status === 'RUNNING' && platform.cancelLocalRender ? (
            <Button variant="ghost" onClick={() => void platform.cancelLocalRender!(renderJob.id)}>
              Cancel {renderJob.progress}%
            </Button>
          ) : null}
          {renderJob?.status === 'SUCCEEDED' && platform.exportLocalRender ? (
            <Button variant="ghost" onClick={() => void platform.exportLocalRender!(renderJob.id)}>
              Export
            </Button>
          ) : null}
          <span className="panel-meta">
            {formatTime(playheadSeconds)} / {formatTime(duration)}
          </span>
        </div>
      </div>
      <div className="preview-stage">
        {renderJob?.status === 'SUCCEEDED' && renderJob.previewUrl ? (
          <video key={renderJob.id} src={renderJob.previewUrl} controls />
        ) : renderJob?.status === 'FAILED' ? (
          <EmptyState title="Render failed">{renderJob.error ?? 'Unknown render error'}</EmptyState>
        ) : active && active.locality === 'LOCAL_ONLY' && (!localBinding || localBinding.bindingStatus === 'missing') ? (
          <EmptyState title="Media offline">Locate the original file in Properties to preview this clip.</EmptyState>
        ) : active ? (
          active.mimeType.startsWith('image/') ? (
            <img src={resolvedUrl} alt={active.provenance.prompt ?? 'Preview'} />
          ) : active.mimeType.startsWith('video/') ? (
            <video key={active.id} src={resolvedUrl} controls />
          ) : (
            <EmptyState title="No preview">This media type cannot be previewed yet.</EmptyState>
          )
        ) : (
          <EmptyState title="Nothing on the playhead">Select media or add clips to the timeline.</EmptyState>
        )}
      </div>
      {duration > 0 ? (
        <input
          className="preview-scrub"
          type="range"
          min={0}
          max={duration}
          step={0.05}
          value={Math.min(playheadSeconds, duration)}
          aria-label="Playhead"
          onChange={(e) => {
            setPlaying(false);
            onPlayheadChange(Number(e.target.value));
          }}
        />
      ) : null}
    </section>
  );
}

function compositionDuration(composition: CompositionView | null): number {
  if (!composition) return 0;
  let max = 0;
  for (const track of composition.tracks) {
    for (const clip of track.clips) {
      max = Math.max(max, rationalToSeconds(clip.start) + rationalToSeconds(clip.duration));
    }
  }
  return max;
}

function resolveFrame(
  composition: CompositionView | null,
  assets: AssetView[],
  playhead: number,
  selectedAssetId: string | null,
): AssetView | null {
  if (composition) {
    const video = composition.tracks.find((t) => t.kind === 'VIDEO');
    if (video) {
      for (const clip of video.clips) {
        const start = rationalToSeconds(clip.start);
        const end = start + rationalToSeconds(clip.duration);
        if (playhead >= start && playhead < end) {
          return assets.find((a) => a.id === clip.assetId) ?? null;
        }
      }
    }
  }
  if (selectedAssetId) return assets.find((a) => a.id === selectedAssetId) ?? null;
  return assets[0] ?? null;
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.floor((s % 1) * 10);
  return `${m}:${String(sec).padStart(2, '0')}.${ms}`;
}
