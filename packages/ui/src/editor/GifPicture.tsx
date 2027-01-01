import { useEffect, useLayoutEffect, useRef } from 'react';
import { openGif } from './gifPlayer';
import type { PlaybackClock } from './playback';

/** A moving GIF in the preview, in step with the playhead. */
export function GifPicture({ src, start, fps, clock, attach, onReady, onError }: { src: string; start: number; fps: number; clock: PlaybackClock; attach: (node: HTMLElement | null) => (() => void) | undefined; onReady: () => void; onError: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const calls = useRef({ onReady, onError });
  calls.current = { onReady, onError };
  // Before the monitor styles its layers, or a GIF on top keeps the black ground that hides what is under it.
  useLayoutEffect(() => attach(canvas.current), [attach]);
  useEffect(() => {
    let closed = false;
    let stop = () => {};
    void (async () => {
      const file = await (await fetch(src)).blob();
      const player = await openGif(file);
      const still = player ? null : await createImageBitmap(file);
      if (closed) return void player?.close();
      let busy = false;
      let again = false;
      const paint = async () => {
        again = busy;
        if (busy) return;
        busy = true;
        try {
          do {
            again = false;
            const picture = still ?? (await player!.at(Math.floor((clock.getTime() - start) * fps + 1e-3), fps));
            const node = canvas.current;
            if (closed || !node) return;
            const [width, height] = 'displayWidth' in picture ? [picture.displayWidth, picture.displayHeight] : [picture.width, picture.height];
            if (node.width !== width || node.height !== height) Object.assign(node, { width, height });
            const context = node.getContext('2d')!;
            context.clearRect(0, 0, width, height);
            context.drawImage(picture, 0, 0);
          } while (again);
        } catch {
          if (!closed) calls.current.onError();
        } finally {
          busy = false;
        }
      };
      const unsubscribe = clock.subscribeTime(() => void paint());
      stop = () => {
        unsubscribe();
        player?.close();
      };
      await paint();
      if (!closed) calls.current.onReady();
    })().catch(() => closed || calls.current.onError());
    return () => {
      closed = true;
      stop();
    };
  }, [src, start, fps, clock]);
  return <canvas ref={canvas} />;
}
