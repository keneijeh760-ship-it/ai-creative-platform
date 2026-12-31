import { useEffect, useRef, useState } from 'react';
import { SOUND_EFFECTS, type SoundEffect } from '../../../media-local/src/sound-effects';
import { Icon } from '../components/icons';
import { Spinner } from '../components/primitives';
import { Button } from '../components/primitives';
import { loadSound } from '../sounds';
import type { Voiceover } from '../voice/useVoiceover';

const GROUPS = [...new Set(SOUND_EFFECTS.map((sound) => sound.group))];

/** The sounds that come with the app. Choosing one plays it; the plus puts it at the playhead. */
export function SoundShelf({ onAdd, voiceover }: { onAdd: (sound: SoundEffect) => Promise<void>; voiceover: Voiceover | null }) {
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  useEffect(
    () => () => {
      player.current?.pause();
      player.current = null;
    },
    [],
  );

  const listen = (sound: SoundEffect) => {
    player.current?.pause();
    player.current = null;
    if (playing === sound.id) return setPlaying(null);
    const audio = new Audio();
    player.current = audio;
    const stop = () => {
      URL.revokeObjectURL(audio.src);
      setPlaying((current) => (current === sound.id ? null : current));
    };
    audio.onended = stop;
    setPlaying(sound.id);
    loadSound(sound)
      .then((file) => {
        // Another sound was chosen while this one loaded.
        if (player.current !== audio) return;
        audio.src = URL.createObjectURL(file);
        return audio.play();
      })
      .catch(stop);
  };
  const add = async (sound: SoundEffect) => {
    setAdding(sound.id);
    try {
      await onAdd(sound);
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="ed-media-scroll ed-sounds">
      {voiceover ? (
        <section className="ed-record" aria-label="Your voice">
          <h3>Your voice</h3>
          <p className="ed-hint">Record from the playhead while the video plays without sound.</p>
          <Button variant="secondary" disabled={voiceover.state !== 'idle'} onClick={voiceover.start}>
            <Icon name="mic" size={14} />
            Record voiceover
          </Button>
          {voiceover.error && voiceover.state === 'idle' ? (
            <p className="ed-hint" role="alert">
              {voiceover.error}
            </p>
          ) : null}
        </section>
      ) : null}
      <p className="ed-hint">Select a sound to hear it. Add it to put it at the playhead.</p>
      {GROUPS.map((group) => (
        <section key={group} aria-label={group}>
          <h3>{group}</h3>
          <ul>
            {SOUND_EFFECTS.filter((sound) => sound.group === group).map((sound) => (
              <li key={sound.id}>
                <button
                  type="button"
                  className="ed-sound"
                  aria-pressed={playing === sound.id}
                  aria-label={`Play ${sound.label}`}
                  onClick={() => listen(sound)}
                >
                  <Icon name={playing === sound.id ? 'stop' : 'play'} size={12} />
                  <span>{sound.label}</span>
                  <span className="ed-sound-time">{sound.seconds.toFixed(1)}s</span>
                </button>
                <button
                  type="button"
                  className="ed-sound-add"
                  aria-label={`Add ${sound.label} at the playhead`}
                  data-tip="Add at the playhead"
                  disabled={adding !== null}
                  onClick={() => void add(sound)}
                >
                  {adding === sound.id ? <Spinner label="Adding" /> : <Icon name="plus" size={14} />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
