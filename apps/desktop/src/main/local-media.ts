import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, join } from 'node:path';
import { identitiesMatch, identityIsConfident, inspectMediaFile, sha256File, type LocalMediaIdentity } from './local-media-binding';
import { dialog, type BrowserWindow } from 'electron';
import {
  buildMediaIndex,
  AiSdkVisionDirector,
  compileComposition,
  compileLocalPreview,
  ensureProxy,
  probeMedia,
  readMediaIndex,
  runDirector,
  type LocalEditProposal,
  type MediaIndex,
  type ProjectMediaMap,
} from '@acp/media-local';
import type { CompositionView } from '@acp/contracts';
import type { LocalEditProposalView, LocalMediaAsset, LocalMediaIndexView, LocalRenderJobView } from '../shared/bridge';

type DeviceMediaBinding = LocalMediaAsset & { absolutePath: string };

function publicAsset(asset: DeviceMediaBinding): LocalMediaAsset {
  const { absolutePath: _privatePath, ...view } = asset;
  return view;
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
    framePreviewUrls: index.frames.slice(0, 12).map((f) => `acplocal://frame/${index.assetId}/${encodeURIComponent(basename(f.absolutePath))}`),
    indexedAt: index.indexedAt,
    isMockTranscript: index.isMockTranscript,
    portableIndex,
  };
}

export type LocalRelinkResult =
  | { status: 'canceled' }
  | { status: 'relinked'; asset: LocalMediaAsset }
  | { status: 'needs_confirmation'; fileName: string; reason: string };

export class LocalMediaStore {
  private readonly byProject = new Map<string, DeviceMediaBinding[]>();
  private readonly byId = new Map<string, DeviceMediaBinding>();
  private readonly proposals = new Map<string, { projectId: string; proposal: LocalEditProposal; previewPath: string | null }>();
  private readonly renderJobs = new Map<
    string,
    { view: LocalRenderJobView; projectId: string; outputPath: string; controller: AbortController }
  >();
  private readonly frameFiles = new Map<string, string>(); // `${assetId}/${fileName}` → absolute
  private readonly pendingRelinks = new Map<string, { projectId: string; assetId: string; absolutePath: string; identity: LocalMediaIdentity }>();

  constructor(
    private readonly rootDir: string,
    private readonly cacheDir: string,
    private readonly directorConfig: {
      mode: 'mock' | 'vision';
      modelKey: string;
      fallbackToMock: boolean;
    } = { mode: 'mock', modelKey: 'local-deterministic-mock', fallbackToMock: true },
  ) {}

  async init(): Promise<void> {
    await fs.mkdir(this.rootDir, { recursive: true });
    await fs.mkdir(this.cacheDir, { recursive: true });
  }

  get(id: string): DeviceMediaBinding | undefined {
    return this.byId.get(id);
  }

  getFramePath(assetId: string, fileName: string): string | undefined {
    return this.frameFiles.get(`${assetId}/${fileName}`) ?? join(this.cacheDir, assetId, 'frames', fileName);
  }

  getPreviewPath(proposalId: string): string | null {
    return this.proposals.get(proposalId)?.previewPath ?? this.renderJobs.get(proposalId)?.outputPath ?? null;
  }

  async list(projectId: string): Promise<LocalMediaAsset[]> {
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    const assets = this.byProject.get(projectId) ?? [];
    for (const asset of assets) await this.refreshBinding(asset);
    await this.saveProject(projectId);
    return assets.map(publicAsset);
  }

