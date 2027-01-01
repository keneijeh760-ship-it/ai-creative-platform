import type { CompositionView } from '@acp/contracts';
import type { LocalMediaAsset, LocalRenderJobView } from '../../../../packages/ui/src/platform';
import { backgroundFile } from '../../../../packages/media-local/src/crop';
import { cutoutOf } from '../../../../packages/media-local/src/cutout';
import { type ExportOptions, exportExtension, forExport } from '../../../../packages/media-local/src/export-options';
import { filesToListenTo } from '../../../../packages/media-local/src/volume-shape';
import { CANCELLED, runTask } from '../engine/client';
import { ownFonts } from '../../../../packages/media-local/src/text-fonts';
import { ownFontFile } from '../../../../packages/ui/src/captionFonts';
import { planRender } from '../engine/render-plan';
import type { FrameRequest } from '../../../../packages/ui/src/project/types';
import { STUCK } from '../engine/stall';
import { openFolder, readStored, removeStored } from '../engine/storage';
import { exportName, saveFile } from './files';
import type { MediaStore } from './media-store';

const FOLDER = 'exports';
/** The second is for a second try, because the browser can still hold the file of the first. */
const fileNames = (id: string) => [id, `${id}-again`] as const;
const discard = async (id: string) => {
  for (const name of fileNames(id)) await removeStored(FOLDER, name).catch(() => undefined);
};
const STALE_MS = 24 * 60 * 60 * 1000;

interface Job {
  view: LocalRenderJobView;
  controller: AbortController;
  file: File | null;
  name: string;
  options: ExportOptions;
}

/** Export jobs, one at a time. Results wait in private storage until they are saved or replaced by the next export. */
export class Exporter {
  private readonly jobs = new Map<string, Job>();

  constructor(private readonly media: MediaStore) {
    window.addEventListener('beforeunload', (event) => {
      if ([...this.jobs.values()].some((job) => job.view.status === 'RUNNING')) event.preventDefault();
    });
    void this.removeStale().catch(() => undefined);
  }

  async start(projectName: string, composition: CompositionView, assets: LocalMediaAsset[], options: ExportOptions): Promise<LocalRenderJobView> {
    if ([...this.jobs.values()].some((job) => job.view.status === 'RUNNING')) throw new Error('Another export is still running. Wait for it, or cancel it first.');
    await this.discardFinished();
    const id = crypto.randomUUID();
    const job: Job = {
      view: { id, status: 'RUNNING', progress: 0, previewUrl: null, error: null },
      controller: new AbortController(),
      file: null,
      name: exportName(projectName, exportExtension(options)),
      options,
    };
    this.jobs.set(id, job);
    void this.run(job, forExport(composition, options), assets).then(
      () => Object.assign(job.view, { status: 'SUCCEEDED', progress: 100 }),
      async (error: unknown) => {
        await discard(id);
        const cancelled = error instanceof Error && error.message === CANCELLED;
        Object.assign(job.view, {
          status: cancelled ? 'CANCELLED' : 'FAILED',
          error: cancelled ? null : error instanceof Error ? error.message : 'The export failed.',
        });
      },
    );
    return { ...job.view };
  }

  get(id: string): LocalRenderJobView | null {
    const job = this.jobs.get(id);
    return job ? { ...job.view } : null;
  }

  cancel(id: string): void {
    this.jobs.get(id)?.controller.abort();
  }

  async save(id: string): Promise<boolean> {
    const job = this.jobs.get(id);
    if (!job?.file) throw new Error('That export is no longer available. Export the video again.');
    return job.options.kind === 'SOUND' ? saveFile(job.file, job.name, { description: 'M4A sound', accept: { 'audio/mp4': ['.m4a'] } }) : saveFile(job.file, job.name);
  }

  /** The picture of one moment, drawn by the same steps as the export. */
  async saveFrame(projectName: string, composition: CompositionView, assets: LocalMediaAsset[], { seconds, format }: FrameRequest): Promise<boolean> {
    const { plan, files } = await this.prepare(composition, assets);
    const frame = Math.max(0, Math.min(plan.totalFrames - 1, Math.floor(seconds * plan.fps + 0.001)));
    const picture = await runTask({ type: 'still', plan, files, frame, format });
    const name = exportName(projectName, format);
    const type: { description: string; accept: Record<string, string[]> } = format === 'jpg' ? { description: 'JPG picture', accept: { 'image/jpeg': ['.jpg'] } } : { description: 'PNG picture', accept: { 'image/png': ['.png'] } };
    return saveFile(new File([picture], name, { type: picture.type }), name, type);
  }

