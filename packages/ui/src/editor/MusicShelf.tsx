import { useState } from 'react';
import { MUSIC, MUSIC_MOODS, type MusicTrack } from '../../../media-local/src/music';
import { Icon } from '../components/icons';
import { Spinner } from '../components/primitives';
import { useSession } from '../session';
import { useListen } from './useListen';

const length = (seconds: number) => `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`;

export function findMusic(mood: string, search: string): MusicTrack[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return MUSIC.filter((track) => (!mood || track.mood === mood) && words.every((word) => `${track.label} ${track.by} ${track.mood}`.toLowerCase().includes(word)));
}

/** The music that comes with the app. Choosing a track plays it; the plus puts it at the playhead. */
export function MusicShelf({ onAdd }: { onAdd: (track: MusicTrack) => Promise<void> }) {
  const { platform } = useSession();
  const [mood, setMood] = useState('');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const { playing, loading, failed, listen } = useListen();
  const found = findMusic(mood, search);
  const add = async (track: MusicTrack) => {
    // It would play over the video from here on.
    if (playing === track.id) listen(track.id, () => Promise.reject(new Error()));
    setAdding(track.id);
    try {
      await onAdd(track);
    } finally {
      setAdding(null);
    }
  };
  return (
    <div className="ed-media-scroll ed-sounds ed-music">
      <label className="ed-search">
        <Icon name="search" size={14} />
        <input type="search" name="music-search" autoComplete="off" spellCheck={false} aria-label="Search music" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <span className="ed-choice ed-voices" role="group" aria-label="Mood">
        {['', ...MUSIC_MOODS].map((name) => (
          <button key={name} type="button" aria-pressed={mood === name} onClick={() => setMood(name)}>
            {name || 'All'}
          </button>
        ))}
      </span>
      <p className="ed-hint" role={failed ? 'alert' : undefined}>
        {failed ? 'That track could not be loaded. Check the connection and try again.' : 'Select a track to hear it. Add it to put it at the playhead; it ends with your video. Free to use, also in videos that earn money.'}
      </p>
      {found.length === 0 ? <p className="ed-hint">No music matches that.</p> : null}
      <ul aria-label="Music">
        {found.map((track) => (
          <li key={track.id}>
            <button type="button" className="ed-sound" aria-pressed={playing === track.id} aria-label={`Play ${track.label} by ${track.by}, ${track.mood}, ${length(track.seconds)}`} onClick={() => listen(track.id, () => platform.loadMusic!(track.id))}>
              {playing === track.id && loading ? <Spinner label="Loading" /> : <Icon name={playing === track.id ? 'stop' : 'play'} size={12} />}
              <span className="ed-music-name">
                <span>{track.label}</span>
                <small>{track.by}</small>
              </span>
              <span className="ed-sound-time">{length(track.seconds)}</span>
            </button>
            <button type="button" className="ed-sound-add" aria-label={`Add ${track.label} at the playhead`} data-tip="Add at the playhead" disabled={adding !== null} onClick={() => void add(track)}>
              {adding === track.id ? <Spinner label="Adding" /> : <Icon name="plus" size={14} />}
            </button>
          </li>
        ))}
      </ul>
      {platform.musicLicences ? (
        <p className="ed-hint">
          <a href={platform.musicLicences} target="_blank" rel="noopener">
            Who made this music
          </a>
        </p>
      ) : null}
    </div>
  );
}
