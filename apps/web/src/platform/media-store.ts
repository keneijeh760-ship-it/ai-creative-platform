import type { LocalContentAsset } from '../../../desktop/src/main/local-project-content';
import type { LocalMediaAsset, LocalMediaIndexView, LocalWaveformView, RetimeInput } from '../../../../packages/ui/src/platform';
import { runTask } from '../engine/client';
import type { FrameSamples, MediaFacts } from '../engine/protocol';
import type { Loudness } from '../../../../packages/media-local/src/loudness';
import { parseRetiming, retimedName } from '../../../../packages/media-local/src/speed-curve';
import { quietLevel } from '../../../../packages/media-local/src/volume-shape';
import { copyName, type SoundPart, type SoundSettings } from '../../../../packages/media-local/src/voice';
import { type AudioAnalysis, keepRanges } from '../engine/silence';
import { readStored, removeStored } from '../engine/storage';
import { deleteValues, readAll, readValue, writeValue } from './database';
import { STORAGE_FULL } from './errors';
import { kindOf, mimeOf, type PickedFile, pickFiles } from './files';

const FOLDER = 'media';
/** Copies survive a reload without asking again. Larger files stay where they are if the browser can reopen them. */
const COPY_LIMIT = 500 * 1024 * 1024;
/** Room left for edits, thumbnails and an export after a copy. */
const RESERVE = 200 * 1024 * 1024;

type Source = { type: 'copy'; name: string } | { type: 'original'; handle: FileSystemFileHandle; lastModified: number };

/** What is stored. The preview URL only lives as long as the page, and the status is worked out on every read. */
interface MediaRecord extends Omit<LocalMediaAsset, 'previewUrl' | 'bindingStatus'> {
  source: Source | null;
  hasAudio: boolean;
}

