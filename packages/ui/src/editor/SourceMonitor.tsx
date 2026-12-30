import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/primitives';
import { Icon } from '../components/icons';
import type { LocalMediaAsset } from '../platform';
import { frameRateLabel, kindLabel, shortDuration, timecode } from './composition';
import { IconButton } from './controls';
import { useWaveform } from './mediaArtwork';
import { drawWaveform } from './timelineArt';

export interface SourceRange {
  inSeconds: number;
  outSeconds: number;
}

/** A moment of a file to show, such as where something was said. A new object goes there again. */
export interface SourceMoment {
  assetId: string;
  seconds: number;
}

/** Previews one imported file on its own, with in and out marks for adding only part of it. */
export function SourceMonitor({
  asset,
  moment,
  fps,
  volume,
  onAppend,
  onInsertAtPlayhead,
  onRelink,
}: {
  asset: LocalMediaAsset | null;
  moment?: SourceMoment | null | undefined;
  fps: number;
  volume: number;
  onAppend: (asset: LocalMediaAsset, range: SourceRange | null) => void;
  onInsertAtPlayhead: (asset: LocalMediaAsset, range: SourceRange | null) => void;
  onRelink: (assetId: string) => void;
}) {
  if (!asset) {
    return (
      <div className="ed-monitor">
        <div className="ed-stage-message is-quiet">
          <p>Select a file in Media to preview it here.</p>
        </div>
      </div>
    );
  }
  if (asset.bindingStatus !== 'available') {
    return (
      <div className="ed-monitor">
        <div className="ed-stage-message">
          <Icon name="warning" size={20} />
          <strong>Media offline</strong>
          <p>{asset.fileName} has moved, been deleted or cannot be read.</p>
          <Button onClick={() => onRelink(asset.id)}>Locate file</Button>
        </div>
      </div>
    );
  }
  return (
    <SourcePlayer
      key={asset.id}
      asset={asset}
      moment={moment?.assetId === asset.id ? moment : null}
      fps={fps}
      volume={volume}
      onAppend={onAppend}
      onInsertAtPlayhead={onInsertAtPlayhead}
    />
  );
}

