import { copyProject } from '../../../desktop/src/main/local-project-copy';
import type { LocalContentAsset, LocalProjectContentStore } from '../../../desktop/src/main/local-project-content';
import type { LocalProjectStore } from '../../../desktop/src/main/local-projects';
import { LocalStyleStore, type StyleFiles } from '../../../desktop/src/main/local-style';
import type { ProjectToolsApi } from '../../../../packages/ui/src/project/types';
import { readValue, writeValue } from './database';
import type { Exporter } from './exports';
import type { MediaStore } from './media-store';
import { projectFs } from './project-fs';

const FOLDER = '/style';
const KIT = `${FOLDER}/my-style.json`;

const styleFiles: StyleFiles = {
  read: () =>
    projectFs.readFile(KIT, 'utf8').catch((error: { code?: string }) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    }),
  write: (data) => projectFs.writeFile(KIT, data, 'utf8'),
  setAside: () => projectFs.rename(KIT, `${FOLDER}/my-style.damaged-${Date.now()}.json`),
  writeFile: (key, data) => writeValue('files', `${FOLDER}/${key}`, data),
  pathOf: (key) => key,
  async readFile(key) {
    const data = await readValue<Uint8Array<ArrayBuffer>>('files', `${FOLDER}/${key}`);
    if (!data) throw new Error('That file is no longer in this browser. Choose it again.');
    return data;
  },
};

/** The same rules as in the Windows app, with everything kept in this browser. */
export function createProjectTools({ projects, contents, media, exporter, locked }: {
  projects: LocalProjectStore;
  contents: LocalProjectContentStore;
  media: MediaStore;
  exporter: Exporter;
  locked: <T>(projectId: string, work: () => Promise<T>) => Promise<T>;
}): ProjectToolsApi {
  const style = new LocalStyleStore(styleFiles);
  return {
    copy: (projectId) => locked(projectId, () => copyProject(projectId, { projects, contents, media, createId: () => crypto.randomUUID() })),
    versions: (projectId) => locked(projectId, () => contents.versions(projectId)),
    saveVersion: (projectId, name) => locked(projectId, () => contents.saveVersion(projectId, name)),
    removeVersion: (projectId, versionId) => locked(projectId, () => contents.removeVersion(projectId, versionId)),
    restoreVersion: (projectId, versionId) => locked(projectId, () => contents.restoreVersion(projectId, versionId)),
    async saveFrame(projectId, composition, request) {
      const { name } = await projects.get(projectId);
      const { assets } = await locked(projectId, () => contents.open(projectId));
      return { saved: await exporter.saveFrame(name, composition, await media.list(projectId, assets), request) };
    },
    style: () => style.get(),
    changeStyle: (change) => style.change(change),
    logo: async () => (await style.logo())?.data ?? null,
    font: (id) => style.font(id),
    async placeLogo(projectId, corner) {
      const logo = await style.logo();
      if (!logo) throw new Error('Choose a logo first.');
      const asset = await media.adoptSound(projectId, new File([logo.data], logoName(logo)));
      const { id, kind, fileName, mimeType, sha256, durationSeconds, width, height } = asset;
      const known: LocalContentAsset = { id, kind, fileName, mimeType, sha256, durationSeconds, width, height };
      return locked(projectId, async () => {
        await contents.recordImportedAssets(projectId, [known]);
        return contents.placeLogo(projectId, id, corner);
      });
    },
  };
}

/** The ending follows the picture itself, because that is how the media list knows what a file is. */
function logoName({ fileName, key }: { fileName: string; key: string }): string {
  return `${fileName.replace(/\.[^.]+$/, '') || 'Logo'}.${key.split('.').at(-1)!}`;
}