type PermissionHandle = FileSystemFileHandle & {
  queryPermission?(options: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(options: { mode: 'read' }): Promise<PermissionState>;
};

export type RelinkResult =
  | { status: 'canceled' }
  | { status: 'relinked'; asset: LocalMediaAsset }
  | { status: 'needs_confirmation'; fileName: string; reason: string };

export class MediaStore {
  private readonly urls = new Map<string, { url: string; key: string }>();
  private readonly pending = new Map<string, PickedFile>();
  private readonly analysing = new Map<string, Promise<AudioAnalysis | null>>();
  private queue: Promise<unknown> = Promise.resolve();

  /** Media the timeline names but this browser no longer has comes back as missing, so it can be located. */
  async list(projectId: string, named: LocalContentAsset[]): Promise<LocalMediaAsset[]> {
    const records = (await readAll<MediaRecord>('media')).filter((record) => record.projectId === projectId);
    const known = new Set(records.map((record) => record.id));
    for (const asset of named) if (!known.has(asset.id)) records.push(missingRecord(projectId, asset));
    const order = new Map(named.map((asset, i) => [asset.id, i]));
    records.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    return Promise.all(records.map((record) => this.view(record)));
  }

  /** Keeps every file that works. Throws when none did; otherwise says which were left out. */
  async import(projectId: string): Promise<{ added: LocalMediaAsset[]; problem: string | null }> {
    const picked = await pickFiles(true);
    const added: LocalMediaAsset[] = [];
    const failures: string[] = [];
    for (const item of picked) {
      try {
        const facts = await inspect(item.file);
        added.push(await this.adopt(projectId, crypto.randomUUID(), item, facts));
      } catch (error) {
        failures.push(`${item.file.name}: ${error instanceof Error ? error.message : 'The file could not be read.'}`);
      }
    }
    if (failures.length > 0 && added.length === 0) throw new Error(failures.join(' '));
    return { added, problem: failures.length > 0 ? `Some files were not imported. ${failures.join(' ')}` : null };
  }

  /** A sound that ships with the app. One copy per project, however often it is used. */
  async adoptSound(projectId: string, file: File): Promise<LocalMediaAsset> {
    const { sha256 } = await runTask({ type: 'store', file, target: null });
    const same = (await readAll<MediaRecord>('media')).find((record) => record.projectId === projectId && record.sha256 === sha256);
    const kept = same && (await this.view(same));
    if (kept?.bindingStatus === 'available') return kept;
    return this.adopt(projectId, same?.id ?? crypto.randomUUID(), { file, handle: null }, await inspect(file));
  }

  /** Sound made in the editor. Every recording is its own file. */
  async adoptRecording(projectId: string, file: File): Promise<LocalMediaAsset> {
    return this.adopt(projectId, crypto.randomUUID(), { file, handle: null }, await inspect(file));
  }

  /** Asks to reopen the original first. Only when that is refused or it is gone does the person have to find it. */
  async relink(projectId: string, asset: LocalContentAsset): Promise<RelinkResult> {
    const record = (await readValue<MediaRecord>('media', asset.id)) ?? missingRecord(projectId, asset);
    if (record.source?.type === 'original') {
      const handle: PermissionHandle = record.source.handle;
      if ((await handle.queryPermission?.({ mode: 'read' })) === 'prompt' && (await handle.requestPermission?.({ mode: 'read' })) === 'granted') {
        const view = await this.view(record);
        if (view.bindingStatus === 'available') return { status: 'relinked', asset: view };
      }
    }
    const [item] = await pickFiles(false);
    if (!item) return { status: 'canceled' };
    const facts = await inspect(item.file);
    if (facts.kind !== record.kind) throw new Error('That file is a different kind of media from the original.');
    const { sha256 } = await runTask({ type: 'store', file: item.file, target: null });
    if (record.sha256 && sha256 !== record.sha256) {
      this.pending.set(asset.id, item);
      return { status: 'needs_confirmation', fileName: item.file.name, reason: 'The selected file is not identical to the original media.' };
    }
    return { status: 'relinked', asset: await this.adopt(projectId, asset.id, item, facts) };
  }

  async confirmRelink(projectId: string, assetId: string, confirmed: boolean): Promise<LocalMediaAsset | null> {
    const item = this.pending.get(assetId);
    this.pending.delete(assetId);
    return item && confirmed ? this.adopt(projectId, assetId, item, await inspect(item.file)) : null;
  }

  async index(assetId: string): Promise<LocalMediaIndexView> {
    const record = await this.record(assetId);
    let frames = await readValue<FrameSamples>('frames', record.sha256);
    if (!frames && record.kind === 'VIDEO') {
      frames = await runTask({ type: 'frames', file: await this.open(record), durationSeconds: record.durationSeconds ?? 0 });
      await writeValue('frames', record.sha256, frames);
    }
    return this.indexView(record, frames ?? { times: [], pictures: [] }, await this.audio(record));
  }

  async existingIndex(assetId: string): Promise<LocalMediaIndexView | null> {
    const record = await readValue<MediaRecord>('media', assetId);
    const frames = record && (await readValue<FrameSamples>('frames', record.sha256));
    if (!record || !frames) return null;
    return this.indexView(record, frames, (await readValue<AudioAnalysis>('analysis', record.sha256)) ?? null);
  }

  async waveform(assetId: string): Promise<LocalWaveformView | null> {
    const analysis = await this.audio(await this.record(assetId));
    return analysis && { assetId, durationSeconds: analysis.durationSeconds, peaks: analysis.peaks };
  }

  /** A better copy of the sound. The same source and settings give the same copy, which is then kept once. */
  async cleanSound(projectId: string, assetId: string, settings: SoundSettings): Promise<LocalMediaAsset> {
    const record = await this.record(assetId);
    const sound = await runTask({ type: 'clean', file: await this.open(record), settings });
    if (!sound) throw new Error('This file has no sound.');
    return this.adoptSound(projectId, new File([sound], copyName(record.fileName, settings), { type: 'audio/wav' }));
  }

  /** A piece of a file along a speed curve, or backwards. The same piece and curve give the same copy, which is then kept once. */
  async retime(projectId: string, { assetId, soundAssetId, retiming, frameRate }: RetimeInput): Promise<LocalMediaAsset> {
    const record = await this.record(assetId);
    if (record.kind === 'IMAGE') throw new Error('A picture has no speed.');
    const soundFrom = soundAssetId ? await this.open(await this.record(soundAssetId)) : null;
    const target = { folder: FOLDER, name: `retime-${crypto.randomUUID()}` };
    try {
      const { extension } = await runTask({
        ...{ type: 'retime' as const, file: await this.open(record), soundFrom, retiming: parseRetiming(retiming) },
        ...{ fps: frameRate.numerator / frameRate.denominator, target },
      });
      const made = await readStored(target.folder, target.name);
      if (!made) throw new Error('The browser removed the copy. Free some disk space and try again.');
      return await this.adoptSound(projectId, new File([made], retimedName(record.fileName, retiming, extension), { type: extension === 'mp4' ? 'video/mp4' : 'audio/wav' }));
    } finally {
      await removeStored(target.folder, target.name).catch(() => undefined);
    }
  }

  /** The quiet moments in a sound. The preview and the export ask for the same ones, so both get quieter at the same time. */
  async pauses(assetId: string): Promise<AudioAnalysis['silenceRanges']> {
    const record = await this.record(assetId);
    const audio = await this.audio(record);
    if (!audio) return [];
    const quietDb = quietLevel(audio.peaks.reduce((most, value) => Math.max(most, value), 0));
    if (quietDb >= -30) return audio.silenceRanges;
    let found = this.quiet.get(record.sha256);
    if (!found) {
      found = this.open(record).then(async (file) => (await runTask({ type: 'analyse', file, quietDb }))?.silenceRanges ?? []);
      this.quiet.set(record.sha256, found);
      found.catch(() => this.quiet.delete(record.sha256));
    }
    return found;
  }

  async measureSound(parts: SoundPart[]): Promise<(Loudness | null)[]> {
    const measured: (Loudness | null)[] = [];
    for (const assetId of new Set(parts.map((part) => part.assetId))) {
      const places = parts.flatMap((part, i) => (part.assetId === assetId ? [i] : []));
      const found = await runTask({ type: 'measure', file: await this.open(await this.record(assetId)), parts: places.map((i) => parts[i]!) });
      places.forEach((place, i) => (measured[place] = found[i]!));
    }
    return measured;
  }

  async matchSound(assetId: string, otherId: string, near: number): Promise<number | null> {
    const [first, second] = await Promise.all([this.record(assetId), this.record(otherId)]);
    if (!first.hasAudio || !second.hasAudio) return null;
    return runTask({ type: 'match', file: await this.open(first), other: await this.open(second), near });
  }

  async beats(assetId: string) {
    return runTask({ type: 'beats', file: await this.open(await this.record(assetId)) });
  }

  async fileFor(assetId: string): Promise<{ file: File; hasAudio: boolean; kind: MediaFacts['kind'] }> {
    const record = await this.record(assetId);
    return { file: await this.open(record), hasAudio: record.hasAudio, kind: record.kind };
  }

  /** Whether any project still has this content. */
  async keeps(sha256: string): Promise<boolean> {
    return (await readAll<MediaRecord>('media')).some((record) => record.sha256 === sha256);
  }

  async deleteProject(projectId: string): Promise<void> {
    const all = await readAll<MediaRecord>('media');
    const own = all.filter((record) => record.projectId === projectId);
    const shared = new Set(all.filter((record) => record.projectId !== projectId).map((record) => record.sha256));
    const hashes = own.map((record) => record.sha256).filter((hash) => !shared.has(hash));
    await deleteValues('media', own.map((record) => record.id));
    await deleteValues('frames', hashes);
    await deleteValues('analysis', hashes);
    for (const { id, source } of own) {
      this.forgetUrl(id);
      await this.release(source);
    }
  }

  /** The same media under new ids in another project. Both read the same stored files. */
  async copyProject(from: string, to: string, ids: ReadonlyMap<string, string>): Promise<void> {
    for (const record of await readAll<MediaRecord>('media')) {
      const id = record.projectId === from ? ids.get(record.id) : undefined;
      if (id) await writeValue('media', id, { ...record, id, projectId: to });
    }
  }

  /** Removes a stored file, unless a copy of the project still plays it. Call this after the record is gone. */
  private async release(source: Source | null | undefined): Promise<void> {
    if (source?.type !== 'copy') return;
    const used = (await readAll<MediaRecord>('media')).some((record) => record.source?.type === 'copy' && record.source.name === source.name);
    if (!used) await removeStored(FOLDER, source.name);
  }

  private async record(assetId: string): Promise<MediaRecord> {
    const record = await readValue<MediaRecord>('media', assetId);
    if (!record) throw new Error('That media is no longer in this browser. Locate the file again.');
    return record;
  }

  private async open(record: MediaRecord): Promise<File> {
    const file = await openSource(record);
    if (!file) throw new Error(`Media is offline: ${record.fileName}. Locate it, or remove its clips.`);
    return file;
  }

  private async view({ source, hasAudio: _hasAudio, ...record }: MediaRecord): Promise<LocalMediaAsset> {
    const file = await openSource({ source });
    if (!file) return { ...record, bindingStatus: 'missing', previewUrl: '' };
    const known = this.urls.get(record.id);
    if (known?.key === record.sha256) return { ...record, bindingStatus: 'available', previewUrl: known.url };
    this.forgetUrl(record.id);
    const url = URL.createObjectURL(file.type ? file : new File([file], record.fileName, { type: record.mimeType }));
    this.urls.set(record.id, { url, key: record.sha256 });
    return { ...record, bindingStatus: 'available', previewUrl: url };
  }

  private forgetUrl(assetId: string): void {
    const known = this.urls.get(assetId);
    if (known) URL.revokeObjectURL(known.url);
    this.urls.delete(assetId);
  }

  private async adopt(projectId: string, id: string, { file, handle }: PickedFile, facts: MediaFacts): Promise<LocalMediaAsset> {
    const previous = await readValue<MediaRecord>('media', id);
    const { quota = 0, usage = 0 } = await navigator.storage.estimate();
    const fits = quota - usage > file.size + RESERVE;
    const copy = !(handle && (file.size > COPY_LIMIT || !fits));
    if (copy && !fits) throw new Error(STORAGE_FULL);
    const name = `${id}-${Date.now()}`;
    let sha256: string;
    try {
      ({ sha256 } = await runTask({ type: 'store', file, target: copy ? { folder: FOLDER, name } : null }));
    } catch (error) {
      if (copy) await removeStored(FOLDER, name).catch(() => undefined);
      throw error;
    }
    const record: MediaRecord = {
      id,
      projectId,
      locality: 'LOCAL_ONLY',
      fileName: file.name,
      mimeType: file.type || mimeOf(file.name),
      kind: facts.kind,
      sizeBytes: file.size,
      sha256,
      width: facts.width,
      height: facts.height,
      durationSeconds: facts.durationSeconds,
      frameRate: facts.frameRate,
      codec: facts.codec,
      hasAudio: facts.hasAudio,
      probedAt: new Date().toISOString(),
      source: copy ? { type: 'copy', name } : { type: 'original', handle: handle!, lastModified: file.lastModified },
    };
    try {
      await writeValue('media', id, record);
    } catch (error) {
      if (copy) await removeStored(FOLDER, name).catch(() => undefined);
      throw error;
    }
    await this.release(previous?.source).catch(() => undefined);
    return this.view(record);
  }

  /** The pauses of quiet recordings, by content. */
  private readonly quiet = new Map<string, Promise<AudioAnalysis['silenceRanges']>>();

  /** One soundtrack at a time: each is decoded from start to end. */
  private audio(record: MediaRecord): Promise<AudioAnalysis | null> {
    if (!record.hasAudio) return Promise.resolve(null);
    let work = this.analysing.get(record.sha256);
    if (!work) {
      work = (async () => {
        const known = await readValue<AudioAnalysis>('analysis', record.sha256);
        if (known) return known;
        const run = this.queue.then(async () => runTask({ type: 'analyse', file: await this.open(record) }));
        this.queue = run.catch(() => undefined);
        const analysis = await run;
        if (analysis) await writeValue('analysis', record.sha256, analysis);
        return analysis;
      })().finally(() => this.analysing.delete(record.sha256));
      this.analysing.set(record.sha256, work);
    }
    return work;
  }

  private readonly frameUrls = new Map<string, string[]>();

  private indexView(record: MediaRecord, frames: FrameSamples, audio: AudioAnalysis | null): LocalMediaIndexView {
    let urls = this.frameUrls.get(record.sha256);
    if (!urls) this.frameUrls.set(record.sha256, (urls = frames.pictures.map((picture) => URL.createObjectURL(picture))));
    const durationSeconds = record.durationSeconds ?? 0;
    const silenceRanges = audio?.silenceRanges ?? [];
    const shared = {
      version: 1 as const,
      assetId: record.id,
      durationSeconds,
      silenceRanges,
      keepRanges: keepRanges(durationSeconds, silenceRanges),
      indexedAt: record.probedAt,
      isMockTranscript: true,
    };
    return {
      ...shared,
      frameCount: urls.length,
      framePreviewUrls: urls,
      portableIndex: {
        ...shared,
        width: record.width,
        height: record.height,
        frameRate: record.frameRate,
        codec: record.codec,
        frames: frames.times.map((timeSeconds, i) => ({ timeSeconds, frameKey: `frame/${record.id}/${i}` })),
      },
    };
  }
}

async function inspect(file: File): Promise<MediaFacts> {
  const kind = kindOf(file.name);
  if (!kind) throw new Error('This file type is not supported. Use MP4, MOV, MKV, WebM, MP3, WAV, AAC, M4A, FLAC, PNG, JPEG, WebP or GIF.');
  if (file.size === 0) throw new Error('The file is empty.');
  return runTask({ type: 'probe', file, kind });
}

async function openSource({ source }: { source: Source | null }): Promise<File | null> {
  if (!source) return null;
  if (source.type === 'copy') return readStored(FOLDER, source.name);
  try {
    const handle: PermissionHandle = source.handle;
    if (handle.queryPermission && (await handle.queryPermission({ mode: 'read' })) !== 'granted') return null;
    const file = await handle.getFile();
    // Changed content would no longer match its clips, so it has to be located again and confirmed.
    return file.lastModified === source.lastModified ? file : null;
  } catch {
    return null;
  }
}

function missingRecord(projectId: string, asset: LocalContentAsset): MediaRecord {
  return {
    ...asset,
    projectId,
    locality: 'LOCAL_ONLY',
    sizeBytes: 0,
    frameRate: null,
    codec: null,
    probedAt: new Date().toISOString(),
    hasAudio: asset.kind !== 'IMAGE',
    source: null,
  };
}
