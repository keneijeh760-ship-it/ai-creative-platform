import type { ClipEffects } from '@acp/contracts';
import { bringSounds } from '../../../desktop/src/main/local-batch-sounds';
import { LocalProjectContentStore } from '../../../desktop/src/main/local-project-content';
import { LocalProjectStore } from '../../../desktop/src/main/local-projects';
import { parseExportOptions } from '../../../../packages/media-local/src/export-options';
import { soundEffect } from '../../../../packages/media-local/src/sound-effects';
import { stickerOf } from '../../../../packages/media-local/src/stickers';
import type { PlatformAdapter } from '../../../../packages/ui/src/platform';
import { musicOf } from '../../../../packages/media-local/src/music';
import { loadSound } from '../../../../packages/ui/src/sounds';
import { loadMusic, loadTrack } from './music';
import { loadSticker } from '../../../../packages/ui/src/stickers';
import { Exporter } from './exports';
import { exportName, saveFile } from './files';
import { MediaStore } from './media-store';
import { SmallCopies } from './small-copies';
import { RulePlanner } from './planner';
import { createProjectTools } from './project-tools';
import { projectFs } from './project-fs';
import { Cutouts } from './cutouts';
import { Recordings } from './recordings';

const ROOT = '/projects';

/**
 * The shared UI's host for browsers. Projects run on the desktop store, timeline rules and undo journal, over a file
 * system kept in this browser. The only thing fetched here is a sound effect, from the site itself.
 */