  private async bindings(projectId: string): Promise<DeviceMediaBinding[]> {
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    return this.byProject.get(projectId) ?? [];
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

  async importPaths(projectId: string, paths: string[]): Promise<LocalMediaAsset[]> {
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    const existing = this.byProject.get(projectId) ?? [];
    const added: DeviceMediaBinding[] = [];
    for (const absolutePath of paths) {
      const stat = await fs.stat(absolutePath);
      if (!stat.isFile()) continue;
      const probe = await probeMedia(absolutePath);
      const duplicate = existing.find((a) => a.absolutePath === absolutePath);
      if (duplicate) {
        added.push(duplicate);
        continue;
      }
      const id = randomUUID();
      const asset: DeviceMediaBinding = {
        id,
        projectId,
        locality: 'LOCAL_ONLY',
        fileName: basename(absolutePath),
        bindingStatus: 'available',
        absolutePath,
        mimeType: probe.mimeType,
        kind: probe.kind,
        sizeBytes: stat.size,
        sha256: await sha256File(absolutePath),
        width: probe.width,
        height: probe.height,
        durationSeconds: probe.durationSeconds,
        frameRate: probe.frameRate,
        codec: probe.codec,
        previewUrl: `acplocal://media/${id}`,
        probedAt: new Date().toISOString(),
        indexStatus: 'idle',
        indexError: null,
      };
      existing.push(asset);
      this.byId.set(id, asset);
      added.push(asset);
    }
    this.byProject.set(projectId, existing);
    await this.saveProject(projectId);
    return added.map(publicAsset);
  }

  async relinkWithDialog(projectId: string, assetId: string, parent: BrowserWindow | null): Promise<LocalMediaAsset | null> {
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    const asset = this.byProject.get(projectId)?.find((item) => item.id === assetId);
    if (!asset) throw new Error('Local media binding not found');
    const options = { title: `Locate ${asset.fileName}`, properties: ['openFile'] as Array<'openFile'> };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return null;
    const replacement = result.filePaths[0];
    const inspection = await inspectMediaFile(replacement);
    if (inspection.status !== 'available' || !inspection.identity) {
      throw new Error(inspection.reason ?? 'The selected file could not be used as a replacement.');
    }
    if (inspection.identity.kind !== asset.kind) throw new Error('Selected file does not match the original media kind');
    if (asset.sha256 && inspection.identity.sha256 !== asset.sha256) throw new Error('Selected file does not match the original media');
    await this.applyRelink(projectId, asset, replacement, inspection.identity);
    return publicAsset(asset);
  }

  async relinkLocalProjectWithDialog(projectId: string, assetId: string, parent: BrowserWindow | null): Promise<LocalRelinkResult> {
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    const asset = this.byProject.get(projectId)?.find((item) => item.id === assetId);
    if (!asset) throw new Error('Local media binding not found');
    const options = { title: `Locate ${asset.fileName}`, properties: ['openFile'] as Array<'openFile'> };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) return { status: 'canceled' };
    return this.evaluateLocalRelink(projectId, asset, result.filePaths[0], false);
  }

  async confirmLocalProjectRelink(projectId: string, assetId: string, confirmed: boolean): Promise<LocalMediaAsset | null> {
    const key = `${projectId}:${assetId}`;
    const pending = this.pendingRelinks.get(key);
    this.pendingRelinks.delete(key);
    if (!confirmed || !pending) return null;
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    const asset = this.byProject.get(projectId)?.find((item) => item.id === assetId);
    if (!asset) throw new Error('Local media binding not found');
    const inspection = await inspectMediaFile(pending.absolutePath);
    if (inspection.status !== 'available' || !inspection.identity) {
      throw new Error(inspection.reason ?? 'The selected file could not be used as a replacement.');
    }
    if (inspection.identity.kind !== asset.kind) throw new Error('Selected file does not match the original media kind');
    await this.applyRelink(projectId, asset, pending.absolutePath, inspection.identity);
    return publicAsset(asset);
  }

  async relinkLocalProjectFromPath(projectId: string, assetId: string, absolutePath: string, confirmed = false): Promise<LocalRelinkResult> {
    if (!this.byProject.has(projectId)) await this.loadProject(projectId);
    const asset = this.byProject.get(projectId)?.find((item) => item.id === assetId);
    if (!asset) throw new Error('Local media binding not found');
    return this.evaluateLocalRelink(projectId, asset, absolutePath, confirmed);
  }

