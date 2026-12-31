import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { musicFileName, type MusicTrack, type SoundEffect, soundFileName, type Sticker, stickerFileName } from '@acp/media-local';

/** `from` is the folder of the app that holds the file. */
export const keepSound = (sound: SoundEffect, from: string, to: string) => keepShipped(join(from, `${sound.id}.wav`), join(to, soundFileName(sound)));
export const keepSticker = (sticker: Sticker, from: string, to: string) => keepShipped(join(from, `${sticker.id}.png`), join(to, stickerFileName(sticker)));

export const keepMusic = (track: MusicTrack, from: string, to: string) => keepShipped(join(from, `${track.id}.mp3`), join(to, musicFileName(track)));

/**
 * Copies a file out of the app to the data folder and gives its path. FFmpeg cannot read inside the packed app, and
 * the app folder may move with an update, which would leave the clips of a project without their file.
 */
async function keepShipped(from: string, target: string): Promise<string> {
  const data = await readFile(from);
  const kept = await stat(target).catch(() => null);
  // A changed file would no longer match the projects that use it, so one that is there stays as it is.
  if (!kept?.size) {
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, data);
  }
  return target;
}
