import type { CompositionView } from '@acp/contracts';
import { memo, useState } from 'react';
import type { LocalMediaAsset } from '../platform';
import { framesPerSecond, type PlaybackPlan } from './composition';
import { Icon } from '../components/icons';
import { FRAME_SHAPES, shapeOf } from '../../../media-local/src/frame-layout';
import type { ProjectFormat } from '../../../media-local/src/project-format';
import { FormatMenu, SaveFrameMenu } from '../project/FrameMenus';
import type { FrameFormat } from '../project/types';
import { type MenuItem, MenuButton, MoreButton, Tabs } from './controls';
import { useEditorView } from './simpleView';
import type { LiveValue, PlaybackClock } from './playback';
import { type LiveEffects, ProgramMonitor, ProgramTransport } from './ProgramMonitor';
import type { SmoothPreview } from './useSmoothCopies';
import { type SourceMoment, SourceMonitor, type SourceRange } from './SourceMonitor';

export type ViewerMode = 'program' | 'source';
export type FrameChange = ProjectFormat & { framing?: 'fit' | 'fill' };

/** Shape of the video, and how all clips fill it. One clip at a time is changed in the inspector. */
function frameMenu(composition: CompositionView, onFrame: (change: FrameChange) => void): MenuItem[] {
  const current = shapeOf(composition)?.id;
  return [
    ...FRAME_SHAPES.map((shape) => ({
      label: `${shape.label} ${shape.id}`,
      checked: shape.id === current,
      onSelect: () => onFrame({ shape: shape.id }),
    })),
    { label: 'Fit all clips', separated: true, onSelect: () => onFrame({ framing: 'fit' }) },
    { label: 'Fill frame with all clips', onSelect: () => onFrame({ framing: 'fill' }) },
  ];
}

export const Viewer = memo(function Viewer({
  mode,
  composition,
  plan,
  clock,
  live,
  source,
  moment,
  onMode,
  onFrame,
  saveFrame,
  smooth,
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
  moment?: SourceMoment | null;
  onMode: (mode: ViewerMode) => void;
  onFrame: (change: FrameChange) => void;
  saveFrame?: { busy: boolean; save: (format: FrameFormat) => void } | undefined;
  /** Null where no small copies can be made. */
  smooth: SmoothPreview | null;
  onRelink: (assetId: string) => void;
  onAppend: (asset: LocalMediaAsset, range: SourceRange | null) => void;
  onInsertAtPlayhead: (asset: LocalMediaAsset, range: SourceRange | null) => void;
}) {
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const simple = useEditorView() === 'simple';
  const [more, setMore] = useState(false);
  const less = simple && !more;
  const empty = simple && plan.duration === 0;
  return (
    <section className="ed-panel ed-viewer" aria-label="Preview">
      <header className="ed-viewer-head">
        {less && mode === 'program' ? <h2>Preview</h2> : <Tabs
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
        />}
        {mode === 'source' ? (
          <span className="ed-viewer-name">{source?.fileName}</span>
        ) : empty && less ? null : (
          <div className="ed-viewer-frame">
            {saveFrame && !less ? <SaveFrameMenu busy={saveFrame.busy} disabled={plan.duration === 0} onSave={saveFrame.save} /> : null}
            {smooth && (!less || smooth.waiting > 0) ? (
              <MenuButton
                label="Preview quality"
                className="ed-select"
                align="end"
                items={[
                  { label: 'Full picture', checked: !smooth.on, onSelect: () => smooth.set(false) },
                  { label: 'Smooth, with smaller copies of large videos', checked: smooth.on, onSelect: () => smooth.set(true) },
                ]}
              >
                {smooth.waiting > 0 ? `Making ${smooth.waiting} ${smooth.waiting === 1 ? 'copy' : 'copies'}` : smooth.on ? 'Smooth' : 'Full'}
                <Icon name="chevronDown" size={12} />
              </MenuButton>
            ) : null}
            {less ? null : <FormatMenu composition={composition} onChange={onFrame} />}
            <MenuButton
              label="Video shape"
              className="ed-select"
              align="end"
              items={frameMenu(composition, onFrame)}
            >
              {shapeOf(composition)?.id ?? 'Custom'}
              <Icon name="chevronDown" size={12} />
            </MenuButton>
            {simple ? <MoreButton open={more} label="preview tools" onToggle={() => setMore(!more)} /> : null}
          </div>
        )}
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
            {empty && less ? null : <ProgramTransport
              less={less}
              composition={composition}
              clock={clock}
              volume={volume}
              muted={muted}
              zoom={zoom}
              onVolume={setVolume}
              onMuted={setMuted}
              onZoom={setZoom}
            />}
          </>
        ) : (
          <SourceMonitor
            asset={source}
            moment={moment}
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
