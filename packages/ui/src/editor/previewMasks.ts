import type { ClipCutout } from '@acp/contracts';
import { maskSecond } from '../../../media-local/src/cutout';
import { MaskPicture } from './cutoutPainter';

interface Shown {
  url: string;
  video: HTMLVideoElement;
  painter: MaskPicture;
  ready: boolean;
}

/** Plays the masks of cut-out clips in the preview, in step with the picture that is on screen. */
export class PreviewMasks {
  private readonly shown = new Map<string, Shown>();

  constructor(private readonly onReady: () => void) {}

  /** The person as a see-through picture. Null while the mask loads, when the clip is better not shown at all. */
  at(clipId: string, url: string, cutout: ClipCutout, picture: HTMLVideoElement): OffscreenCanvas | null {
    let item = this.shown.get(clipId);
    if (item && item.url !== url) {
      this.drop(clipId);
      item = undefined;
    }
    if (!item) {
      const video = document.createElement('video');
      Object.assign(video, { crossOrigin: 'anonymous', muted: true, preload: 'auto', playsInline: true, src: url });
      for (const name of ['loadeddata', 'seeked']) video.addEventListener(name, this.onReady);
      item = { url, video, painter: new MaskPicture(), ready: false };
      this.shown.set(clipId, item);
    }
    const { video, painter } = item;
    // By the picture and not by the playhead, so that both are late together when the computer is slow.
    const target = maskSecond(cutout, picture.currentTime);
    const drift = target - video.currentTime;
    const playing = !picture.paused && target < cutout.seconds - 0.05 && picture.currentTime > cutout.startSeconds;
    if (playing) {
      if (Math.abs(drift) > 0.2) {
        if (!video.seeking) video.currentTime = target;
      } else {
        const rate = Math.abs(drift) > 0.012 ? picture.playbackRate * (1 + Math.max(-0.1, Math.min(0.1, drift * 2))) : picture.playbackRate;
        if (video.playbackRate !== rate) video.playbackRate = rate;
      }
      if (video.paused) void video.play().catch(() => undefined);
    } else {
      if (!video.paused) video.pause();
      if (video.readyState > 0 && !video.seeking && Math.abs(drift) > 0.004) video.currentTime = target;
    }
    if (video.readyState >= 2) item.ready = true;
    if (!item.ready) return null;
    return painter.take((pen, width, height) => pen.drawImage(video, 0, 0, width, height));
  }

  /** Lets go of the masks of all other clips. */
  keep(clipIds: ReadonlySet<string>): void {
    for (const id of [...this.shown.keys()]) if (!clipIds.has(id)) this.drop(id);
  }

  private drop(clipId: string): void {
    const video = this.shown.get(clipId)?.video;
    this.shown.delete(clipId);
    if (!video) return;
    for (const name of ['loadeddata', 'seeked']) video.removeEventListener(name, this.onReady);
    video.pause();
    video.removeAttribute('src');
    video.load();
  }
}