function SourcePlayer({
  asset,
  moment,
  fps,
  volume,
  onAppend,
  onInsertAtPlayhead,
}: {
  asset: LocalMediaAsset;
  moment: SourceMoment | null;
  fps: number;
  volume: number;
  onAppend: (asset: LocalMediaAsset, range: SourceRange | null) => void;
  onInsertAtPlayhead: (asset: LocalMediaAsset, range: SourceRange | null) => void;
}) {
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const scrub = useRef<HTMLInputElement>(null);
  const clockText = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [marks, setMarks] = useState<{ in: number | null; out: number | null }>({ in: null, out: null });
  const duration = asset.durationSeconds ?? 0;
  const timed = asset.kind !== 'IMAGE' && duration > 0;
  const inSeconds = marks.in ?? 0;
  const outSeconds = marks.out ?? duration;
  const range =
    timed && (marks.in !== null || marks.out !== null) && outSeconds > inSeconds
      ? { inSeconds, outSeconds }
      : null;

  const writeTime = useCallback(() => {
    const seconds = media.current?.currentTime ?? 0;
    if (scrub.current) {
      scrub.current.value = String(seconds);
      scrub.current.style.setProperty('--fill', `${duration ? (seconds / duration) * 100 : 0}%`);
    }
    if (clockText.current) clockText.current.textContent = timecode(seconds, fps);
  }, [duration, fps]);

  useEffect(() => {
    if (media.current) media.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    writeTime();
    if (!playing) return;
    let handle = requestAnimationFrame(function tick() {
      writeTime();
      handle = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(handle);
  }, [playing, writeTime]);

  // Before the file is loaded this sets where it starts.
  useEffect(() => {
    if (moment && media.current) media.current.currentTime = moment.seconds;
  }, [moment]);

  const seek = (seconds: number) => {
    if (!media.current) return;
    media.current.pause();
    media.current.currentTime = Math.min(duration, Math.max(0, seconds));
  };
  const toggle = () => {
    const node = media.current;
    if (!node) return;
    if (node.paused) void node.play().catch(() => setFailed(true));
    else node.pause();
  };
  const handlers = {
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onSeeked: writeTime,
    onLoadedMetadata: writeTime,
    onError: () => setFailed(true),
  };

  return (
    <>
      <div className="ed-monitor">
        {failed ? (
          <div className="ed-stage-message">
            <Icon name="warning" size={20} />
            <strong>Cannot preview this file</strong>
            <p>The preview player cannot decode {asset.fileName}. Convert it to H.264 MP4 to see it here.</p>
          </div>
        ) : asset.kind === 'IMAGE' ? (
          <img
            className="ed-source-media"
            src={asset.previewUrl}
            alt={asset.fileName}
            onError={() => setFailed(true)}
          />
        ) : asset.kind === 'VIDEO' ? (
          <video
            ref={media}
            className="ed-source-media"
            src={asset.previewUrl}
            preload="auto"
            playsInline
            disablePictureInPicture
            {...handlers}
          />
        ) : (
          <>
            <audio ref={media} src={asset.previewUrl} preload="auto" {...handlers} />
            <SourceWaveform asset={asset} />
          </>
        )}
      </div>
      <div className="ed-transport">
        <div className="ed-scrub-wrap">
          <input
            ref={scrub}
            type="range"
            className="ed-scrub"
            aria-label="Source position"
            min={0}
            max={Math.max(duration, 0.001)}
            step={1 / fps}
            defaultValue={0}
            disabled={!timed}
            onInput={(e) => seek(Number(e.currentTarget.value))}
          />
          {range ? (
            <span
              className="ed-mark-range"
              style={
                {
                  '--from': `${(inSeconds / duration) * 100}%`,
                  '--to': `${100 - (outSeconds / duration) * 100}%`,
                } as CSSProperties
              }
            />
          ) : null}
        </div>
        <div className="ed-transport-row">
          <div className="ed-transport-time">
            <span ref={clockText} className="ed-timecode" />
            <span className="ed-timecode is-dim">
              {timed ? timecode(duration, fps) : kindLabel(asset.kind)}
            </span>
          </div>
          <div className="ed-transport-buttons">
            {timed ? (
              <>
                <IconButton
                  icon="markIn"
                  label="Mark in"
                  pressed={marks.in !== null}
                  onClick={() =>
                    setMarks((m) =>
                      m.in !== null
                        ? { ...m, in: null }
                        : { ...m, in: Math.min(media.current?.currentTime ?? 0, (m.out ?? duration) - 0.1) },
                    )
                  }
                />
                <IconButton
                  className="ed-play"
                  icon={playing ? 'pause' : 'play'}
                  size={18}
                  label={playing ? 'Pause source' : 'Play source'}
                  onClick={toggle}
                />
                <IconButton
                  icon="markOut"
                  label="Mark out"
                  pressed={marks.out !== null}
                  onClick={() =>
                    setMarks((m) =>
                      m.out !== null
                        ? { ...m, out: null }
                        : { ...m, out: Math.max(media.current?.currentTime ?? 0, (m.in ?? 0) + 0.1) },
                    )
                  }
                />
              </>
            ) : null}
          </div>
          <div className="ed-transport-side">
            <Button variant="ghost" onClick={() => onInsertAtPlayhead(asset, range)}>
              Place at playhead
            </Button>
            <Button variant="secondary" onClick={() => onAppend(asset, range)}>
              Add to timeline
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

function SourceWaveform({ asset }: { asset: LocalMediaAsset }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const waveform = useWaveform(asset);
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const draw = () =>
      drawWaveform(node, waveform, 0, waveform?.durationSeconds ?? 0, getComputedStyle(node).color);
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    return () => observer.disconnect();
  }, [waveform]);
  return (
    <div className="ed-source-audio">
      <canvas ref={canvas} />
      <p>
        {[shortDuration(asset.durationSeconds), asset.codec?.toUpperCase(), frameRateLabel(asset.frameRate)]
          .filter(Boolean)
          .join(', ')}
      </p>
    </div>
  );
}