export function createWebPlatform(onProblem: (message: string) => void): PlatformAdapter {
  const projects = new LocalProjectStore(ROOT, projectFs);
  const contents = new LocalProjectContentStore(projects, ROOT, projectFs);
  const media = new MediaStore();
  const exporter = new Exporter(media);
  const copies = new SmallCopies(media);
  const planner = new RulePlanner(media);
  const runs = new Map<string, AbortController>();

  /** The store queues work inside one tab. The lock does the same across tabs that have the project open. */
  const locked = <T>(projectId: string, work: () => Promise<T>): Promise<T> =>
    navigator.locks.request(`project:${projectId}`, work) as Promise<T>;
  type EditName = {
    [K in keyof LocalProjectContentStore]: LocalProjectContentStore[K] extends (projectId: unknown, payload: unknown) => Promise<infer R>
      ? null extends R
        ? never
        : R extends { composition: unknown }
          ? K
          : never
      : never;
  }[keyof LocalProjectContentStore];
  const edit = (name: EditName) => (projectId: string, payload: unknown) => locked(projectId, () => contents[name](projectId, payload));
  const open = (projectId: string) => locked(projectId, () => contents.open(projectId));
  const record = (projectId: string, asset: Parameters<typeof contentAsset>[0]) =>
    locked(projectId, () => contents.recordImportedAssets(projectId, [contentAsset(asset)]));

  const recording = new Recordings(async (projectId, file) => {
    const asset = await media.adoptRecording(projectId, file);
    await locked(projectId, () => contents.recordImportedAssets(projectId, [contentAsset(asset)]));
    return asset;
  });
  recording.usedNames = async (projectId) => (await open(projectId)).assets.map((asset) => asset.fileName);

  const cutouts = new Cutouts(
    async (projectId, assetId) => {
      const asset = (await media.list(projectId, (await open(projectId)).assets)).find((item) => item.id === assetId);
      if (!asset) throw new Error('That media is not in this project.');
      return { file: (await media.fileFor(assetId)).file, asset };
    },
    async (projectId, file) => {
      const asset = await media.adoptRecording(projectId, file);
      await record(projectId, asset);
      return asset;
    },
  );

  const addSound = async (projectId: string, soundId: string) => {
    const sound = soundEffect(soundId);
    const sticker = stickerOf(soundId);
    const music = musicOf(soundId);
    if (!sound && !sticker && !music) throw new Error('That sound or sticker is not in this version.');
    const file = await (music ? loadTrack(music) : sticker ? loadSticker(sticker) : loadSound(sound!)).catch(() => {
      throw new Error('That file could not be loaded. Check the connection and try again.');
    });
    const asset = await media.adoptSound(projectId, file);
    await locked(projectId, () => contents.recordImportedAssets(projectId, [contentAsset(asset)]));
    return asset;
  };

  return {
    kind: 'web',
    // There is no server. Sign-in and cloud projects stay hidden while this is empty.
    apiBaseUrl: '',
    appVersion: '0.1.0',
    persistsSession: false,
    getRefreshToken: () => Promise.resolve(null),
    setRefreshToken: () => Promise.resolve(),
    clearRefreshToken: () => Promise.resolve(),
    saveFile: () => Promise.reject(new Error('Cloud files are not available in the browser version.')),

    listLocalProjects: () => projects.list(),
    async createLocalProject(name, format) {
      const project = await projects.create(name);
      if (format) await locked(project.projectId, () => contents.startWithFormat(project.projectId, format));
      return project;
    },
    projectTools: createProjectTools({ projects, contents, media, exporter, locked }),
    renameLocalProject: (projectId, name) => locked(projectId, () => projects.updateName(projectId, name)),
    getLocalProject: (projectId) => projects.get(projectId),
    deleteLocalProject: (projectId) =>
      locked(projectId, async () => {
        // The project goes first: media without a project is only wasted space, the reverse would be lost work.
        await projectFs.rm(`${ROOT}/${projectId}`, { recursive: true });
        const gone = await media.list(projectId, []);
        await media.deleteProject(projectId);
        await copies.forget(gone);
        await recording.deleteProject(projectId);
      }),
    getLocalProjectContent: open,
    getLocalProjectHistory: (projectId) => locked(projectId, () => contents.history(projectId)),
    checkpointLocalProject: (projectId) => locked(projectId, () => contents.checkpoint(projectId)),

    addLocalClip: (projectId, payload) => locked(projectId, () => contents.addClip(projectId, payload)),
    moveLocalClip: edit('moveClip'),
    trimLocalClip: edit('trimClip'),
    splitLocalClip: edit('splitClip'),
    removeLocalClip: edit('removeClip'),
    addLocalTrack: edit('addTrack'),
    renameLocalTrack: edit('renameTrack'),
    reorderLocalTracks: edit('reorderTracks'),
    removeLocalTrack: edit('removeTrack'),
    linkLocalClips: edit('linkClips'),
    unlinkLocalClips: edit('unlinkClips'),
    setLocalClipEffects: edit('setClipEffects') as (projectId: string, payload: { clipId: string; effects: ClipEffects | null }) => ReturnType<typeof open>,
    setLocalTrackState: edit('setTrackState'),
    setLocalFrame: edit('setFrame'),
    setLocalVisuals: edit('setVisuals'),
    applyLocalEditBatch: async (projectId, payload) => {
      const batch = await bringSounds(payload, { open: () => open(projectId), addSound: (soundId) => addSound(projectId, soundId) });
      return locked(projectId, () => contents.applyBatch(projectId, batch));
    },
    // No `speech`: this version has no speech recognition, so captions can be corrected here but not made.
    recording,
    cutouts,
    captions: {
      set: edit('setCaptions'),
      saveSrt: async (projectId, text) => {
        const name = exportName((await projects.get(projectId)).name, 'srt');
        const saved = await saveFile(new File([text], name, { type: 'application/x-subrip' }), name, { description: 'SubRip captions', accept: { 'application/x-subrip': ['.srt'] } });
        return { saved };
      },
    },
    repairLocalLinks: (projectId) => locked(projectId, () => contents.repairLinks(projectId)),
    undoLocalEdit: (projectId) => locked(projectId, () => contents.undo(projectId)),
    redoLocalEdit: (projectId) => locked(projectId, () => contents.redo(projectId)),

    listLocalMedia: async (projectId) => media.list(projectId, (await open(projectId)).assets),
    async importLocalProjectMedia(projectId) {
      // Asks the browser not to clear this site's data when the disk runs low.
      void navigator.storage.persist?.().catch(() => false);
      const { added, problem } = await media.import(projectId);
      if (added.length > 0) await locked(projectId, () => contents.recordImportedAssets(projectId, added.map(contentAsset)));
      if (problem) onProblem(problem);
      return added;
    },
    addLocalSound: addSound,
    musicLicences: './music-licences.txt',
    loadMusic,
    async addLocalRecording(projectId, { name, data }) {
      const asset = await media.adoptRecording(projectId, new File([data], `${name}.wav`, { type: 'audio/wav' }));
      await locked(projectId, () => contents.recordImportedAssets(projectId, [contentAsset(asset)]));
      return asset;
    },
    async relinkLocalProjectMedia(projectId, assetId) {
      const asset = (await open(projectId)).assets.find((item) => item.id === assetId);
      if (!asset) throw new Error('That media is not in this project.');
      const result = await media.relink(projectId, asset);
      if (result.status === 'relinked') await record(projectId, result.asset);
      return result;
    },
    async confirmLocalProjectRelink(projectId, assetId, confirmed) {
      const asset = await media.confirmRelink(projectId, assetId, confirmed);
      if (asset) await record(projectId, asset);
      return asset;
    },
    indexLocalMedia: (_projectId, assetId) => media.index(assetId),
    getLocalMediaIndex: (assetId) => media.existingIndex(assetId),
    getLocalWaveform: (_projectId, assetId) => media.waveform(assetId),
    async cleanLocalSound(projectId, assetId, settings) {
      const asset = await media.cleanSound(projectId, assetId, settings);
      await locked(projectId, () => contents.recordImportedAssets(projectId, [contentAsset(asset)]));
      return asset;
    },
    async retimeLocalMedia(projectId, input) {
      const asset = await media.retime(projectId, input);
      await locked(projectId, () => contents.recordImportedAssets(projectId, [contentAsset(asset)]));
      return asset;
    },
    matchLocalSound: (_projectId, assetId, otherId, near) => media.matchSound(assetId, otherId, near),
    findLocalPauses: (_projectId, assetId) => media.pauses(assetId),
    measureLocalSound: (_projectId, parts) => media.measureSound(parts),
    smoothCopies: async (projectId, on) => copies.state(on ? await media.list(projectId, (await open(projectId)).assets) : null),
    findLocalBeats: (_projectId, assetId) => media.beats(assetId),

    async renderLocalComposition(projectId, _revision, composition, options) {
      const { name } = await projects.get(projectId);
      return exporter.start(name, composition, await media.list(projectId, (await open(projectId)).assets), parseExportOptions(options));
    },
    getLocalRenderJob: (jobId) => Promise.resolve(exporter.get(jobId)),
    cancelLocalRender: (jobId) => Promise.resolve(exporter.cancel(jobId)),
    exportLocalRender: async (jobId) => ({ saved: await exporter.save(jobId), path: null }),

    getLocalDirectorStatus: () =>
      Promise.resolve({ mode: 'mock', modelKey: 'local-deterministic-mock', credentialsConfigured: false, fallbackToMock: true }),
    async runLocalEditAgent(projectId, instruction, range) {
      runs.get(projectId)?.abort();
      const controller = new AbortController();
      runs.set(projectId, controller);
      try {
        const content = await open(projectId);
        const assets = await media.list(projectId, content.assets);
        const proposal = await planner.propose({ instruction, range, content, assets, signal: controller.signal });
        if (controller.signal.aborted) throw new Error('Edit request cancelled');
        return proposal;
      } finally {
        if (runs.get(projectId) === controller) runs.delete(projectId);
      }
    },
    cancelLocalEditAgent: (projectId) => Promise.resolve(runs.get(projectId)?.abort()),
  };
}

function contentAsset({ id, kind, fileName, mimeType, sha256, durationSeconds, width, height }: {
  id: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  fileName: string;
  mimeType: string;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}) {
  return { id, kind, fileName, mimeType, sha256, durationSeconds, width, height };
}
