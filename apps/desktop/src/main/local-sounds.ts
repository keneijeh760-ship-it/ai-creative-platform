import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type SoundEffect, soundFileName } from '@acp/media-local';

/**
 * Copies a sound out of the app to the data folder and gives its path. FFmpeg cannot read inside the packed app, and
 * the app folder may move with an update, which would leave the clips of a project without their file.
 */
export async function keepSound(sound: SoundEffect, from: string, to: string): Promise<string> {
  const target = join(to, soundFileName(sound));
  const data = await readFile(join(from, `${sound.id}.wav`));
  const kept = await stat(target).catch(() => null);
  // A changed file would no longer match the projects that use it, so one that is there stays as it is.
  if (!kept?.size) {
    await mkdir(to, { recursive: true });
    await writeFile(target, data);
  }
  return target;
}
