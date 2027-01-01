import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import {
  identitiesMatch,
  identityIsConfident,
  inspectMediaFile,
  statMediaFile,
  type LocalMediaIdentity,
  type LocalMediaInspection,
} from './local-media-binding';
import { dialog, type BrowserWindow } from 'electron';
import { DEFAULT_MODELS, ResultCache } from '@acp/agent-runtime';
import {
  buildMediaIndex,
  type AiSdkDirectorOptions,
  AiSdkVisionDirector,
  type CachedAnswer,
  compileComposition,
  DEFAULT_EXPORT,
  exportExtension,
  type ExportOptions,
  forExport,
  compileLocalPreview,
  ensureProxy,
  proxyExists,
  proxyFile,
  extractWaveform,
  gatewayCredentialsConfigured,
  readMediaIndex,
  runDirector,
  type LocalEditProposal,
  type MediaIndex,
  type ProjectMediaMap,
  backgroundFile,
  cutoutOf,
  type Beats,
  detectSilence,
  findBeats,
  transcribe,
  type TranscriptWord,
  type WaveformPeaks,
  copyName,
  type Loudness,
  filesToListenTo,
  listenTo,
  matchSounds,
  measureSound,
  probeMedia,
  quietLevel,
  type SilenceRange,
  type SoundPart,
  type SoundSettings,
  type SplitFile,
  retimedName,
  writeCleanSound,
  writeRetimedCopy,
  type WatchedVideo,
  pictureSheet,
  watchVideo,
} from '@acp/media-local';
import type { CompositionView } from '@acp/contracts';
import type { FrameRequest, RetimeInput } from '@acp/ui';
import { userFacingError } from './ipc-validation';
import { coveredFiles, timelineSummary, toTimelineEditActions } from './local-media-director';
import type { LocalContentAsset, LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import type {
  LocalDirectorStatus,
  LocalEditProposalView,
  LocalMediaAsset,
  LocalMediaIndexView,
  LocalRenderJobView,
  LocalWaveformView,
} from '../shared/bridge';

/** Everything after `LocalMediaAsset` stays in the main process. */
type DeviceMediaBinding = LocalMediaAsset & {
  absolutePath: string;
  /** Modification time when the file was last hashed and probed. Absent in older manifests. */
  mtimeMs?: number;
  hasAudio?: boolean;
  audioChannels?: number | null;
};

const EDIT_CANCELLED = 'Edit request cancelled';
/** Part of the render cache key. Raise it when the renderer changes what it produces. */
const RENDERER_VERSION = 5;
const MAX_FINISHED_RENDERS = 5;
const MAX_PROPOSALS = 20;
const STALE_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_WAVEFORM_JOBS = 2;
/** Videos this small play smoothly without a copy. */
const PROXY_MIN_EDGE = 960;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FRAME_FILE = /^frame-\d+\.jpg$/;
const MEDIA_KINDS = ['VIDEO', 'AUDIO', 'IMAGE'];

function publicAsset(asset: DeviceMediaBinding): LocalMediaAsset {
  const { absolutePath: _path, mtimeMs: _mtime, hasAudio: _hasAudio, audioChannels: _channels, ...view } = asset;
  return view;
}

function isBinding(value: unknown): value is DeviceMediaBinding {
  if (!value || typeof value !== 'object') return false;
  const { id, absolutePath, fileName, kind } = value as Record<string, unknown>;
  return typeof id === 'string' && UUID.test(id) && typeof absolutePath === 'string' && typeof fileName === 'string' && MEDIA_KINDS.includes(kind as string);
}

/** Stands in for a lost binding, so the clips that use it can be relinked. */
function missingBinding(projectId: string, asset: LocalContentAsset): DeviceMediaBinding {
  return {
    ...asset,
    projectId,
    locality: 'LOCAL_ONLY',
    bindingStatus: 'missing',
    absolutePath: '',
    sizeBytes: 0,
    frameRate: null,
    codec: null,
    previewUrl: `acplocal://media/${asset.id}`,
    probedAt: new Date().toISOString(),
    indexStatus: 'idle',
    indexError: null,
  };
}

function samePath(a: string, b: string): boolean {
  if (!a || !b) return false;
  const [left, right] = [resolve(a), resolve(b)];
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

/** A project name as a file name every desktop file system accepts. */
export function exportFileName(name: string, extension = 'mp4'): string {
  const cleaned = [...name]
    .map((char) => (char < ' ' || '<>:"/\\|?*'.includes(char) ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .replace(/[. ]+$/, '');
  return `${!cleaned || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(cleaned) ? 'composition' : cleaned}.${extension}`;
}

export async function writeAtomic(path: string, data: string): Promise<void> {
  const partial = `${path}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(partial, data, 'utf8');
    await fs.rename(partial, path);
  } catch (error) {
    await fs.rm(partial, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Copies next to the target first, so a full disk never leaves a broken file under the chosen name. */
async function copyAtomic(from: string, to: string): Promise<void> {
  const partial = join(dirname(to), `.${randomUUID()}.partial`);
  try {
    await fs.copyFile(from, partial);
    await fs.rename(partial, to);
  } catch (error) {
    await fs.rm(partial, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Settles as soon as the signal aborts. The work itself may be shared with another caller, so it is left alone. */
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((done, fail) => {
    const onAbort = () => fail(new Error(EDIT_CANCELLED));
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    void work.then(done, fail).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function toIndexView(index: MediaIndex): LocalMediaIndexView {
  const portableIndex = {
    version: 1 as const,
    assetId: index.assetId,
    durationSeconds: index.durationSeconds,
    width: index.width,
    height: index.height,
    frameRate: index.frameRate,
    codec: index.codec,
    silenceRanges: index.silenceRanges,
    keepRanges: index.keepRanges,
    frames: index.frames.map((frame) => ({
      timeSeconds: frame.timeSeconds,
      frameKey: `frame/${index.assetId}/${encodeURIComponent(basename(frame.absolutePath))}`,
    })),
    indexedAt: index.indexedAt,
    isMockTranscript: index.isMockTranscript,
  };
  return {
    version: 1,
    assetId: index.assetId,
    durationSeconds: index.durationSeconds,
    silenceRanges: index.silenceRanges,
    keepRanges: index.keepRanges,
    frameCount: index.frames.length,
    framePreviewUrls: index.frames.map((f) => `acplocal://frame/${index.assetId}/${encodeURIComponent(basename(f.absolutePath))}`),
    indexedAt: index.indexedAt,
    isMockTranscript: index.isMockTranscript,
    portableIndex,
  };
}

export type LocalRelinkResult =
  | { status: 'canceled' }
  | { status: 'relinked'; asset: LocalMediaAsset }
  | { status: 'needs_confirmation'; fileName: string; reason: string };

/** Read-only view of a project owned by the other local stores. */
export interface LocalMediaProjectContext {
  content(projectId: string): Promise<LocalProjectContent>;
  name(projectId: string): Promise<string>;
}

interface RenderJob {
  view: LocalRenderJobView;
  /** Settles when the job is over, however it ended. */
  over: Promise<void>;
  projectId: string;
  outputPath: string;
  controller: AbortController;
}

interface TranscriptRun {
  words: Promise<TranscriptWord[]>;
  controller: AbortController;
  listeners: Set<(fraction: number) => void>;
  /** How many callers want the words. Listening stops when the last of them gives up. */
  waiting: number;
}

export class LocalMediaStore {
  private projectContext: LocalMediaProjectContext | null = null;
  private directorOptions: AiSdkDirectorOptions = {};
  private licence: { wantsAi(): boolean; problem(): string | null } | null = null;
  private readonly answers = new ResultCache<CachedAnswer>();
  private readonly byProject = new Map<string, DeviceMediaBinding[]>();
  private readonly byId = new Map<string, DeviceMediaBinding>();
  private readonly loading = new Map<string, Promise<DeviceMediaBinding[]>>();
  private readonly refreshing = new Map<string, Promise<void>>();
  private readonly saves = new Map<string, Promise<void>>();
  private readonly savedManifests = new Map<string, string>();
  private readonly proposals = new Map<string, { projectId: string; proposal: LocalEditProposal; previewPath: string | null }>();
  private readonly renderJobs = new Map<string, RenderJob>();
  private readonly pendingRelinks = new Map<string, string>(); // `${projectId}:${assetId}` → absolute path
  private readonly editRuns = new Map<string, AbortController>();
  private readonly indexing = new Map<string, { run: Promise<MediaIndex>; controller: AbortController }>();
  private readonly transcripts = new Map<string, TranscriptRun>();
  private transcriptQueue: Promise<unknown> = Promise.resolve();
  private readonly waveforms = new Map<string, Promise<WaveformPeaks | null>>();
  private readonly waveformQueue: Array<() => void> = [];
  private readonly cleaning = new Map<string, Promise<void>>();
  private waveformJobs = 0;
  private proxyQueue: Promise<void> = Promise.resolve();
  /** Small copies that are still to be made, and those that could not be. */
  private readonly copiesWanted = new Set<string>();
  private readonly copiesFailed = new Set<string>();
  private copying: AbortController | null = null;
  /** Every running piece of FFmpeg or model work, so quitting can stop all of it. */
  private readonly work = new Set<AbortController>();
  private closed = false;

  constructor(
    private readonly rootDir: string,
    private readonly cacheDir: string,
    private readonly directorConfig: {
      mode: 'mock' | 'vision';
      modelKey: string;
      strongModelKey?: string;
      fallbackToMock: boolean;
    } = { mode: 'mock', modelKey: 'local-deterministic-mock', fallbackToMock: true },
  ) {}

  /** One budget for the assistant and the agents. Wired once in main.ts. */
  setDirectorOptions(options: AiSdkDirectorOptions, licence: { wantsAi(): boolean; problem(): string | null } | null = null): void {
    this.directorOptions = options;
    this.licence = licence;
  }

  private directorMode(): 'mock' | 'vision' {
    return this.licence?.wantsAi() ? 'vision' : this.directorConfig.mode;
  }

  private modelReady(): boolean {
    return this.directorOptions.model?.client.configured() ?? gatewayCredentialsConfigured();
  }

  /** Gives the director the real timeline and names exported files. Wired once in main.ts. */
  setProjectContext(context: LocalMediaProjectContext): void {
    this.projectContext = context;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    await fs.mkdir(this.cacheDir, { recursive: true });
    await this.removeInterruptedRenders();
    void this.removeStaleRenders();
  }

  /** Synchronous, because the app is about to exit. Stops exports, edit requests, indexing and waveforms. */
  shutdown(): void {
    this.closed = true;
    for (const controller of this.work) controller.abort();
  }

  directorStatus(): LocalDirectorStatus {
    const { modelKey, fallbackToMock } = this.directorConfig;
    const problem = this.licence?.problem() ?? null;
    return { mode: this.directorMode(), modelKey, credentialsConfigured: this.modelReady(), fallbackToMock, ...(problem === null ? {} : { problem }) };
  }

  get(id: string): DeviceMediaBinding | undefined {
    return this.byId.get(id);
  }

  getFramePath(assetId: string, fileName: string): string | undefined {
    if (!UUID.test(assetId) || !FRAME_FILE.test(fileName)) return undefined;
    return join(this.cacheDir, assetId, 'frames', fileName);
  }

  getPreviewPath(proposalId: string): string | null {
    const job = this.renderJobs.get(proposalId);
    return this.proposals.get(proposalId)?.previewPath ?? (job?.view.status === 'SUCCEEDED' ? job.outputPath : null);
  }

  async list(projectId: string): Promise<LocalMediaAsset[]> {
    const assets = await this.bindings(projectId);
    for (const asset of [...assets]) await this.refreshBinding(asset);
    await this.saveProject(projectId);
    return assets.map(publicAsset);
  }

  private bindings(projectId: string): Promise<DeviceMediaBinding[]> {
    const loaded = this.byProject.get(projectId);
    if (loaded) return Promise.resolve(loaded);
    let pending = this.loading.get(projectId);
    if (!pending) {
      // Shared by concurrent callers: two separate lists for one project would overwrite each other.
      pending = this.loadProject(projectId).finally(() => this.loading.delete(projectId));
      this.loading.set(projectId, pending);
    }
    return pending;
  }

  private async binding(projectId: string, assetId: string): Promise<DeviceMediaBinding> {
    const asset = (await this.bindings(projectId)).find((item) => item.id === assetId);
    if (!asset) throw new Error('Local media binding not found');
    return asset;
  }

  async importWithDialog(projectId: string, parent: BrowserWindow | null): Promise<LocalMediaAsset[]> {
    const options = {
      title: 'Import local media (stays on device)',
      properties: ['openFile', 'multiSelections'] as Array<'openFile' | 'multiSelections'>,
      filters: [
        { name: 'Media', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'mp3', 'wav', 'aac', 'm4a', 'flac', 'png', 'jpg', 'jpeg', 'webp', 'gif'] },
        { name: 'All files', extensions: ['*'] },
      ],
    };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || result.filePaths.length === 0) return [];
    return this.importPaths(projectId, result.filePaths);
  }

  /** Keeps every file that works. Throws only when none did. `name` is for a file of the app with a name of its own. */
  async importPaths(projectId: string, paths: string[], name?: string): Promise<LocalMediaAsset[]> {
    const existing = await this.bindings(projectId);
    const added = new Set<DeviceMediaBinding>();
    const failures: string[] = [];
    for (const absolutePath of paths) {
      const fileName = basename(absolutePath);
      const inspection = await inspectMediaFile(absolutePath);
      const { identity, probe } = inspection;
      if (inspection.status !== 'available' || !identity || !probe) {
        failures.push(`${fileName}: ${inspection.reason ?? 'The file could not be read.'}`);
        continue;
      }
      const duplicate = existing.find((asset) => samePath(asset.absolutePath, absolutePath));
      if (duplicate) {
        await this.adoptFile(duplicate, inspection);
        added.add(duplicate);
        continue;
      }
      const id = randomUUID();
      const asset: DeviceMediaBinding = {
        id,
        projectId,
        locality: 'LOCAL_ONLY',
        fileName: name ?? fileName,
        bindingStatus: 'available',
        absolutePath,
        mtimeMs: inspection.mtimeMs,
        mimeType: probe.mimeType,
        kind: probe.kind,
        sizeBytes: identity.sizeBytes,
        sha256: identity.sha256,
        width: probe.width,
        height: probe.height,
        durationSeconds: probe.durationSeconds,
        frameRate: probe.frameRate,
        codec: probe.codec,
        hasAudio: probe.hasAudio,
        audioChannels: probe.audioChannels,
        previewUrl: `acplocal://media/${id}`,
        probedAt: new Date().toISOString(),
        indexStatus: 'idle',
        indexError: null,
      };
      existing.push(asset);
      this.byId.set(id, asset);
      added.add(asset);
    }
    await this.saveProject(projectId);
    if (failures.length > 0) {
      if (added.size === 0) throw new Error(failures.length === 1 ? failures[0] : `None of the files could be imported. ${failures.join(' ')}`);
      const count = failures.length === 1 ? '1 file was not imported' : `${failures.length} files were not imported`;
      this.warn(count, failures.join('\n'));
    }
    return [...added].map(publicAsset);
  }

  /** For problems that must not fail the call they happened in. Does not wait for the person to close it. */
  protected warn(message: string, detail: string): void {
    void dialog?.showMessageBox({ type: 'warning', title: 'ClipAide', message, detail, buttons: ['OK'] }).catch(() => undefined);
  }

  async relinkWithDialog(projectId: string, assetId: string, parent: BrowserWindow | null): Promise<LocalMediaAsset | null> {
    const asset = await this.binding(projectId, assetId);
    const replacement = await this.pickReplacement(asset, parent);
    if (!replacement) return null;
    const { inspection, identity } = await this.inspectReplacement(asset, replacement);
    if (asset.sha256 && identity.sha256 !== asset.sha256) throw new Error('Selected file does not match the original media');
    await this.applyRelink(projectId, asset, replacement, inspection);
    return publicAsset(asset);
  }

  async relinkLocalProjectWithDialog(projectId: string, assetId: string, parent: BrowserWindow | null): Promise<LocalRelinkResult> {
    const asset = await this.binding(projectId, assetId);
    const replacement = await this.pickReplacement(asset, parent);
    return replacement ? this.evaluateLocalRelink(projectId, asset, replacement, false) : { status: 'canceled' };
  }

  async confirmLocalProjectRelink(projectId: string, assetId: string, confirmed: boolean): Promise<LocalMediaAsset | null> {
    const key = `${projectId}:${assetId}`;
    const absolutePath = this.pendingRelinks.get(key);
    this.pendingRelinks.delete(key);
    if (!confirmed || !absolutePath) return null;
    const asset = await this.binding(projectId, assetId);
    const { inspection } = await this.inspectReplacement(asset, absolutePath);
    await this.applyRelink(projectId, asset, absolutePath, inspection);
    return publicAsset(asset);
  }

  async relinkLocalProjectFromPath(projectId: string, assetId: string, absolutePath: string, confirmed = false): Promise<LocalRelinkResult> {
    return this.evaluateLocalRelink(projectId, await this.binding(projectId, assetId), absolutePath, confirmed);
  }

  private async pickReplacement(asset: DeviceMediaBinding, parent: BrowserWindow | null): Promise<string | null> {
    const options = { title: `Locate ${asset.fileName}`, properties: ['openFile'] as Array<'openFile'> };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    return result.canceled ? null : (result.filePaths[0] ?? null);
  }

  private async inspectReplacement(
    asset: DeviceMediaBinding,
    absolutePath: string,
  ): Promise<{ inspection: LocalMediaInspection; identity: LocalMediaIdentity }> {
    const inspection = await inspectMediaFile(absolutePath);
    const { identity } = inspection;
    if (inspection.status !== 'available' || !identity) throw new Error(inspection.reason ?? 'The selected file could not be used as a replacement.');
    if (identity.kind !== asset.kind) throw new Error('Selected file does not match the original media kind');
    return { inspection, identity };
  }

  private async evaluateLocalRelink(
    projectId: string,
    asset: DeviceMediaBinding,
    absolutePath: string,
    confirmed: boolean,
  ): Promise<LocalRelinkResult> {
    const { inspection, identity } = await this.inspectReplacement(asset, absolutePath);
    const expected: LocalMediaIdentity = {
      kind: asset.kind,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      durationSeconds: asset.durationSeconds,
      width: asset.width,
      height: asset.height,
    };
    if (identitiesMatch(expected, identity) || confirmed) {
      await this.applyRelink(projectId, asset, absolutePath, inspection);
      return { status: 'relinked', asset: publicAsset(asset) };
    }
    this.pendingRelinks.set(`${projectId}:${asset.id}`, absolutePath);
    return {
      status: 'needs_confirmation',
      fileName: basename(absolutePath),
      reason: identityIsConfident(expected, identity)
        ? 'The selected file looks similar but its content hash does not match the original media.'
        : 'The selected file could not be confirmed as the original media.',
    };
  }

  private async applyRelink(projectId: string, asset: DeviceMediaBinding, absolutePath: string, inspection: LocalMediaInspection): Promise<void> {
    asset.absolutePath = absolutePath;
    asset.fileName = basename(absolutePath);
    await this.adoptFile(asset, inspection);
    this.byId.set(asset.id, asset);
    await this.saveProject(projectId);
  }

  /** Records what was just measured. Different content drops the index, which described the old file. */
  private async adoptFile(asset: DeviceMediaBinding, { identity, probe, mtimeMs }: LocalMediaInspection): Promise<void> {
    if (!identity || !probe) return;
    const changed = asset.sha256 !== '' && asset.sha256 !== identity.sha256;
    Object.assign(asset, {
      bindingStatus: 'available',
      mtimeMs,
      mimeType: probe.mimeType,
      sizeBytes: identity.sizeBytes,
      sha256: identity.sha256,
      durationSeconds: probe.durationSeconds,
      width: probe.width,
      height: probe.height,
      frameRate: probe.frameRate,
      codec: probe.codec,
      hasAudio: probe.hasAudio,
      audioChannels: probe.audioChannels,
      probedAt: new Date().toISOString(),
    } satisfies Partial<DeviceMediaBinding>);
    if (!changed) return;
    const running = this.indexing.get(asset.id);
    running?.controller.abort();
    await running?.run.catch(() => undefined);
    await fs.rm(join(this.cacheDir, asset.id), { recursive: true, force: true });
    asset.indexStatus = 'idle';
    asset.indexError = null;
  }

  private refreshBinding(asset: DeviceMediaBinding): Promise<void> {
    let pending = this.refreshing.get(asset.id);
    if (!pending) {
      pending = this.checkBinding(asset).finally(() => this.refreshing.delete(asset.id));
      this.refreshing.set(asset.id, pending);
    }
    return pending;
  }

  /** Hashing and probing happen only when the size or the modification time differ from the last inspection. */
  private async checkBinding(asset: DeviceMediaBinding): Promise<void> {
    const { absolutePath } = asset;
    const file = await statMediaFile(absolutePath);
    if (file.status !== 'available') {
      asset.bindingStatus = file.status;
      return;
    }
    if (asset.mtimeMs === file.mtimeMs && asset.sizeBytes === file.sizeBytes) {
      asset.bindingStatus = 'available';
      return;
    }
    const inspection = await inspectMediaFile(absolutePath);
    // Relinked while the old file was being read.
    if (asset.absolutePath !== absolutePath) return;
    if (inspection.status !== 'available') {
      if (!inspection.toolMissing) asset.bindingStatus = inspection.status;
    } else if (inspection.identity?.kind !== asset.kind) {
      asset.bindingStatus = 'unsupported';
    } else {
      await this.adoptFile(asset, inspection);
    }
  }

  private startWork(): AbortController {
    const controller = new AbortController();
    if (this.closed) controller.abort();
    this.work.add(controller);
    return controller;
  }

  /** Resolves when the frames are ready. */
  async indexAsset(projectId: string, localAssetId: string): Promise<LocalMediaIndexView> {
    const asset = (await this.bindings(projectId)).find((item) => item.id === localAssetId);
    if (!asset) throw new Error('Local media not found');
    return toIndexView(await this.ensureIndex(projectId, asset));
  }

  private ensureIndex(projectId: string, asset: DeviceMediaBinding): Promise<MediaIndex> {
    const running = this.indexing.get(asset.id);
    if (running) return running.run;
    const controller = this.startWork();
    const run = this.createIndex(projectId, asset, controller.signal).finally(() => {
      this.work.delete(controller);
      this.indexing.delete(asset.id);
    });
    this.indexing.set(asset.id, { run, controller });
    return run;
  }

  private async createIndex(projectId: string, asset: DeviceMediaBinding, signal: AbortSignal): Promise<MediaIndex> {
    const existing = await readMediaIndex(this.cacheDir, asset.id);
    if (existing) {
      asset.indexStatus = 'ready';
      return existing;
    }
    asset.indexStatus = 'indexing';
    asset.indexError = null;
    try {
      const index = await buildMediaIndex({ assetId: asset.id, absolutePath: asset.absolutePath, cacheDir: this.cacheDir, thumbFps: 1, signal });
      asset.indexStatus = 'ready';
      return index;
    } catch (error) {
      const failure = userFacingError(error);
      asset.indexStatus = signal.aborted ? 'idle' : 'error';
      asset.indexError = signal.aborted ? null : failure.message;
      throw failure;
    } finally {
      await this.saveProject(projectId);
    }
  }

  /**
   * Small copies of large videos, for a preview that plays smoothly. Asking with `on` starts to make those that are
   * missing, one at a time; without it, that stops. The export always reads the original.
   */
  async smoothCopies(projectId: string, on: boolean): Promise<{ ready: string[]; waiting: number }> {
    if (!on) {
      this.copiesWanted.clear();
      this.copying?.abort();
      return { ready: [], waiting: 0 };
    }
    const ready: string[] = [];
    let waiting = 0;
    for (const asset of await this.bindings(projectId)) {
      if (asset.kind !== 'VIDEO' || asset.bindingStatus !== 'available' || Math.max(asset.width ?? 0, asset.height ?? 0) <= PROXY_MIN_EDGE) continue;
      if (await proxyExists(this.cacheDir, asset.id)) ready.push(asset.id);
      else if (!this.copiesFailed.has(asset.sha256)) {
        waiting++;
        this.queueCopy(asset);
      }
    }
    return { ready, waiting };
  }

  private queueCopy({ id, absolutePath, sha256 }: DeviceMediaBinding): void {
    if (this.copiesWanted.has(id)) return;
    this.copiesWanted.add(id);
    this.proxyQueue = this.proxyQueue.then(async () => {
      if (this.closed || !this.copiesWanted.has(id) || this.byId.get(id)?.absolutePath !== absolutePath) return void this.copiesWanted.delete(id);
      const controller = this.startWork();
      this.copying = controller;
      try {
        await ensureProxy({ absolutePath, cacheDir: this.cacheDir, assetId: id, signal: controller.signal });
      } catch {
        // The original is played instead.
        if (!controller.signal.aborted) this.copiesFailed.add(sha256);
      } finally {
        this.copying = null;
        this.work.delete(controller);
        this.copiesWanted.delete(id);
      }
    });
  }

  getCopyPath(assetId: string): string | null {
    return UUID.test(assetId) && this.byId.get(assetId)?.bindingStatus === 'available' ? proxyFile(this.cacheDir, assetId) : null;
  }

  async getIndexView(localAssetId: string): Promise<LocalMediaIndexView | null> {
    if (!UUID.test(localAssetId)) return null;
    const index = await readMediaIndex(this.cacheDir, localAssetId);
    return index ? toIndexView(index) : null;
  }

  /** For work that reads the file itself. Stays in the main process, because it has the real path. */
  async sourceOf(projectId: string, assetId: string): Promise<Pick<DeviceMediaBinding, 'absolutePath' | 'fileName' | 'kind' | 'frameRate' | 'durationSeconds'>> {
    const asset = await this.binding(projectId, assetId);
    await this.refreshBinding(asset);
    if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
    return asset;
  }

  async getWaveform(projectId: string, assetId: string): Promise<LocalWaveformView | null> {
    const asset = await this.binding(projectId, assetId);
    if (asset.kind === 'IMAGE' || asset.hasAudio === false) return null;
    await this.refreshBinding(asset);
    if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
    const key = asset.sha256;
    let pending = this.waveforms.get(key);
    if (!pending) {
      pending = this.readOrExtractWaveform(key, asset.absolutePath).finally(() => this.waveforms.delete(key));
      this.waveforms.set(key, pending);
    }
    const waveform = await pending;
    return waveform && { assetId, ...waveform };
  }

  async findBeats(projectId: string, assetId: string): Promise<Beats | null> {
    const asset = await this.binding(projectId, assetId);
    if (asset.kind === 'IMAGE' || asset.hasAudio === false) return null;
    await this.refreshBinding(asset);
    if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
    const controller = new AbortController();
    if (this.closed) controller.abort();
    this.work.add(controller);
    try {
      return await findBeats(asset.absolutePath, { signal: controller.signal });
    } finally {
      this.work.delete(controller);
    }
  }

  /** A better copy of the sound, as media of its own. Asking again gives the same copy. */
  async cleanSound(projectId: string, assetId: string, settings: SoundSettings, folder: string, split?: SplitFile): Promise<LocalMediaAsset> {
    const asset = await this.binding(projectId, assetId);
    await this.refreshBinding(asset);
    if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
    const target = join(folder, asset.sha256.slice(0, 16), copyName(asset.fileName, settings));
    let pending = this.cleaning.get(target);
    if (!pending) {
      pending = (async () => {
        const kept = await fs.stat(target).catch(() => null);
        if (kept?.size) return;
        await fs.mkdir(dirname(target), { recursive: true });
        const controller = new AbortController();
        if (this.closed) controller.abort();
        this.work.add(controller);
        try {
          await writeCleanSound(asset.absolutePath, target, { signal: controller.signal, settings, split });
        } finally {
          this.work.delete(controller);
        }
      })().finally(() => this.cleaning.delete(target));
      this.cleaning.set(target, pending);
    }
    await pending;
    return (await this.importPaths(projectId, [target]))[0]!;
  }

  /** A piece of a file along a speed curve, or backwards, as media of its own. Asking again gives the same copy. */
  async retime(projectId: string, { assetId, soundAssetId, retiming, frameRate }: RetimeInput, folder: string): Promise<LocalMediaAsset> {
    const [asset, sound] = await Promise.all([assetId, soundAssetId ?? assetId].map((id) => this.binding(projectId, id)));
    for (const item of [asset!, sound!]) {
      await this.refreshBinding(item);
      if (item.bindingStatus !== 'available') throw new Error(`Media is offline: ${item.fileName}`);
    }
    if (asset!.kind === 'IMAGE') throw new Error('A picture has no speed.');
    const key = createHash('sha256').update(JSON.stringify([retiming, frameRate, sound!.sha256])).digest('hex').slice(0, 12);
    const target = join(folder, asset!.sha256.slice(0, 16), key, retimedName(asset!.fileName, retiming, asset!.kind === 'AUDIO' ? 'wav' : 'mp4'));
    let pending = this.cleaning.get(target);
    if (!pending) {
      pending = (async () => {
        if ((await fs.stat(target).catch(() => null))?.size) return;
        await fs.mkdir(dirname(target), { recursive: true });
        const controller = this.startWork();
        try {
          await writeRetimedCopy(asset!.absolutePath, target, retiming, { rate: frameRate, signal: controller.signal, ...(soundAssetId ? { soundFrom: sound!.absolutePath } : {}) });
        } finally {
          this.work.delete(controller);
        }
      })().finally(() => this.cleaning.delete(target));
      this.cleaning.set(target, pending);
    }
    await pending;
    return (await this.importPaths(projectId, [target]))[0]!;
  }

  /** The quiet moments in the sound of a file. The preview asks for the same ones, so both get quieter at the same time. */
  async findPauses(projectId: string, assetId: string): Promise<SilenceRange[]> {
    const waveform = await this.getWaveform(projectId, assetId);
    if (!waveform) return [];
    const asset = await this.binding(projectId, assetId);
    const file = join(this.cacheDir, 'pauses', `${asset.sha256}.json`);
    try {
      const cached = JSON.parse(await fs.readFile(file, 'utf8')) as SilenceRange[];
      if (Array.isArray(cached) && cached.every((pause) => Number.isFinite(pause.startSeconds) && Number.isFinite(pause.endSeconds))) return cached;
    } catch {
      // Not cached yet, or damaged: listen again.
    }
    const controller = this.startWork();
    try {
      const peak = waveform.peaks.reduce((most, value) => Math.max(most, value), 0);
      const pauses = await detectSilence(asset.absolutePath, quietLevel(peak), 0.4, { signal: controller.signal, durationSeconds: waveform.durationSeconds });
      await fs.mkdir(dirname(file), { recursive: true });
      await writeAtomic(file, JSON.stringify(pauses));
      return pauses;
    } finally {
      this.work.delete(controller);
    }
  }

  /** Where the sound of one file starts in that of another. Null when they did not hear the same. */
  async matchSound(projectId: string, assetId: string, otherId: string, near: number): Promise<number | null> {
    const controller = this.startWork();
    const { signal } = controller;
    try {
      const heard: Int16Array[] = [];
      for (const id of [assetId, otherId]) {
        const asset = await this.binding(projectId, id);
        await this.refreshBinding(asset);
        if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
        if (asset.kind === 'IMAGE' || asset.hasAudio === false) return null;
        heard.push(await listenTo(asset.absolutePath, { signal }));
      }
      // Lets everything else the app does come in between.
      const pause = async () => {
        await new Promise((next) => setImmediate(next));
        signal.throwIfAborted();
      };
      return (await matchSounds(heard[0]!, heard[1]!, near, pause))?.offset ?? null;
    } finally {
      this.work.delete(controller);
    }
  }

  /** How loud parts of files are, one after the other. */
  async measureSound(projectId: string, parts: SoundPart[]): Promise<(Loudness | null)[]> {
    const controller = this.startWork();
    const { signal } = controller;
    try {
      const measured: (Loudness | null)[] = [];
      for (const { assetId, from, seconds } of parts) {
        const asset = await this.binding(projectId, assetId);
        await this.refreshBinding(asset);
        if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
        measured.push(asset.kind === 'IMAGE' || asset.hasAudio === false ? null : await measureSound(asset.absolutePath, { from, seconds }, { signal }));
      }
      return measured;
    } finally {
      this.work.delete(controller);
    }
  }

  /** What is said in a file, written down on this computer and kept per file content. */
  /** Measures the cuts of a video on this computer. Null when it is too short or too long for that. */
  async watchAsset(projectId: string, assetId: string, signal?: AbortSignal): Promise<WatchedVideo | null> {
    const asset = await this.binding(projectId, assetId);
    await this.refreshBinding(asset);
    return asset.kind === 'VIDEO' && asset.bindingStatus === 'available' ? watchVideo(asset.absolutePath, signal) : null;
  }

  /** Small pictures of these moments in one JPEG, in rows of four. */
  async lookAt(projectId: string, pieces: readonly { assetId: string; at: number | null }[], signal?: AbortSignal): Promise<{ bytes: Uint8Array; width: number; height: number }> {
    const files = new Map<string, DeviceMediaBinding>();
    for (const { assetId } of pieces) {
      if (files.has(assetId)) continue;
      const asset = await this.binding(projectId, assetId);
      await this.refreshBinding(asset);
      if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
      files.set(assetId, asset);
    }
    const upright = [...files.values()].filter((asset) => (asset.height ?? 0) > (asset.width ?? 0)).length * 2 > files.size;
    return pictureSheet(pieces.map(({ assetId, at }) => ({ path: files.get(assetId)!.absolutePath, at })), upright, signal);
  }

  async getTranscript(
    projectId: string,
    assetId: string,
    { signal, onProgress }: { signal?: AbortSignal; onProgress?: (fraction: number) => void } = {},
  ): Promise<TranscriptWord[]> {
    const asset = await this.binding(projectId, assetId);
    if (asset.kind === 'IMAGE' || asset.hasAudio === false) return [];
    await this.refreshBinding(asset);
    if (asset.bindingStatus !== 'available') throw new Error(`Media is offline: ${asset.fileName}`);
    const key = asset.sha256;
    signal?.throwIfAborted();
    const run = this.transcripts.get(key) ?? this.startTranscript(key, asset.absolutePath);
    run.waiting += 1;
    if (onProgress) run.listeners.add(onProgress);
    let stop: (() => void) | undefined;
    try {
      if (!signal) return await run.words;
      const stopped = new Promise<never>((_, reject) => {
        stop = () => reject(new Error('Cancelled'));
        signal.addEventListener('abort', stop, { once: true });
      });
      return await Promise.race([run.words, stopped]);
    } finally {
      if (stop) signal?.removeEventListener('abort', stop);
      if (onProgress) run.listeners.delete(onProgress);
      run.waiting -= 1;
      // Someone else, such as an agent, may still need the same words.
      if (signal?.aborted && run.waiting === 0) {
        run.controller.abort();
        if (this.transcripts.get(key) === run) this.transcripts.delete(key);
      }
    }
  }

  /** What was written down before. Null when nobody has listened to this file yet. */
  async readTranscript(projectId: string, assetId: string): Promise<TranscriptWord[] | null> {
    const asset = await this.binding(projectId, assetId);
    return asset.kind === 'IMAGE' || asset.hasAudio === false ? [] : this.cachedTranscript(asset.sha256);
  }

  /** The number goes up when words or times get better, so that older ones are not used again. */
  private transcriptFile(sha256: string): string {
    return join(this.cacheDir, 'transcripts', `${sha256}.3.json`);
  }

  private async cachedTranscript(sha256: string): Promise<TranscriptWord[] | null> {
    try {
      const cached = JSON.parse(await fs.readFile(this.transcriptFile(sha256), 'utf8')) as TranscriptWord[];
      return Array.isArray(cached) && cached.every((word) => typeof word.text === 'string' && Number.isFinite(word.startSeconds) && Number.isFinite(word.endSeconds)) ? cached : null;
    } catch {
      return null;
    }
  }

  private startTranscript(key: string, absolutePath: string): TranscriptRun {
    const controller = new AbortController();
    const listeners: TranscriptRun['listeners'] = new Set();
    // One at a time: speech recognition already uses several processor cores.
    const words = this.transcriptQueue
      .then(() => this.readOrTranscribe(key, absolutePath, controller, (fraction) => listeners.forEach((listener) => listener(fraction))))
      .finally(() => {
        if (this.transcripts.get(key) === run) this.transcripts.delete(key);
      });
    const run: TranscriptRun = { words, controller, listeners, waiting: 0 };
    this.transcriptQueue = words.catch(() => undefined);
    this.transcripts.set(key, run);
    return run;
  }

  private async readOrTranscribe(sha256: string, absolutePath: string, controller: AbortController, onProgress: (fraction: number) => void): Promise<TranscriptWord[]> {
    const file = this.transcriptFile(sha256);
    const dir = dirname(file);
    const cached = await this.cachedTranscript(sha256);
    if (cached) return cached;
    if (this.closed) controller.abort();
    if (controller.signal.aborted) throw new Error('Cancelled');
    this.work.add(controller);
    try {
      const words = await transcribe(absolutePath, dir, { signal: controller.signal, onProgress });
      await writeAtomic(file, JSON.stringify(words));
      return words;
    } finally {
      this.work.delete(controller);
    }
  }

  private async readOrExtractWaveform(sha256: string, absolutePath: string): Promise<WaveformPeaks | null> {
    const file = join(this.cacheDir, 'waveforms', `${sha256}.json`);
    try {
      const cached = JSON.parse(await fs.readFile(file, 'utf8')) as WaveformPeaks | null;
      if (cached === null || (Array.isArray(cached.peaks) && Number.isFinite(cached.durationSeconds))) return cached;
    } catch {
      // Not cached yet, or damaged: measure again.
    }
    if (this.waveformJobs >= MAX_WAVEFORM_JOBS) await new Promise<void>((start) => this.waveformQueue.push(start));
    else this.waveformJobs += 1;
    const controller = this.startWork();
    try {
      const waveform = await extractWaveform(absolutePath, { signal: controller.signal });
      await fs.mkdir(dirname(file), { recursive: true });
      await writeAtomic(file, JSON.stringify(waveform));
      return waveform;
    } finally {
      this.work.delete(controller);
      // A finished job hands its place straight to the next one.
      const next = this.waveformQueue.shift();
      if (next) next();
      else this.waveformJobs -= 1;
    }
  }

  /** The same files for a copy of a project, under the new ids. Only the list is new. */
  async copyProject(from: string, to: string, ids: ReadonlyMap<string, string>): Promise<void> {
    const copies = await this.bindings(to);
    for (const asset of await this.bindings(from)) {
      const id = ids.get(asset.id);
      if (!id) continue;
      const copy: DeviceMediaBinding = { ...asset, id, projectId: to, previewUrl: `acplocal://media/${id}`, indexStatus: 'idle', indexError: null };
      copies.push(copy);
      this.byId.set(id, copy);
    }
    await this.saveProject(to);
  }

  cancelEditAgent(projectId: string): void {
    this.editRuns.get(projectId)?.abort();
  }

  async runEditAgent(
    projectId: string,
    instruction: string,
    range?: {
      playheadSeconds: number;
      selectionStartSeconds?: number;
      selectionEndSeconds?: number;
      selectedClipId?: string | null;
    } | null,
  ): Promise<LocalEditProposalView> {
    this.cancelEditAgent(projectId);
    const controller = this.startWork();
    const { signal } = controller;
    this.editRuns.set(projectId, controller);
    try {
      return await untilAborted(this.proposeEdit(projectId, instruction, range ?? null, signal), signal);
    } finally {
      this.work.delete(controller);
      if (this.editRuns.get(projectId) === controller) this.editRuns.delete(projectId);
    }
  }

  private async proposeEdit(
    projectId: string,
    instruction: string,
    range: Parameters<LocalMediaStore['runEditAgent']>[2] & object | null,
    signal: AbortSignal,
  ): Promise<LocalEditProposalView> {
    const assets = await this.bindings(projectId);
    if (assets.length === 0) throw new Error('Import local media before running the local edit agent');
    const content = await this.projectContent(projectId);
    const timeline = content && timelineSummary(content);
    const covered = content ? coveredFiles(content) : new Set<string>();
    const used = new Set(timeline?.tracks.flatMap((track) => track.clips.map((clip) => clip.assetId)));
    const mapAssets: ProjectMediaMap['assets'] = [];
    for (const asset of [...assets]) {
      if (signal.aborted) throw new Error(EDIT_CANCELLED);
      await this.refreshBinding(asset);
      const online = asset.bindingStatus === 'available';
      if (!online && !used.has(asset.id)) continue;
      // Silence and frames matter for footage in the cut, or for all video when a cut is built from scratch.
      const wanted = timeline ? used.has(asset.id) && asset.kind !== 'IMAGE' : asset.kind === 'VIDEO';
      let index = await readMediaIndex(this.cacheDir, asset.id);
      if (!index && online && wanted) index = await this.ensureIndex(projectId, asset).catch(() => null);
      mapAssets.push({
        id: asset.id,
        fileName: asset.fileName,
        kind: asset.kind,
        index: index && covered.has(asset.id) ? { ...index, frames: [] } : index,
        durationSeconds: asset.kind === 'IMAGE' ? null : asset.durationSeconds,
      });
    }
    if (signal.aborted) throw new Error(EDIT_CANCELLED);
    const clipCount = timeline?.tracks.reduce((count, track) => count + track.clips.length, 0) ?? 0;
    const map: ProjectMediaMap = {
      assets: mapAssets,
      compositionSummary: timeline ? `${clipCount} clips on ${timeline.tracks.length} tracks` : `${assets.length} local assets on device`,
      timeline,
    };
    const { modelKey, strongModelKey, fallbackToMock } = this.directorConfig;
    const mode = this.directorMode();
    const director = (key: string) => new AiSdkVisionDirector(key, this.directorOptions);
    const provider = mode === 'vision' ? director(modelKey) : undefined;
    // Cheapest first: built-in rules, an earlier answer, the small model, and the strong one only after failed checks.
    const saving = this.modelReady() ? { rulesFirst: true, cache: this.answers, standIn: director(DEFAULT_MODELS.fallback), escalateTo: strongModelKey ? director(strongModelKey) : undefined } : {};
    const proposal = await runDirector({ instruction, map, range }, { mode, provider, ...saving, fallbackToMock, signal });
    const actions = toTimelineEditActions(proposal.actions, content);
    if (signal.aborted) throw new Error(EDIT_CANCELLED);
    this.proposals.set(proposal.id, { projectId, proposal, previewPath: null });
    for (const id of [...this.proposals.keys()].slice(0, -MAX_PROPOSALS)) this.proposals.delete(id);
    return { ...proposal, actions, previewUrl: null };
  }

  /** Null for cloud projects, which have media bindings here but no local timeline. */
  private async projectContent(projectId: string): Promise<LocalProjectContent | null> {
    if (!this.projectContext) return null;
    try {
      return await this.projectContext.content(projectId);
    } catch (error) {
      if (error instanceof LocalProjectError && (error.code === 'NOT_FOUND' || error.code === 'INVALID_INPUT')) return null;
      throw error;
    }
  }

  async compileProposal(projectId: string, proposalId: string): Promise<{ previewUrl: string }> {
    const entry = this.proposals.get(proposalId);
    if (!entry || entry.projectId !== projectId) throw new Error('Edit proposal not found');
    const assets = await this.bindings(projectId);
    const paths = Object.fromEntries(assets.map((asset) => [asset.id, asset.absolutePath]));
    const workDir = join(this.cacheDir, 'compile', proposalId);
    const outFile = join(workDir, 'preview.mp4');
    const controller = this.startWork();
    try {
      await compileLocalPreview({ proposal: entry.proposal, paths, outFile, workDir: join(workDir, 'parts'), signal: controller.signal });
    } finally {
      this.work.delete(controller);
    }
    entry.previewPath = outFile;
    return { previewUrl: `acplocal://preview/${proposalId}` };
  }

  async exportProposal(projectId: string, proposalId: string, parent: BrowserWindow | null): Promise<{ saved: boolean; path: string | null }> {
    const entry = this.proposals.get(proposalId);
    if (!entry || entry.projectId !== projectId) throw new Error('Edit proposal not found');
    if (!entry.previewPath) await this.compileProposal(projectId, proposalId);
    if (!entry.previewPath) throw new Error('Preview missing');
    return this.saveCopy(entry.previewPath, 'local-edit-preview.mp4', parent);
  }

  /** The picture of one moment, made by the same steps as the export. Asks where to save it. */
  async saveFrame(projectId: string, composition: CompositionView, still: FrameRequest, parent: BrowserWindow | null): Promise<{ saved: boolean }> {
    const { id } = await this.startCompositionRender(projectId, 0, composition, DEFAULT_EXPORT, still);
    const job = this.renderJobs.get(id)!;
    await job.over;
    if (job.view.status !== 'SUCCEEDED') throw new Error(job.view.error ?? 'The picture could not be made.');
    return { saved: (await this.exportRender(id, parent)).saved };
  }

  async startCompositionRender(projectId: string, revision: number, project: CompositionView, options: ExportOptions = DEFAULT_EXPORT, still?: FrameRequest): Promise<LocalRenderJobView> {
    const assets = await this.bindings(projectId);
    const composition = forExport(project, options);
    const renderTracks = composition.tracks.filter((track) => track.kind === 'VIDEO' || track.kind === 'AUDIO');
    const used = new Set(renderTracks.flatMap((track) => track.clips.flatMap((clip) => [clip.assetId, clip.effects?.audio?.cleanAssetId ?? [], cutoutOf(clip.effects)?.maskAssetId ?? [], backgroundFile(clip.effects) ?? []].flat())));
    for (const asset of [...assets]) if (used.has(asset.id)) await this.refreshBinding(asset);
    const byId = new Map(assets.filter((asset) => used.has(asset.id)).map((asset) => [asset.id, asset]));
    const id = randomUUID();
    const controller = this.startWork();
    const view: LocalRenderJobView = { id, status: 'RUNNING', progress: 0, previewUrl: null, error: null };
    const job: RenderJob = { view, over: Promise.resolve(), projectId, outputPath: '', controller };
    this.renderJobs.set(id, job);
    const finish = (change: Partial<LocalRenderJobView>): LocalRenderJobView => {
      Object.assign(view, change);
      this.work.delete(controller);
      void this.pruneRenders();
      return { ...view };
    };
    if (used.size === 0) return finish({ status: 'FAILED', error: 'The composition has no clips to render' });
    const offline = [...used].filter((assetId) => byId.get(assetId)?.bindingStatus !== 'available');
    if (offline.length > 0) {
      const names = offline.map((assetId) => byId.get(assetId)?.fileName ?? 'a file that is not in this project');
      return finish({ status: 'FAILED', error: `Media is offline: ${names.join(', ')}. Relink it or remove its clips.` });
    }
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([RENDERER_VERSION, options, ...(still ? [still] : []), composition, [...byId.values()].map((asset) => [asset.id, asset.sha256]).sort()]))
      .digest('hex')
      .slice(0, 24);
    const outputPath = join(this.cacheDir, 'renders', fingerprint, `composition.${still?.format ?? exportExtension(options)}`);
    job.outputPath = outputPath;
    const succeed = () => finish({ status: 'SUCCEEDED', progress: 100, previewUrl: `acplocal://preview/${id}` });
    const snapshot = {
      revision,
      width: composition.width,
      height: composition.height,
      frameRate: composition.frameRate.numerator / composition.frameRate.denominator,
      titles: composition.titles,
      tracks: renderTracks.map((track) => ({
        kind: track.kind as 'VIDEO' | 'AUDIO',
        role: track.role,
        sortIndex: track.sortIndex,
        muted: track.muted,
        clips: track.clips.map((clip) => {
          const source = byId.get(clip.assetId)!;
          return {
            id: clip.id,
            assetId: clip.assetId,
            linkedClipId: clip.linkedClipId,
            sourceKind: source.kind,
            startSeconds: clip.start.numerator / clip.start.denominator,
            durationSeconds: clip.duration.numerator / clip.duration.denominator,
            inPointSeconds: clip.inPoint.numerator / clip.inPoint.denominator,
            transform: clip.effects?.transform ?? null,
            captions: clip.effects?.captions ?? null,
            audio: clip.effects?.audio ?? null,
            color: clip.effects?.color ?? null,
            look: clip.effects?.look ?? null,
            hide: clip.effects?.hide ?? null,
            cutout: clip.effects?.cutout ?? null,
            crop: clip.effects?.crop ?? null,
            background: clip.effects?.background ?? null,
            transitionIn: clip.effects?.transitionIn ?? null,
            fadeInSeconds: clip.effects?.fadeInSeconds,
            fadeOutSeconds: clip.effects?.fadeOutSeconds,
            motion: clip.effects?.motion,
            videoEffects: clip.effects?.videoEffects,
            layout: clip.effects?.layout ?? null,
            speed: clip.effects?.speed,
            keyframes: clip.effects?.keyframes,
            moves: clip.effects?.moves ?? null,
            blend: clip.effects?.blend,
            mask: clip.effects?.mask,
            frame: clip.effects?.frame,
            hasAudio: source.hasAudio,
            audioChannels: source.audioChannels,
          };
        }),
      })),
    };
    const paths = Object.fromEntries([...byId.values()].map((asset) => [asset.id, asset.absolutePath]));
    const render = async () => {
      const cached = await fs.stat(outputPath).catch(() => null);
      if (!cached?.size) {
        const pauses: Record<string, SilenceRange[]> = {};
        for (const assetId of still ? [] : filesToListenTo(renderTracks)) pauses[assetId] = await this.findPauses(projectId, assetId);
        await compileComposition({
          snapshot: { ...snapshot, pauses },
          paths,
          outFile: outputPath,
          quality: options.quality,
          soundOnly: options.kind === 'SOUND',
          still,
          signal: controller.signal,
          onProgress: (progress) => (view.progress = Math.min(99, Math.max(view.progress, Math.floor(progress)))),
        });
      }
      succeed();
    };
    job.over = render().catch((error: unknown) => {
      const cancelled = controller.signal.aborted;
      finish({ status: cancelled ? 'CANCELLED' : 'FAILED', error: cancelled ? null : userFacingError(error).message });
    });
    return { ...view };
  }

  /** Keeps the latest finished jobs and deletes output no remaining job points to. */
  private async pruneRenders(): Promise<void> {
    const finished = [...this.renderJobs.values()].filter((job) => job.view.status !== 'RUNNING');
    for (const job of finished.slice(0, -MAX_FINISHED_RENDERS)) {
      this.renderJobs.delete(job.view.id);
      const shared = [...this.renderJobs.values()].some((other) => other.outputPath === job.outputPath);
      if (job.outputPath && !shared) await fs.rm(dirname(job.outputPath), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  /**
   * Work folders left by a quit or a crash. Only one instance runs and nothing has started yet, so none is in use.
   * Awaited by `init`, so it can never meet the work folder of a new render.
   */
  private async removeInterruptedRenders(): Promise<void> {
    for (const folder of ['renders', 'compile']) {
      const root = join(this.cacheDir, folder);
      for (const name of await fs.readdir(root).catch(() => [])) {
        for (const item of await fs.readdir(join(root, name)).catch(() => [])) {
          if (item.startsWith('.render-')) await fs.rm(join(root, name, item), { recursive: true, force: true }).catch(() => undefined);
        }
      }
    }
  }

  /** Renders and previews of earlier sessions have no job left. Recent ones stay, so an unchanged export is instant. */
  private async removeStaleRenders(): Promise<void> {
    for (const folder of ['renders', 'compile']) {
      const root = join(this.cacheDir, folder);
      for (const name of await fs.readdir(root).catch(() => [])) {
        const stat = await fs.stat(join(root, name)).catch(() => null);
        if (stat && Date.now() - stat.mtimeMs > STALE_CACHE_MS) await fs.rm(join(root, name), { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }

  getRenderJob(id: string): LocalRenderJobView | null {
    const job = this.renderJobs.get(id);
    return job ? { ...job.view } : null;
  }

  cancelRender(id: string): void {
    const job = this.renderJobs.get(id);
    if (job?.view.status === 'RUNNING') job.controller.abort();
  }

  async exportRender(id: string, parent: BrowserWindow | null): Promise<{ saved: boolean; path: string | null }> {
    const job = this.renderJobs.get(id);
    if (!job || job.view.status !== 'SUCCEEDED') throw new Error('Local render is not ready');
    const name = await this.projectContext?.name(job.projectId).catch(() => '');
    return this.saveCopy(job.outputPath, exportFileName(name ?? '', extname(job.outputPath).slice(1)), parent);
  }

  /** For direct posting. Stays in the main process. */
  async finishedVideo(id: string): Promise<{ path: string; size: number; seconds: number; width: number; height: number }> {
    const job = this.renderJobs.get(id);
    if (!job || job.view.status !== 'SUCCEEDED' || extname(job.outputPath) !== '.mp4') throw new Error('Export the video first.');
    const [{ size }, probe] = await Promise.all([fs.stat(job.outputPath), probeMedia(job.outputPath)]);
    return { path: job.outputPath, size, seconds: probe.durationSeconds ?? 0, width: probe.width ?? 0, height: probe.height ?? 0 };
  }

  /** Never returns the chosen path: absolute paths stay out of the renderer. */
  private async saveCopy(source: string, defaultPath: string, parent: BrowserWindow | null): Promise<{ saved: boolean; path: null }> {
    const extension = extname(source).slice(1);
    const options = { defaultPath, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { saved: false, path: null };
    await this.copyExport(source, result.filePath);
    return { saved: true, path: null };
  }

  /** Looks at every project on this computer, not only the ones that were opened. */
  async usesFile(absolutePath: string): Promise<boolean> {
    for (const name of await fs.readdir(this.rootDir).catch(() => [])) {
      const projectId = name.replace(/\.json$/, '');
      if (name.endsWith('.json') && UUID.test(projectId)) await this.bindings(projectId);
    }
    return [...this.byId.values()].some((asset) => samePath(asset.absolutePath, absolutePath));
  }

  async copyExport(source: string, target: string): Promise<void> {
    if ([...this.byId.values()].some((asset) => samePath(asset.absolutePath, target))) {
      throw new Error('That file is media used by a project. Choose another name for the export.');
    }
    await copyAtomic(source, target);
  }

  private projectFile(projectId: string): string {
    return join(this.rootDir, `${projectId}.json`);
  }

  private async loadProject(projectId: string): Promise<DeviceMediaBinding[]> {
    const file = this.projectFile(projectId);
    const raw = await fs.readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    let entries: unknown = [];
    let damaged = false;
    if (raw !== null) {
      try {
        entries = JSON.parse(raw);
      } catch {
        damaged = true;
      }
    }
    const listed = Array.isArray(entries) ? entries : [];
    const assets = listed.filter(isBinding);
    damaged ||= !Array.isArray(entries) || assets.length !== listed.length;

    if (damaged || raw === null) {
      // The timeline still names its media, so lost entries come back as missing files that can be relinked.
      const content = await this.projectContent(projectId).catch((error: unknown) => {
        if (damaged) throw error;
        return null;
      });
      if (damaged && !content && assets.length === 0) {
        throw new Error('The media list for this project is damaged and was left unchanged. Import the media again in a new project.');
      }
      const known = new Set(assets.map((asset) => asset.id));
      for (const asset of content?.assets ?? []) if (!known.has(asset.id)) assets.push(missingBinding(projectId, asset));
    }
    if (damaged) await fs.copyFile(file, `${file}.corrupt-${Date.now()}`);

    for (const asset of assets) {
      // "indexing" on disk means the app closed in the middle of it.
      if (!asset.indexStatus || asset.indexStatus === 'indexing') asset.indexStatus = 'idle';
      this.byId.set(asset.id, asset);
    }
    this.byProject.set(projectId, assets);
    if (damaged) {
      await this.saveProject(projectId);
      this.warn('The media list for this project was damaged', 'A copy was kept and the list was rebuilt from the timeline. Relink any media shown as missing.');
    }
    return assets;
  }

  /** One write at a time per project, and none when nothing changed. */
  private saveProject(projectId: string): Promise<void> {
    const previous = this.saves.get(projectId) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        const data = JSON.stringify(this.byProject.get(projectId) ?? [], null, 2);
        if (this.savedManifests.get(projectId) === data) return;
        await writeAtomic(this.projectFile(projectId), data);
        this.savedManifests.set(projectId, data);
      });
    this.saves.set(projectId, next);
    return next;
  }
}