  /** What a worker needs to draw the timeline. Refuses when a file is missing. */
  private async prepare(composition: CompositionView, assets: LocalMediaAsset[]) {
    const used = new Set(composition.tracks.flatMap((track) => track.clips.flatMap((clip) => [clip.assetId, clip.effects?.audio?.cleanAssetId ?? [], cutoutOf(clip.effects)?.maskAssetId ?? [], backgroundFile(clip.effects) ?? []].flat())));
    if (used.size === 0) throw new Error('The timeline has no clips to export.');
    const offline = [...used].filter((id) => assets.find((asset) => asset.id === id)?.bindingStatus !== 'available');
    if (offline.length > 0) {
      const names = offline.map((id) => assets.find((asset) => asset.id === id)?.fileName ?? 'a file that is not in this project');
      throw new Error(`Media is offline: ${names.join(', ')}. Locate it, or remove its clips.`);
    }
    const files: Record<string, { file: File; kind: LocalMediaAsset['kind'] }> = {};
    const pauses = new Map<string, Awaited<ReturnType<MediaStore['pauses']>>>();
    for (const id of filesToListenTo(composition.tracks)) pauses.set(id, await this.media.pauses(id));
    const plan = planRender(composition, assets, pauses);
    const silent = new Set<string>();
    for (const id of used) {
      const { file, kind, hasAudio } = await this.media.fileFor(id);
      files[id] = { file, kind };
      if (!hasAudio) silent.add(id);
    }
    plan.sounds = plan.sounds.filter((sound) => !silent.has(sound.assetId));
    const own = ownFonts().filter((font) => plan.fonts.includes(font.family));
    plan.ownFonts = await Promise.all(own.map(async (font) => ({ font, data: await ownFontFile(font.id) })));
    return { plan, files };
  }

  private async run(job: Job, composition: CompositionView, assets: LocalMediaAsset[]): Promise<void> {
    const { plan, files } = await this.prepare(composition, assets);
    if (job.options.kind === 'SOUND' && plan.sounds.length === 0) throw new Error('There is no sound in this timeline to export.');
    const { signal } = job.controller;
    const [first, second] = fileNames(job.view.id);
    const renderTo = async (name: string) => {
      await runTask(
        { type: 'render', plan, files, options: job.options, target: { folder: FOLDER, name } },
        { signal, onProgress: (percent) => (job.view.progress = Math.min(99, percent)) },
      );
      return readStored(FOLDER, name);
    };
    const stored = await renderTo(first).catch((error: unknown) => {
      if (!(error instanceof Error && error.message.startsWith(STUCK))) throw error;
      // A new worker has new decoders and encoders.
      console.warn(`${error.message} Trying once more.`);
      job.view.progress = 0;
      return renderTo(second);
    });
    if (!stored) throw new Error('The browser removed the finished export. Free some disk space and try again.');
    job.file = new File([stored], job.name, { type: job.options.kind === 'SOUND' ? 'audio/mp4' : 'video/mp4' });
    job.view.previewUrl = URL.createObjectURL(job.file);
  }

  private async discardFinished(): Promise<void> {
    for (const [id, job] of this.jobs) {
      if (job.view.previewUrl) URL.revokeObjectURL(job.view.previewUrl);
      this.jobs.delete(id);
      await discard(id);
    }
  }

  /** Left by an earlier visit. Another tab may be exporting now, so recent files stay. */
  private async removeStale(): Promise<void> {
    const folder = await openFolder(FOLDER);
    for await (const [name, handle] of folder.entries()) {
      if (handle.kind !== 'file') continue;
      const file = await (handle as FileSystemFileHandle).getFile();
      if (Date.now() - file.lastModified > STALE_MS) await removeStored(FOLDER, name).catch(() => undefined);
    }
  }
}
