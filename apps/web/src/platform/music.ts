import { musicFileName, musicOf, type MusicTrack } from '../../../../packages/media-local/src/music';
import { MUSIC_FILES } from './musicFiles.js';

export async function loadTrack(track: MusicTrack): Promise<File> {
  const response = await fetch(MUSIC_FILES[`../../../../packages/media-local/music/${track.id}.mp3`] ?? '');
  const data = response.ok ? await response.blob() : null;
  // Download managers take over some requests and leave the page with an empty answer.
  if (!data?.size) throw new Error('That track could not be loaded.');
  return new File([data], musicFileName(track), { type: 'audio/mpeg' });
}

export async function loadMusic(id: string): Promise<Blob> {
  const track = musicOf(`music:${id}`);
  if (!track) throw new Error('That track is not in this version.');
  return loadTrack(track);
}

