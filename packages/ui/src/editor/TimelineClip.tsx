import { clipSpeed, type ClipView } from '@acp/contracts';
import { memo, useEffect, useRef } from 'react';
import { Icon } from '../components/icons';
import type { LocalMediaAsset } from '../platform';
import { dbToGain, timecode } from './composition';
import { useFilmFrames, useWaveform } from './mediaArtwork';
import { drawFilmstrip, drawWaveform } from './timelineArt';

export const TimelineClip = memo(function TimelineClip({
  clip,
  asset,
  audioTrack,
  selected,
  partner,
  locked,
  groupSize,
  showSound,
  left,
  width,
  inPoint,
  start,
  fps,
  pxPerSec,
  windowFrom,
  windowTo,
  moving,
}: {
  clip: ClipView;
  asset: LocalMediaAsset | null;
  audioTrack: boolean;
  selected: boolean;
  /** Linked to a selected clip, so it will follow. */
  partner: boolean;
  locked: boolean;
  groupSize: number;
  showSound: boolean;
  left: number;
  width: number;
  inPoint: number;
  start: number;
  fps: number;
  pxPerSec: number;
  windowFrom: number;
  windowTo: number;
  moving: boolean;
}) {
  const name = asset?.fileName ?? clip.label ?? 'Clip';
  const kind = audioTrack ? 'audio' : asset?.kind === 'IMAGE' ? 'image' : 'video';
  const offline = asset?.bindingStatus !== 'available';
  // Only the part of the clip near the viewport is painted, so long clips cost the same as short ones.
  const from = Math.max(0, windowFrom - left);
  const to = Math.min(width, windowTo - left);
  const speed = clipSpeed(clip);
  return (
    <button
      type="button"
      className={`timeline-clip is-${kind}${selected ? ' is-selected' : ''}${partner ? ' is-partner' : ''}${offline ? ' is-offline' : ''}${moving ? ' is-moving' : ''}`}
      style={{ left, width: Math.max(2, width) }}
      data-clip={clip.id}
      aria-pressed={selected}
      aria-disabled={locked || undefined}
      aria-label={`${name}${groupSize > 1 ? ` linked group of ${groupSize}` : ''}${offline ? ' offline' : ''}, starts at ${timecode(start, fps)}${clip.group ? `, in ${clip.group.name}` : ''}`}
    >
      {to > from && !offline ? (
        <span className="tl-art" style={{ left: from, width: to - from }}>
          {kind === 'audio' ? null : (
            <Pictures
              asset={asset!}
              offsetPx={from}
              width={to - from}
              pxPerSec={pxPerSec}
              inPoint={inPoint}
              speed={speed}
            />
          )}
          {speed > 0 && (kind === 'audio' || showSound) ? (
            <Sound
              asset={asset!}
              from={inPoint + (from / pxPerSec) * speed}
              to={inPoint + (to / pxPerSec) * speed}
              gain={dbToGain(clip.effects?.audio?.gainDb ?? 0)}
            />
          ) : null}
        </span>
      ) : null}
      <span className="tl-name">
        {groupSize > 1 ? (
          <>
            <Icon name="link" size={11} />
            <span className="sr-only">Linked</span>
          </>
        ) : null}
        {clip.group ? <span className="tl-group">{clip.group.name}</span> : null}
        <span>{name}</span>
        {clip.effects?.retimed ? <span className="tl-speed">{clip.effects.retimed.backwards ? 'Backwards' : 'Curve'}</span> : null}
        {speed === 1 ? null : <span className="tl-speed">{speed === 0 ? 'Still' : `${speed}x`}</span>}
        {clip.effects ? <span className="tl-adjusted" title="Adjusted in the inspector" /> : null}
      </span>
      {clip.effects?.layout
        ? clip.effects.keyframes?.map((key) => {
            const at = key.at * pxPerSec;
            return at <= width && at >= from - 8 && at <= to + 8 ? <span key={key.at} className="tl-key" style={{ left: at }} /> : null;
          })
        : null}
      {offline ? <span className="tl-offline">Offline</span> : null}
      <span className="tl-handle is-in" aria-hidden="true" />
      <span className="tl-handle is-out" aria-hidden="true" />
    </button>
  );
});

function Pictures({
  asset,
  offsetPx,
  width,
  pxPerSec,
  inPoint,
  speed,
}: {
  asset: LocalMediaAsset;
  offsetPx: number;
  width: number;
  pxPerSec: number;
  inPoint: number;
  speed: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { frames } = useFilmFrames(asset);
  const still = asset.kind === 'IMAGE' ? asset.previewUrl : null;
  const aspect = asset.width && asset.height ? asset.width / asset.height : 16 / 9;
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    let handle = 0;
    let closed = false;
    const paint = () => {
      handle = 0;
      drawFilmstrip(
        node,
        { frames: still ? [{ time: 0, url: still }] : frames, aspect, offsetPx, pxPerSec, inPoint, speed },
        later,
      );
    };
    // Thumbnails finish loading in bursts; one repaint per frame is enough.
    const later = () => {
      if (!closed) handle ||= requestAnimationFrame(paint);
    };
    paint();
    const observer = new ResizeObserver(later);
    observer.observe(node);
    return () => {
      closed = true;
      observer.disconnect();
      cancelAnimationFrame(handle);
    };
  }, [aspect, frames, inPoint, offsetPx, pxPerSec, speed, still, width]);
  return <canvas ref={canvas} className="tl-pictures" aria-hidden="true" />;
}

function Sound({
  asset,
  from,
  to,
  gain,
}: {
  asset: LocalMediaAsset;
  from: number;
  to: number;
  gain: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const waveform = useWaveform(asset);
  const silent = asset.kind !== 'AUDIO' && !waveform;
  useEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const paint = () => drawWaveform(node, waveform, from, to, getComputedStyle(node).color, gain);
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(node);
    return () => observer.disconnect();
  }, [from, gain, to, waveform, silent]);
  return silent ? null : <canvas ref={canvas} className="tl-sound" aria-hidden="true" />;
}