  private async evaluateLocalRelink(
    projectId: string,
    asset: DeviceMediaBinding,
    absolutePath: string,
    confirmed: boolean,
  ): Promise<LocalRelinkResult> {
    const inspection = await inspectMediaFile(absolutePath);
    if (inspection.status !== 'available' || !inspection.identity) {
      throw new Error(inspection.reason ?? 'The selected file could not be used as a replacement.');
    }
    if (inspection.identity.kind !== asset.kind) throw new Error('Selected file does not match the original media kind');
    const expected: LocalMediaIdentity = {
      kind: asset.kind,
      sizeBytes: asset.sizeBytes,
      sha256: asset.sha256,
      durationSeconds: asset.durationSeconds,
      width: asset.width,
      height: asset.height,
    };
    if (identitiesMatch(expected, inspection.identity) || confirmed) {
      await this.applyRelink(projectId, asset, absolutePath, inspection.identity);
      return { status: 'relinked', asset: publicAsset(asset) };
    }
    this.pendingRelinks.set(`${projectId}:${asset.id}`, {
      projectId,
      assetId: asset.id,
      absolutePath,
      identity: inspection.identity,
    });
    return {
      status: 'needs_confirmation',
      fileName: basename(absolutePath),
      reason: identityIsConfident(expected, inspection.identity)
        ? 'The selected file looks similar but its content hash does not match the original media.'
        : 'The selected file could not be confirmed as the original media.',
    };
  }

  private async applyRelink(projectId: string, asset: DeviceMediaBinding, absolutePath: string, identity: LocalMediaIdentity): Promise<void> {
    asset.sha256 = identity.sha256;
    asset.absolutePath = absolutePath;
    asset.fileName = basename(absolutePath);
    asset.sizeBytes = identity.sizeBytes;
    asset.durationSeconds = identity.durationSeconds;
    asset.width = identity.width;
    asset.height = identity.height;
    asset.bindingStatus = 'available';
    this.byId.set(asset.id, asset);
    await this.saveProject(projectId);
  }

  private async refreshBinding(asset: DeviceMediaBinding): Promise<void> {
    const inspection = await inspectMediaFile(asset.absolutePath);
    asset.bindingStatus = inspection.status;
    if (inspection.status === 'available' && inspection.identity) {
      asset.sha256 = asset.sha256 || inspection.identity.sha256;
    }
  }

  async indexAsset(projectId: string, localAssetId: string): Promise<LocalMediaIndexView> {
    const assets = await this.bindings(projectId);
    const asset = assets.find((a) => a.id === localAssetId);
    if (!asset) throw new Error('Local media not found');
    asset.indexStatus = 'indexing';
    asset.indexError = null;
    await this.saveProject(projectId);
    try {
      const index = await buildMediaIndex({ assetId: asset.id, absolutePath: asset.absolutePath, cacheDir: this.cacheDir, thumbFps: 1 });
      for (const f of index.frames) {
        this.frameFiles.set(`${asset.id}/${basename(f.absolutePath)}`, f.absolutePath);
      }
      asset.indexStatus = 'ready';
      asset.durationSeconds = index.durationSeconds;
      asset.width = index.width;
      asset.height = index.height;
      asset.codec = index.codec;
      asset.frameRate = index.frameRate;
      if (asset.kind === 'VIDEO') {
        try {
          await ensureProxy({ absolutePath: asset.absolutePath, cacheDir: this.cacheDir, assetId: asset.id });
        } catch {
          // Proxy generation is best-effort; masters remain authoritative for render.
        }
      }
      await this.saveProject(projectId);
      return toIndexView(index);
    } catch (err) {
      asset.indexStatus = 'error';
      asset.indexError = err instanceof Error ? err.message : String(err);
      await this.saveProject(projectId);
      throw err;
    }
  }

