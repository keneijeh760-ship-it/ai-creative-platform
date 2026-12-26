import { useCallback, useEffect, useRef, useState } from 'react';

export const AUTO_SEND_SECONDS = 3;

/** Counts down before spoken text is sent, so a phrase that was misheard can still be stopped. */
export function useAutoSend(send: () => void) {
  const [left, setLeft] = useState<number | null>(null);
  const latest = useRef(send);
  latest.current = send;
  useEffect(() => {
    if (left === null) return;
    const timer = setTimeout(() => {
      if (left > 1) return setLeft(left - 1);
      setLeft(null);
      latest.current();
    }, 1000);
    return () => clearTimeout(timer);
  }, [left]);
  return {
    left,
    begin: useCallback(() => setLeft(AUTO_SEND_SECONDS), []),
    stop: useCallback(() => setLeft(null), []),
  };
}
