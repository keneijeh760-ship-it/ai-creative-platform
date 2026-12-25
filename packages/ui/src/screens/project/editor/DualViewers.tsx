import type { AssetView, CompositionView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';
import { useEffect, useMemo } from 'react';
import { EmptyState } from '../../../components/primitives';
import type { LocalMediaAsset } from '../../../platform';
import { compositionDuration, formatTimecode } from './editorTime';
import { useStablePreviewUrls } from './MediaBin';

export function DualViewers({
  project,
  selectedAssetId,
  selectedLocalId,
  localAssets,
  playheadSeconds,
  playing,
  onPlayingChange,
  onPlayheadChange,
}: {
  project: { composition: CompositionView | null; assets: AssetView[] };
  selectedAssetId: string | null;
  selectedLocalId: string | null;
  localAssets: LocalMediaAsset[];
  playheadSeconds: number;
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  onPlayheadChange: (t: number) => void;
}) {
  const previewUrl = useStablePreviewUrls(project.assets);
  const duration = compositionDuration(project.composition);
  const program = useMemo(
    () => resolveProgramFrame(project.composition, project.assets, playheadSeconds),
    [project.composition, project.assets, playheadSeconds],
  );
  const sourceAsset =
    project.assets.find((a) => a.id === selectedAssetId) ??
    project.assets.find((a) => a.id === selectedLocalId) ??
    null;
  const sourceLocal = localAssets.find((a) => a.id === selectedLocalId || a.id === selectedAssetId) ?? null;

  useEffect(() => {
    if (!playing) return;
    const started = performance.now();
    const startT = playheadSeconds;
    let raf = 0;
    const tick = (now: number) => {
      const next = startT + (now - started) / 1000;
      if (next >= duration) {
        onPlayheadChange(duration);
        onPlayingChange(false);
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
    <div className="dual-viewers">
      <ViewerPane
        label="Source"
        region="Source"
        asset={sourceAsset}
        local={sourceLocal}
        previewUrl={
          sourceAsset ? (sourceAsset.locality === 'LOCAL_ONLY' ? sourceLocal?.previewUrl : previewUrl(sourceAsset)) : undefined
        }
        timecode={formatTimecode(0)}
        emptyTitle="No source clip"
      />
      <section className="nle-viewer preview-canvas" aria-label="Preview">
        <div className="viewer-titlebar">
          <span>Timeline</span>
          <span className="viewer-clipname">{program.asset?.provenance.prompt ?? program.asset?.kind ?? '—'}</span>
        </div>
        {program.overlay ? (
          <p className="viewer-honest">Upper track is on the playhead. Render on Deliver for a true composite.</p>
        ) : null}
        <ViewerStage
          asset={program.asset}
          local={program.asset ? localAssets.find((a) => a.id === program.asset!.id) ?? null : null}
          url={
            program.asset
              ? program.asset.locality === 'LOCAL_ONLY'
                ? localAssets.find((a) => a.id === program.asset!.id)?.previewUrl
                : previewUrl(program.asset)
              : undefined
          }
          emptyTitle="Nothing on the playhead"
        />
        <div className="viewer-transport">
          <span className="timecode">{formatTimecode(playheadSeconds)}</span>
          <div className="transport-btns">
            <button type="button" onClick={() => (onPlayingChange(false), onPlayheadChange(0))} aria-label="Go to start">
              ⏮
            </button>
            <button
              type="button"
              onClick={() => (onPlayingChange(false), onPlayheadChange(Math.max(0, playheadSeconds - 1 / 30)))}
              aria-label="Step back"
            >
              ◀
            </button>
            <button
              type="button"
              className="play"
              onClick={() => onPlayingChange(!playing)}
              disabled={duration <= 0 && !program.asset}
              aria-label={playing ? 'Pause' : 'Play'}
            >
              {playing ? '❚❚' : '▶'}
            </button>
            <button
              type="button"
              onClick={() => (onPlayingChange(false), onPlayheadChange(playheadSeconds + 1 / 30))}
              aria-label="Step forward"
            >
              ▶
            </button>
            <button
              type="button"
              onClick={() => (onPlayingChange(false), onPlayheadChange(duration))}
              aria-label="Go to end"
            >
              ⏭
            </button>
          </div>
          <span className="timecode dim">{formatTimecode(duration)}</span>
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
              onPlayingChange(false);
              onPlayheadChange(Number(e.target.value));
            }}
          />
        ) : null}
      </section>
    </div>
  );
}

function ViewerPane({
  label,
  region,
  asset,
  local,
  previewUrl,
  timecode,
  emptyTitle,
}: {
  label: string;
  region: string;
  asset: AssetView | null;
  local: LocalMediaAsset | null;
  previewUrl: string | undefined;
  timecode: string;
  emptyTitle: string;
}) {
  return (
    <section className="nle-viewer source-viewer" aria-label={region}>
      <div className="viewer-titlebar">
        <span>{label}</span>
        <span className="viewer-clipname">{local?.fileName ?? asset?.kind ?? '—'}</span>
      </div>
      <ViewerStage asset={asset} local={local} url={previewUrl} emptyTitle={emptyTitle} />
      <div className="viewer-transport">
        <span className="timecode">{timecode}</span>
      </div>
    </section>
  );
}

function ViewerStage({
  asset,
  local,
  url,
  emptyTitle,
}: {
  asset: AssetView | null;
  local: LocalMediaAsset | null;
  url: string | undefined;
  emptyTitle: string;
}) {
  if (asset?.locality === 'LOCAL_ONLY' && (!local || local.bindingStatus !== 'available')) {
    return (
      <div className="preview-stage">
        <EmptyState title="Media offline">Locate the original file to preview this clip.</EmptyState>
      </div>
    );
  }
  if (!asset) {
    return (
      <div className="preview-stage">
        <p className="viewer-empty">{emptyTitle}</p>
      </div>
    );
  }
  return (
    <div className="preview-stage">
      {asset.mimeType.startsWith('image/') ? (
        <img src={url} alt={asset.provenance.prompt ?? 'Viewer'} />
      ) : asset.mimeType.startsWith('video/') ? (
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
        <EmptyState title="No preview">This media type cannot be previewed yet.</EmptyState>
      )}
    </div>
  );
}

function resolveProgramFrame(
  composition: CompositionView | null,
  assets: AssetView[],
  playhead: number,
): { asset: AssetView | null; overlay: boolean } {
  if (!composition) return { asset: null, overlay: false };
  const videoTracks = composition.tracks
    .filter((t) => t.kind === 'VIDEO' && !t.muted)
    .sort((a, b) => a.sortIndex - b.sortIndex);
  let chosen: AssetView | null = null;
  let hits = 0;
  for (const track of videoTracks) {
    for (const clip of track.clips) {
      const start = rationalToSeconds(clip.start);
      const end = start + rationalToSeconds(clip.duration);
      if (playhead >= start && playhead < end) {
        hits += 1;
        chosen = assets.find((a) => a.id === clip.assetId) ?? chosen;
      }
    }
  }
  return { asset: chosen, overlay: hits > 1 };
}