  async getIndexView(localAssetId: string): Promise<LocalMediaIndexView | null> {
    const index = await readMediaIndex(this.cacheDir, localAssetId);
    if (!index) return null;
    for (const f of index.frames) this.frameFiles.set(`${localAssetId}/${basename(f.absolutePath)}`, f.absolutePath);
    return toIndexView(index);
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
    const assets = await this.bindings(projectId);
    if (assets.length === 0) throw new Error('Import local media before running the local edit agent');
    const mapAssets = [];
    for (const a of assets) {
      let index = await readMediaIndex(this.cacheDir, a.id);
      if (!index && a.kind === 'VIDEO') {
        await this.indexAsset(projectId, a.id);
        index = await readMediaIndex(this.cacheDir, a.id);
      }
      mapAssets.push({ id: a.id, fileName: a.fileName, kind: a.kind, index });
    }
    const map: ProjectMediaMap = {
      assets: mapAssets,
      compositionSummary: `${assets.length} local assets on device`,
    };
    const proposal = await runDirector(
      { instruction, map, range: range ?? null },
      {
        mode: this.directorConfig.mode,
        provider:
          this.directorConfig.mode === 'vision'
            ? new AiSdkVisionDirector(this.directorConfig.modelKey)
            : undefined,
        fallbackToMock: this.directorConfig.fallbackToMock,
      },
    );
    this.proposals.set(proposal.id, { projectId, proposal, previewPath: null });
    let timelineCursor = 0;
    const actions = proposal.actions.flatMap((action) => {
      if (action.type === 'KeepSegment') {
        const mapped = {
          type: 'InsertClipSegment' as const,
          assetId: action.localAssetId,
          trackKind: 'VIDEO' as const,
          start: { numerator: Math.round(timelineCursor * 1000), denominator: 1000 },
          inPoint: { numerator: Math.round(action.inSeconds * 1000), denominator: 1000 },
          outPoint: { numerator: Math.round(action.outSeconds * 1000), denominator: 1000 },
          label: action.label,
        };
        timelineCursor += action.outSeconds - action.inSeconds;
        return [mapped];
      }
      if (action.type === 'InsertBroll') {
        return [{
          type: 'InsertClipSegment' as const,
          assetId: action.localAssetId,
          trackKind: 'VIDEO' as const,
          trackRole: 'BROLL' as const,
          start: { numerator: Math.round(action.atTimelineSeconds * 1000), denominator: 1000 },
          inPoint: { numerator: Math.round(action.inSeconds * 1000), denominator: 1000 },
          outPoint: { numerator: Math.round(action.outSeconds * 1000), denominator: 1000 },
          label: 'B-roll',
        }];
      }
      return [];
    });
    return { ...proposal, actions, previewUrl: null };
  }

  async compileProposal(projectId: string, proposalId: string): Promise<{ previewUrl: string }> {
    const entry = this.proposals.get(proposalId);
    if (!entry || entry.projectId !== projectId) throw new Error('Edit proposal not found');
    const assets = await this.bindings(projectId);
    const paths: Record<string, string> = {};
    for (const a of assets) paths[a.id] = a.absolutePath;
    const workDir = join(this.cacheDir, 'compile', proposalId);
    const outFile = join(workDir, 'preview.mp4');
    await compileLocalPreview({ proposal: entry.proposal, paths, outFile, workDir: join(workDir, 'parts') });
    entry.previewPath = outFile;
    return { previewUrl: `acplocal://preview/${proposalId}` };
  }

