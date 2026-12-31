import { useEffect, useRef, useState } from 'react';
import { IconButton } from '../editor/controls';

export interface PrompterSettings {
  text: string;
  /** Lines in ten seconds. */
  speed: number;
  /** Pixels. */
  size: number;
}

/**
 * Words to read out, moving up by themselves. They are only drawn over the view: the recording is made from the camera
 * itself, so they can never be in it.
 */
export function Teleprompter({ settings: { text, speed, size }, running, takeId }: { settings: PrompterSettings; running: boolean; takeId: string | null }) {
  const [on, setOn] = useState(running);
  const [round, setRound] = useState(0);
  const words = useRef<HTMLParagraphElement>(null);
  const at = useRef(0);
  // It starts, waits and goes back to the first line with the recording.
  useEffect(() => setOn(running), [running]);
  useEffect(() => {
    at.current = 0;
    if (words.current) words.current.style.transform = 'translateY(0)';
  }, [takeId, round, text]);
  useEffect(() => {
    if (!on) return;
    let last = performance.now();
    let request = requestAnimationFrame(function move(now) {
      const end = words.current!.offsetHeight;
      at.current = Math.min(end, at.current + (Math.min(250, now - last) / 10_000) * speed * size * 1.4);
      last = now;
      words.current!.style.transform = `translateY(${-at.current}px)`;
      request = requestAnimationFrame(move);
    });
    return () => cancelAnimationFrame(request);
  }, [on, speed, size]);
  return (
    <div className="rec-prompter" role="group" aria-label="Your words">
      <div className="rec-prompter-text" tabIndex={0} aria-label="Words to read">
        <p ref={words} style={{ fontSize: size }} data-testid="prompter-words">
          {text}
        </p>
      </div>
      <div className="rec-prompter-tools">
        <IconButton icon={on ? 'pause' : 'play'} label={on ? 'Pause the words' : 'Move the words'} onClick={() => setOn((now) => !now)} />
        <IconButton icon="reset" label="Back to the first line" onClick={() => setRound((n) => n + 1)} />
      </div>
    </div>
  );
}
