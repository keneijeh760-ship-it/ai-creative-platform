import type { CompositionView } from '@acp/contracts';
import { memo, useState } from 'react';
import type { LocalMediaAsset } from '../platform';
import { framesPerSecond, type PlaybackPlan } from './composition';
import { Tabs } from './controls';
import type { LiveValue, PlaybackClock } from './playback';
import { type LiveEffects, ProgramMonitor, ProgramTransport } from './ProgramMonitor';
import { SourceMonitor, type SourceRange } from './SourceMonitor';

export type ViewerMode = 'program' | 'source';

export const Viewer = memo(function Viewer({
  mode,
  composition,
  plan,
  clock,
  live,
  source,
  onMode,
  onRelink,
  onAppend,
  onInsertAtPlayhead,
}: {
  mode: ViewerMode;
  composition: CompositionView;
  plan: PlaybackPlan;
  clock: PlaybackClock;
  live: LiveValue<LiveEffects>;
  source: LocalMediaAsset | null;
  onMode: (mode: ViewerMode) => void;
  onRelink: (assetId: string) => void;
  onAppend: (asset: LocalMediaAsset, range: SourceRange | null) => void;
  onInsertAtPlayhead: (asset: LocalMediaAsset, range: SourceRange | null) => void;
}) {
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  return (
    <section className="ed-panel ed-viewer" aria-label="Preview">
      <header className="ed-viewer-head">
        <Tabs
          label="Viewer"
          value={mode}
          onChange={(next) => {
            if (next === 'source') clock.pause();
            onMode(next);
          }}
          controls="viewer-monitor"
          tabs={[
            { id: 'program', label: 'Program' },
            { id: 'source', label: 'Source' },
          ]}
        />
        <span className="ed-viewer-name">
          {mode === 'source'
            ? source?.fileName
            : `${composition.width} x ${composition.height}, ${Number(framesPerSecond(composition).toFixed(2))} fps`}
        </span>
      </header>
      <div
        className="ed-viewer-body"
        id="viewer-monitor"
        role="tabpanel"
        aria-labelledby={`viewer-monitor-tab-${mode}`}
      >
        {mode === 'program' ? (
          <>
            <ProgramMonitor
              composition={composition}
              plan={plan}
              clock={clock}
              live={live}
              volume={volume}
              muted={muted}
              zoom={zoom}
              onRelink={onRelink}
            />
            <ProgramTransport
              composition={composition}
              clock={clock}
              volume={volume}
              muted={muted}
              zoom={zoom}
              onVolume={setVolume}
              onMuted={setMuted}
              onZoom={setZoom}
            />
          </>
        ) : (
          <SourceMonitor
            asset={source}
            fps={framesPerSecond(composition)}
            volume={muted ? 0 : volume}
            onAppend={onAppend}
            onInsertAtPlayhead={onInsertAtPlayhead}
            onRelink={onRelink}
          />
        )}
      </div>
    </section>
  );
});