  async exportProposal(projectId: string, proposalId: string, parent: BrowserWindow | null): Promise<{ saved: boolean; path: string | null }> {
    const entry = this.proposals.get(proposalId);
    if (!entry || entry.projectId !== projectId) throw new Error('Edit proposal not found');
    if (!entry.previewPath) await this.compileProposal(projectId, proposalId);
    const previewPath = this.proposals.get(proposalId)?.previewPath;
    if (!previewPath) throw new Error('Preview missing');
    const result = parent
      ? await dialog.showSaveDialog(parent, { defaultPath: 'local-edit-preview.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] })
      : await dialog.showSaveDialog({ defaultPath: 'local-edit-preview.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] });
    if (result.canceled || !result.filePath) return { saved: false, path: null };
    await fs.copyFile(previewPath, result.filePath);
    return { saved: true, path: result.filePath };
  }

  async startCompositionRender(projectId: string, revision: number, composition: CompositionView): Promise<LocalRenderJobView> {
    const assets = await this.bindings(projectId);
    for (const asset of assets) await this.refreshBinding(asset);
    const byId = new Map(assets.map((asset) => [asset.id, asset]));
    const renderTracks = composition.tracks.filter((track) => track.kind === 'VIDEO' || track.kind === 'AUDIO');
    const clipCount = renderTracks.reduce((count, track) => count + track.clips.length, 0);
    const failClosed = (error: string): LocalRenderJobView => {
      const id = randomUUID();
      const view: LocalRenderJobView = { id, status: 'FAILED', progress: 0, previewUrl: null, error };
      this.renderJobs.set(id, { view, projectId, outputPath: '', controller: new AbortController() });
      return { ...view };
    };
    if (clipCount === 0) return failClosed('The composition has no clips to render');
    for (const track of renderTracks) {
      for (const clip of track.clips) {
        const binding = byId.get(clip.assetId);
        if (!binding || binding.bindingStatus !== 'available') {
          return failClosed(`Media is offline: ${clip.assetId}`);
        }
      }
    }
    const fingerprint = createHash('sha256')
      .update(JSON.stringify({ revision, composition, assets: assets.map((asset) => [asset.id, asset.sha256, asset.bindingStatus]) }))
      .digest('hex')
      .slice(0, 24);
    const id = randomUUID();
    const outputPath = join(this.cacheDir, 'renders', fingerprint, 'composition.mp4');
    const controller = new AbortController();
    const view: LocalRenderJobView = { id, status: 'RUNNING', progress: 0, previewUrl: null, error: null };
    const entry = { view, projectId, outputPath, controller };
    this.renderJobs.set(id, entry);
    void fs.access(outputPath).then(
      () => Object.assign(view, { status: 'SUCCEEDED', progress: 100, previewUrl: `acplocal://preview/${id}` }),
      async () => {
        try {
          await compileComposition({
            snapshot: {
              revision,
              width: composition.width,
              height: composition.height,
              frameRate: composition.frameRate.numerator / composition.frameRate.denominator,
              tracks: renderTracks.map((track) => ({
                kind: track.kind as 'VIDEO' | 'AUDIO',
                role: track.role,
                clips: track.clips.map((clip) => {
                  const binding = byId.get(clip.assetId)!;
                  return {
                    id: clip.id,
                    assetId: clip.assetId,
                    sourceKind: binding.kind,
                    startSeconds: clip.start.numerator / clip.start.denominator,
                    durationSeconds: clip.duration.numerator / clip.duration.denominator,
                    inPointSeconds: clip.inPoint.numerator / clip.inPoint.denominator,
                    transform: clip.effects?.transform ?? null,
                    captions: clip.effects?.captions ?? null,
                    audio: clip.effects?.audio ?? null,
                    color: clip.effects?.color ?? null,
                  };
                }),
              })),
            },
            paths: Object.fromEntries(assets.filter((asset) => asset.bindingStatus === 'available').map((asset) => [asset.id, asset.absolutePath])),
            outFile: outputPath,
            signal: controller.signal,
            onProgress: (progress) => (view.progress = progress),
          });
          Object.assign(view, { status: 'SUCCEEDED', progress: 100, previewUrl: `acplocal://preview/${id}` });
        } catch (error) {
          Object.assign(view, {
            status: controller.signal.aborted ? 'CANCELLED' : 'FAILED',
            error: controller.signal.aborted ? null : error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return { ...view };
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
    const result = parent
      ? await dialog.showSaveDialog(parent, { defaultPath: 'composition.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] })
      : await dialog.showSaveDialog({ defaultPath: 'composition.mp4', filters: [{ name: 'MP4', extensions: ['mp4'] }] });
    if (result.canceled || !result.filePath) return { saved: false, path: null };
    await fs.copyFile(job.outputPath, result.filePath);
    // Keep success boolean; avoid returning absolute filesystem paths to the renderer.
    return { saved: true, path: null };
  }

  private projectFile(projectId: string): string {
    return join(this.rootDir, `${projectId}.json`);
  }

  private async loadProject(projectId: string): Promise<void> {
    try {
      const raw = await fs.readFile(this.projectFile(projectId), 'utf8');
      const assets = JSON.parse(raw) as DeviceMediaBinding[];
      const alive: DeviceMediaBinding[] = [];
      for (const a of assets) {
        await this.refreshBinding(a);
        a.indexStatus = a.indexStatus ?? 'idle';
        alive.push(a);
        this.byId.set(a.id, a);
      }
      this.byProject.set(projectId, alive);
      await this.saveProject(projectId);
    } catch {
      this.byProject.set(projectId, []);
    }
  }

  private async saveProject(projectId: string): Promise<void> {
    const assets = this.byProject.get(projectId) ?? [];
    await fs.writeFile(this.projectFile(projectId), JSON.stringify(assets, null, 2), 'utf8');
  }
}
