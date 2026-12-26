import { type SoundEffect, soundFileName } from '../../media-local/src/sound-effects';
import { SOUND_FILES } from './soundFiles.js';

/**
 * Each sound is a small script that loads when it is needed. Download managers take over requests for audio files and
 * leave the page with an empty answer, so the files are never fetched by their own name.
 */
export async function loadSound(sound: SoundEffect): Promise<File> {
  const load = SOUND_FILES[`../../media-local/sounds/${sound.id}.wav`];
  if (!load) throw new Error('That sound is not in this version.');
  const data = (await load()).split(',')[1]!;
  return new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], soundFileName(sound), { type: 'audio/wav' });
}
