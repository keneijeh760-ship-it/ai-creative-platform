import { useCallback, useEffect, useRef, useState } from 'react';

/** Plays one file at a time. Asking for the one that plays stops it. */
export function useListen(): { playing: string | null; loading: boolean; failed: boolean; listen: (id: string, load: () => Promise<Blob>) => void } {
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const end = useCallback(() => {
    const audio = player.current;
    player.current = null;
    if (!audio) return;
    audio.onended = null;
    audio.pause();
    if (audio.src) URL.revokeObjectURL(audio.src);
  }, []);
  useEffect(() => end, [end]);

  const listen = useCallback(
    (id: string, load: () => Promise<Blob>) => {
      end();
      setFailed(false);
      setLoading(false);
      if (playing === id) return setPlaying(null);
      const audio = new Audio();
      player.current = audio;
      // Something else may have been chosen while this one loaded.
      const current = () => player.current === audio;
      const stop = () => {
        if (!current()) return;
        end();
        setPlaying(null);
        setLoading(false);
      };
      audio.onended = stop;
      setPlaying(id);
      setLoading(true);
      load()
        .then(async (file) => {
          if (!current()) return;
          audio.src = URL.createObjectURL(file);
          await audio.play();
          if (current()) setLoading(false);
        })
        .catch(() => {
          if (!current()) return;
          stop();
          setFailed(true);
        });
    },
    [end, playing],
  );
  return { playing, loading, failed, listen };
}
