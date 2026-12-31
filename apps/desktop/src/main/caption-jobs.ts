import { randomUUID } from 'node:crypto';
import { clipSpeed, type ClipView, rationalToSeconds, type TrackView } from '@acp/contracts';
import { isFiller, retimePart, SOUND_EFFECTS, soundFileName, speechStatus, toClipCaptions, TranscriberMissingError, type TranscriptWord } from '@acp/media-local';
import type { CaptionJobInput, CaptionJobView, SpokenFile } from '@acp/ui';
import { userFacingError } from './ipc-validation';
import type { LocalMediaStore } from './local-media';
import type { LocalContentAsset, LocalProjectContent, LocalProjectContentStore } from './local-project-content';

const MAX_CLIPS = 200;
const MAX_ATTEMPTS = 5;

interface Job {
  view: CaptionJobView;
  controller: AbortController;
}

interface Options {
  media: Pick<LocalMediaStore, 'getTranscript'> & Partial<Pick<LocalMediaStore, 'readTranscript'>>;
  content: Pick<LocalProjectContentStore, 'open' | 'setCaptions'>;
  isReady?: () => Promise<{ ready: boolean }>;
}

/** Captions belong to clips with a picture, because that is where they are drawn. */
function spokenClips(content: LocalProjectContent, clipIds: string[] | null): { clip: ClipView; track: TrackView }[] {
  const videos = new Set(content.assets.filter((asset) => asset.kind === 'VIDEO').map((asset) => asset.id));
  return content.composition.tracks
    .filter((track) => track.kind === 'VIDEO')
    .flatMap((track) => track.clips.map((clip) => ({ clip, track })))
    .filter(({ clip, track }) => videos.has(clip.assetId) && (clipIds ? clipIds.includes(clip.id) : !track.muted));
}

/** Media in which someone may speak. The sounds of the app are none. */
const canSpeak = (asset: LocalContentAsset) => asset.kind !== 'IMAGE' && !SOUND_EFFECTS.some((sound) => soundFileName(sound) === asset.fileName);

/** Writes speech down for the captions and the words of a project. One run at a time. */
export class CaptionJobs {
  private job: Job | null = null;

  constructor(private readonly options: Options) {}

  async start(projectId: string, input: CaptionJobInput): Promise<CaptionJobView> {
    return this.launch((job) => this.run(job, projectId, input));
  }

  /** Listens to these files and keeps their words. The timeline does not change. */
  async listen(projectId: string, assetIds: string[]): Promise<CaptionJobView> {
    return this.launch(async (job) => {
      const { assets } = await this.options.content.open(projectId);
      const files = assets.filter((asset) => canSpeak(asset) && assetIds.includes(asset.id));
      if (files.length === 0) throw new Error('There is no video or sound to listen to.');
      await this.hear(job, projectId, files);
    });
  }

  /** The words of every file that was listened to before. */
  async words(projectId: string): Promise<SpokenFile[]> {
    const { assets } = await this.options.content.open(projectId);
    return Promise.all(assets.filter(canSpeak).map(async (asset) => ({ assetId: asset.id, words: await this.options.media.readTranscript!(projectId, asset.id) })));
  }

  private launch(work: (job: Job) => Promise<void>): CaptionJobView {
    if (this.job?.view.status === 'RUNNING') throw new Error('Speech is already being written down. Wait for it, or cancel first.');
    const job: Job = {
      view: { id: randomUUID(), status: 'RUNNING', progress: 0, fileName: null, captions: 0, clips: 0, error: null },
      controller: new AbortController(),
    };
    this.job = job;
    void work(job).then(
      () => Object.assign(job.view, { status: 'SUCCEEDED', progress: 100, fileName: null }),
      (error: unknown) => {
        const cancelled = job.controller.signal.aborted;
        Object.assign(job.view, { status: cancelled ? 'CANCELLED' : 'FAILED', fileName: null, error: cancelled ? null : userFacingError(error).message });
      },
    );
    return { ...job.view };
  }

  get(id: string): CaptionJobView | null {
    return this.job?.view.id === id ? { ...this.job.view } : null;
  }

  cancel(id: string): void {
    if (this.job?.view.id === id) this.job.controller.abort();
  }

  private async hear({ view, controller: { signal } }: Job, projectId: string, files: LocalContentAsset[]): Promise<Map<string, TranscriptWord[]>> {
    if (!(await (this.options.isReady ?? speechStatus)()).ready) throw new TranscriberMissingError();
    const total = files.reduce((sum, file) => sum + (file.durationSeconds ?? 1), 0) || 1;
    const words = new Map<string, TranscriptWord[]>();
    let heard = 0;
    for (const file of files) {
      view.fileName = file.fileName;
      const length = file.durationSeconds ?? 1;
      const onProgress = (fraction: number): void => {
        view.progress = Math.max(view.progress, Math.min(99, ((heard + length * fraction) / total) * 100));
      };
      words.set(file.id, await this.options.media.getTranscript(projectId, file.id, { signal, onProgress }));
      heard += length;
      onProgress(0);
    }
    return words;
  }

  private async run(job: Job, projectId: string, input: CaptionJobInput): Promise<void> {
    const { view, controller: { signal } } = job;
    if (!(await (this.options.isReady ?? speechStatus)()).ready) throw new TranscriberMissingError();
    const before = await this.options.content.open(projectId);
    const found = spokenClips(before, input.clipIds);
    if (found.length === 0) throw new Error('There are no video clips to listen to.');
    const open = found.filter(({ track }) => !track.locked);
    if (open.length === 0) throw new Error('The track is locked. Unlock it to add captions.');
    if (open.length > MAX_CLIPS) throw new Error(`Captions can be made for ${MAX_CLIPS} clips at a time. Select a clip and make them one by one.`);

    const wanted = new Set(open.map(({ clip }) => clip.assetId));
    const words = await this.hear(job, projectId, before.assets.filter((asset) => wanted.has(asset.id)));

    // The user can go on editing while the files are read, so the captions are timed to the clips as they are now.
    for (let attempt = 1; ; attempt += 1) {
      const current = await this.options.content.open(projectId);
      const clips = spokenClips(current, input.clipIds).flatMap(({ clip, track }) => {
        // Nobody wants to read "um".
        const spoken = words.get(clip.assetId)?.filter((word) => !isFiller(word.text));
        if (track.locked || !spoken) return [];
        const speed = clipSpeed(clip);
        if (speed === 0) return [];
        const cues = toClipCaptions(spoken, { inPointSeconds: rationalToSeconds(clip.inPoint), durationSeconds: rationalToSeconds(clip.duration) * speed }).map(
          (cue) => retimePart(cue, 1 / speed),
        );
        return cues.length > 0 ? [{ clipId: clip.id, captions: { preset: input.preset, cues } }] : [];
      });
      signal.throwIfAborted();
      if (clips.length === 0) return;
      try {
        await this.options.content.setCaptions(projectId, { baseRevision: current.revision, clips });
      } catch (error) {
        if (attempt < MAX_ATTEMPTS && (await this.options.content.open(projectId)).revision !== current.revision) continue;
        throw error;
      }
      view.clips = clips.length;
      view.captions = clips.reduce((sum, { captions }) => sum + captions.cues.length, 0);
      return;
    }
  }
}
