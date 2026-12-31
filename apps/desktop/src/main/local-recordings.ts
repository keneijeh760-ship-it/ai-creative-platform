import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isRecordingWav } from '@acp/media-local';

export interface RecordingInput {
  name: string;
  data: Uint8Array;
}

/** The window may name a recording, but never choose where it goes or send anything that is not sound. */
export function parseRecording(value: unknown): RecordingInput {
  const { name, data } = (value ?? {}) as Record<string, unknown>;
  if (typeof name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._()-]{0,79}$/u.test(name) || /[ .]$/.test(name)) throw new Error('That recording has no usable name.');
  if (!(data instanceof Uint8Array) || !isRecordingWav(data)) throw new Error('The recording is damaged or too long. Record it again.');
  return { name, data };
}

/** Writes a recording to its own file. One that is there already is never replaced: clips may use it. */
export async function keepRecording({ name, data }: RecordingInput, folder: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  for (let copy = 1; copy < 1000; copy++) {
    const path = join(folder, `${name}${copy === 1 ? '' : ` (${copy})`}.wav`);
    try {
      await writeFile(path, data, { flag: 'wx' });
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  throw new Error('There are too many recordings with that name.');
}
