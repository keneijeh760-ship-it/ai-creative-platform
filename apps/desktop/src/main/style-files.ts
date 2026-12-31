import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeAtomic } from './local-media';
import type { StyleFiles } from './local-style';

/** The kit as a small file, with the logo and the fonts next to it, where the exporter can read them. */
export function styleFiles(folder: string): StyleFiles {
  const kit = join(folder, 'my-style.json');
  return {
    read: () =>
      readFile(kit, 'utf8').catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      }),
    async write(data) {
      await mkdir(folder, { recursive: true });
      await writeAtomic(kit, data);
    },
    setAside: () => rename(kit, join(folder, `my-style.damaged-${Date.now()}.json`)),
    async writeFile(key, data) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, key), data, { flag: 'wx' });
    },
    readFile: async (key) => new Uint8Array(await readFile(join(folder, key))),
    pathOf: (key) => join(folder, key),
  };
}
