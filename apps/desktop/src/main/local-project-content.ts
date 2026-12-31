import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import {
  DEFAULT_COMPOSITION_FPS,
  DEFAULT_STILL_DURATION,
  rationalSeconds,
  TextTitles,
  TimelineMarkers,
  ClipEffects,
  clipSpeed,
  type ClipView,
  type CommandPayload,
  type CompositionView,
  type RationalTime,
  type TrackKind,
  type TrackRole,
  type TrackView,
} from '@acp/contracts';
import { DEFAULT_FRAME_SHAPE, frameShape, type FrameSize } from '@acp/media-local';
import type { ProjectVersionView } from '@acp/ui';
import { assertLocalProjectId, LocalProjectError, type LocalProjectStore } from './local-projects';
import {
  applyAddTrack,
  applyLinkClips,
  applyLinkedMove,
  applyLinkedRemove,
  applyLinkedSplit,
  applyLinkedTrim,
  applyRemoveTrack,
  applyRenameTrack,
  applyReorderTracks,
  applyRepairLinks,
  applySetClipEffects,
  applySetTrackState,
  applyUnlinkClips,
  assertSourceBounds,
  findClip,
  parseAddTrackPayload,
  parseLinkClipsPayload,
  parseLinkGroups,
  parseRemoveTrackPayload,
  parseRenameTrackPayload,
  parseReorderTracksPayload,
  parseSetClipEffectsPayload,
  parseSetTrackStatePayload,
  parseGroup,
  parseStoredEffects,
  parseUnlinkClipsPayload,
  parseSetCaptionsPayload,
  restoreInverse,
  withCaptions,
  restoreTimeline,
  shiftTimed,
  sourceEndOf,
  splitEffects,
  withMarkers,
  withTitles,
  syncLinkedClipIds,
} from './local-timeline-ops';
import { applyEditActions, parseEditBatchPayload } from './local-edit-batch';
import { applySetVisuals, parseSetVisualsPayload } from './local-visuals';
import { applySetFrame, parseProjectFormat, parseSetFramePayload, withFormat, withFrameSize } from './local-frame-shape';
import { applyLogo, parseLogoCorner } from './local-logo';
import { type LocalVersions, MAX_VERSIONS, parseVersionName, parseVersions, withVersion } from './local-versions';
import { ZERO, addRational, compareRational, subtractRational, toSourceTime, toTimelineTime } from './local-rational';

export const LOCAL_CONTENT_SCHEMA_VERSION = 1;
export const LOCAL_JOURNAL_SCHEMA_VERSION = 1;
export const LOCAL_CHECKPOINT_SCHEMA_VERSION = 1;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface LocalContentAsset {
  id: string;
  kind: 'VIDEO' | 'AUDIO' | 'IMAGE';
  fileName: string;
  mimeType: string;
  sha256: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
}

export interface LocalLinkGroup {
  id: string;
  clipIds: string[];
}

export interface LocalProjectContent {
  schemaVersion: 1;
  projectId: string;
  revision: number;
  composition: CompositionView;
  assets: LocalContentAsset[];
  linkGroups: LocalLinkGroup[];
}

export type LocalJournalCommandType =
  | 'AddClip'
  | 'RecordLocalAssets'
  | 'MoveClip'
  | 'TrimClip'
  | 'SplitClip'
  | 'RemoveClip'
  | 'AddTrack'
  | 'RenameTrack'
  | 'ReorderTracks'
  | 'RemoveTrack'
  | 'LinkClips'
  | 'UnlinkClips'
  | 'RepairLinks'
  | 'SetClipEffects'
  | 'SetTrackState'
  | 'ApplyEditBatch'
  | 'SetCaptions'
  | 'Undo'
  | 'Redo';

export const UNDOABLE_COMMANDS: readonly LocalJournalCommandType[] = [
  'AddClip',
  'MoveClip',
  'TrimClip',
  'SplitClip',
  'RemoveClip',
  'AddTrack',
  'RenameTrack',
  'ReorderTracks',
  'RemoveTrack',
  'LinkClips',
  'UnlinkClips',
  'RepairLinks',
  'SetClipEffects',
  'SetTrackState',
  'ApplyEditBatch',
  'SetCaptions',
];

/** Committing a control without changing it must not add an undo step that does nothing. */
const SKIP_WHEN_UNCHANGED: readonly LocalJournalCommandType[] = ['SetClipEffects', 'SetTrackState'];

/** Initial retention policy: keep the full committed journal. No numeric history cap is applied. */
export const LOCAL_HISTORY_RETENTION_POLICY = 'retain-all-committed-operations' as const;

export interface LocalJournalOperation {
  id: string;
  status: 'staged' | 'committed';
  commandType: LocalJournalCommandType;
  payload: Record<string, unknown>;
  inverse: Record<string, unknown> | null;
  baseRevision: number;
  revision: number;
  nextContent: LocalProjectContent;
}

export interface LocalProjectJournal {
  schemaVersion: 1;
  projectId: string;
  checkpointId: string | null;
  operations: LocalJournalOperation[];
  undoStack: string[];
  redoStack: string[];
}

export interface LocalProjectCheckpoint {
  schemaVersion: 1;
  projectId: string;
  id: string;
  status: 'complete';
  createdAt: string;
  contentRevision: number;
  content: LocalProjectContent;
  operations: LocalJournalOperation[];
  undoStack: string[];
  redoStack: string[];
}

export interface LocalHistoryView {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  revision: number;
  retentionPolicy: typeof LOCAL_HISTORY_RETENTION_POLICY;
}

export interface LocalAddClipResult {
  content: LocalProjectContent;
  clipId: string;
  revision: number;
}

export interface LocalContentFs {
  mkdir(path: string, options?: { recursive?: boolean }): Promise<void>;
  readFile(path: string, encoding: 'utf8'): Promise<string>;
  writeSynced(path: string, data: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string, options?: { recursive?: boolean; force?: boolean }): Promise<void>;
  stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean }>;
  syncDir(path: string): Promise<void>;
}

const nodeFs: LocalContentFs = {
  mkdir: (path, options) => fs.mkdir(path, options).then(() => undefined),
  readFile: (path, encoding) => fs.readFile(path, encoding),
  async writeSynced(path, data) {
    const handle = await fs.open(path, 'w');
    try {
      await handle.writeFile(data, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
  },
  rename: renameWithRetry,
  rm: (path, options) => fs.rm(path, options),
  stat: (path) => fs.stat(path),
  async syncDir(path) {
    try {
      const handle = await fs.open(path, 'r');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
    } catch {
      // Directory fsync is unavailable on some platforms, including many Windows setups.
    }
  },
};

/** Antivirus and indexers briefly lock files on Windows, which would otherwise fail an edit that is safe to retry. */
export async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await fs.rename(from, to);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt === 4 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw error;
      await new Promise((done) => setTimeout(done, attempt * 25));
    }
  }
}

const projectQueues = new Map<string, Promise<unknown>>();

export class LocalProjectContentStore {
  /** Unsaved content of a project that has never been edited, kept so its ids match what the renderer was shown. */
  private readonly bootstraps = new Map<string, LocalProjectContent>();
  /**
   * The last journal and checkpoint read or written, keyed by their exact text. The files are still read every time, so
   * an outside change is noticed; only re-parsing the whole edit history on every edit is avoided. Cached operations are
   * shared and must never be mutated.
   */
  private journalCache: { projectId: string; raw: string; journal: LocalProjectJournal } | null = null;
  private checkpointCache: { projectId: string; raw: string; checkpoint: LocalProjectCheckpoint } | null = null;

  constructor(
    private readonly projects: LocalProjectStore,
    private readonly rootDir: string,
    private readonly io: LocalContentFs = nodeFs,
    private readonly createId: () => string = () => randomUUID(),
  ) {}

  async open(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      return this.readOrBootstrap(projectId);
    });
  }

  async recordImportedAssets(projectIdInput: unknown, assetsInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const assets = parseImportedAssets(assetsInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const nextAssets = mergeAssets(current.assets, assets);
      if (sameAssets(current.assets, nextAssets) && (await this.exists(this.contentPath(projectId)))) {
        return current;
      }
      const next: LocalProjectContent = {
        ...current,
        revision: current.revision + 1,
        assets: nextAssets,
      };
      await this.commit(
        projectId,
        current,
        next,
        {
          commandType: 'RecordLocalAssets',
          payload: { assetIds: assets.map((asset) => asset.id) },
          inverse: { type: 'RemoveLocalAssets', payload: { assetIds: assets.map((asset) => asset.id) } },
        },
        { kind: 'none' },
      );
      return this.readValidContent(projectId);
    });
  }

  async addClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalAddClipResult> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseAddClipPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyAddClip(current, payload, this.createId);
      await this.commit(
        projectId,
        current,
        applied.content,
        {
          commandType: 'AddClip',
          payload: { ...(payload as unknown as Record<string, unknown>), clipId: applied.clipId },
          inverse: { type: 'RemoveClip', payload: { clipId: applied.clipId } },
        },
        { kind: 'edit' },
      );
      const content = await this.readValidContent(projectId);
      return { content, clipId: applied.clipId, revision: content.revision };
    });
  }

  async moveClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'MoveClip', payloadInput, parseMoveClipPayload, (current, payload) =>
      applyLinkedMove(current, payload, applyMoveClip),
    );
  }

  async trimClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'TrimClip', payloadInput, parseTrimClipPayload, (current, payload) =>
      applyLinkedTrim(current, payload, applyTrimClip),
    );
  }

  async splitClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseSplitClipPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyLinkedSplit(current, payload, this.createId, applySplitClip);
      await this.commit(
        projectId,
        current,
        applied.content,
        {
          commandType: 'SplitClip',
          payload: {
            ...payload,
            rightClipId: applied.rightClipId,
            ...(applied.rightGroupId
              ? { partnerRightClipIds: applied.partnerRightClipIds, rightGroupId: applied.rightGroupId }
              : {}),
          } as unknown as Record<string, unknown>,
          inverse: applied.inverse,
        },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async removeClip(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'RemoveClip', payloadInput, parseRemoveClipPayload, (current, payload) =>
      applyLinkedRemove(current, payload, applyRemoveClip),
    );
  }

  async addTrack(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseAddTrackPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyAddTrack(current, payload, this.createId);
      await this.commit(
        projectId,
        current,
        applied.content,
        { commandType: 'AddTrack', payload: { ...payload, trackId: applied.trackId }, inverse: applied.inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async renameTrack(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'RenameTrack', payloadInput, parseRenameTrackPayload, applyRenameTrack);
  }

  async reorderTracks(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'ReorderTracks', payloadInput, parseReorderTracksPayload, applyReorderTracks);
  }

  async removeTrack(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'RemoveTrack', payloadInput, parseRemoveTrackPayload, applyRemoveTrack);
  }

  async linkClips(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseLinkClipsPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyLinkClips(current, payload, this.createId);
      await this.commit(
        projectId,
        current,
        applied.content,
        { commandType: 'LinkClips', payload: { ...payload, groupId: applied.groupId }, inverse: applied.inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async unlinkClips(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'UnlinkClips', payloadInput, parseUnlinkClipsPayload, applyUnlinkClips);
  }

  async repairLinks(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = applyRepairLinks(current);
      await this.commit(
        projectId,
        current,
        applied.content,
        { commandType: 'RepairLinks', payload: {}, inverse: applied.inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async setClipEffects(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'SetClipEffects', payloadInput, parseSetClipEffectsPayload, applySetClipEffects);
  }

  async setTrackState(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'SetTrackState', payloadInput, parseSetTrackStatePayload, applySetTrackState);
  }

  /** Applies every action or none, as one journal entry and one undo step. */
  async applyBatch(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'ApplyEditBatch', payloadInput, parseEditBatchPayload, (current, payload) => {
      if (payload.baseRevision !== current.revision) {
        throw new LocalProjectError('The timeline changed after this edit was prepared. Nothing was applied, so make the request again.', 'INVALID_INPUT');
      }
      const next = applyEditActions(current, payload.actions, this.createId);
      const inverse = restoreInverse(current);
      const text = payload.actions.some((action) => action.type === 'AddText' || action.type === 'RemoveText');
      return {
        content: { ...next, revision: current.revision + 1 },
        inverse: text ? { ...inverse, payload: { ...(inverse.payload as object), titles: current.composition.titles ?? [] } } : inverse,
      };
    });
  }

  /** Gives a new project its shape, size and frame rate. The defaults write nothing. */
  async startWithFormat(projectIdInput: unknown, formatInput: unknown): Promise<LocalProjectContent> {
    const format = parseProjectFormat(formatInput);
    return this.start(projectIdInput, (empty) => withFormat(empty, format));
  }

  /** Fills a new project with the timeline of another one. `content` already has media ids of its own. */
  async startAsCopy(projectIdInput: unknown, content: LocalProjectContent): Promise<LocalProjectContent> {
    return this.start(projectIdInput, ({ projectId }) => ({ ...content, projectId }));
  }

  /** This is part of creating the project, so it is recorded but is not an undo step. */
  private async start(projectIdInput: unknown, fill: (empty: LocalProjectContent) => LocalProjectContent): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      if (current.revision !== 0) throw new LocalProjectError('This project was already started.', 'INVALID_INPUT');
      const filled = fill(current);
      if (JSON.stringify(filled.composition) === JSON.stringify(current.composition) && filled.assets.length === 0) return current;
      await this.commit(
        projectId,
        current,
        { ...filled, revision: 1 },
        // The journal format is fixed. This record type is the one for changes that are not undo steps.
        { commandType: 'RecordLocalAssets', payload: { assetIds: [] }, inverse: { type: 'RemoveLocalAssets', payload: { assetIds: [] } } },
        { kind: 'none' },
      );
      return this.readValidContent(projectId);
    });
  }

  /**
   * Changes the shape of the video, how clips fill it, or both, as one undo step. The journal format has no record type
   * for this, so it is stored as an edit batch without actions. Undo and redo use the recorded results, not the actions.
   */
  async setFrame(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseSetFramePayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      if (payload.baseRevision !== current.revision) throw new LocalProjectError('The timeline changed at the same time. Choose the shape again.', 'INVALID_INPUT');
      const content = applySetFrame(current, payload);
      if (JSON.stringify(content.composition) === JSON.stringify(current.composition)) return current;
      await this.commit(
        projectId,
        current,
        content,
        { commandType: 'ApplyEditBatch', payload: { baseRevision: payload.baseRevision, actions: [] }, inverse: restoreInverse(current) },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async versions(projectIdInput: unknown): Promise<ProjectVersionView[]> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      return versionViews(await this.readVersions(projectId));
    });
  }

  /** Keeps the whole timeline under a name, next to the journal. The history goes on as before. */
  async saveVersion(projectIdInput: unknown, nameInput: unknown): Promise<ProjectVersionView[]> {
    const projectId = assertLocalProjectId(projectIdInput);
    const name = parseVersionName(nameInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const content = await this.readOrBootstrap(projectId);
      const saved = await this.readVersions(projectId);
      if (saved.versions.length >= MAX_VERSIONS) throw new LocalProjectError(`A project can have ${MAX_VERSIONS} saved versions. Delete one first.`, 'INVALID_INPUT');
      saved.versions.push({ id: this.createId(), name, createdAt: new Date().toISOString(), content });
      return this.writeVersions(projectId, saved);
    });
  }

  async removeVersion(projectIdInput: unknown, versionId: unknown): Promise<ProjectVersionView[]> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      const saved = await this.readVersions(projectId);
      return this.writeVersions(projectId, { ...saved, versions: saved.versions.filter((version) => version.id !== versionId) });
    });
  }

  /** Puts a saved version on the timeline as one undo step, stored like a change of shape. */
  async restoreVersion(projectIdInput: unknown, versionId: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const version = (await this.readVersions(projectId)).versions.find((item) => item.id === versionId);
      if (!version) throw new LocalProjectError('That version is no longer there.', 'NOT_FOUND');
      const content = withVersion(current, version);
      if (JSON.stringify(content.composition) === JSON.stringify(current.composition)) return current;
      return this.replace(projectId, current, content);
    });
  }

  /** The logo in a corner over the whole video, as one undo step. */
  async placeLogo(projectIdInput: unknown, assetId: string, cornerInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const corner = parseLogoCorner(cornerInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      return this.replace(projectId, current, { ...applyLogo(current, assetId, corner, this.createId), revision: current.revision + 1 });
    });
  }

  /** Stored like a change of shape, because the journal format has no record type for it. */
  private async replace(projectId: string, current: LocalProjectContent, content: LocalProjectContent): Promise<LocalProjectContent> {
    const inverse = restoreInverse(current);
    const { titles = [], markers = [] } = current.composition;
    await this.commit(
      projectId,
      current,
      content,
      {
        commandType: 'ApplyEditBatch',
        payload: { baseRevision: current.revision, actions: [] },
        inverse: { ...inverse, payload: { ...(inverse.payload as object), titles, markers } },
      },
      { kind: 'edit' },
    );
    return this.readValidContent(projectId);
  }

  /**
   * Text on the video and the look of several clips, as one undo step. Stored like a change of shape, because the journal
   * format has no record type for it either.
   */
  async setVisuals(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parseSetVisualsPayload(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      if (payload.baseRevision !== current.revision) throw new LocalProjectError('The timeline changed at the same time. Try that again.', 'INVALID_INPUT');
      const { content, inverse } = applySetVisuals(current, payload, this.createId);
      if (JSON.stringify(content.composition) === JSON.stringify(current.composition)) return current;
      await this.commit(
        projectId,
        current,
        content,
        { commandType: 'ApplyEditBatch', payload: { baseRevision: payload.baseRevision, actions: [] }, inverse },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  /** Captions for several clips as one journal entry and one undo step. */
  async setCaptions(projectIdInput: unknown, payloadInput: unknown): Promise<LocalProjectContent> {
    return this.applyEdit(projectIdInput, 'SetCaptions', payloadInput, parseSetCaptionsPayload, (current, payload) => {
      if (payload.baseRevision !== current.revision) {
        throw new LocalProjectError('The timeline changed after these captions were prepared. Nothing was applied, so make the request again.', 'INVALID_INPUT');
      }
      return { content: { ...withCaptions(current, payload.clips), revision: current.revision + 1 }, inverse: restoreInverse(current) };
    });
  }

  async undo(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const journal = await this.readCombinedJournal(projectId);
      const operationId = journal.undoStack.at(-1);
      if (!operationId) throw new LocalProjectError('There is nothing to undo.', 'INVALID_INPUT');
      const operation = journal.operations.find((item) => item.id === operationId && item.status === 'committed');
      if (!operation?.inverse) throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
      const undone = applyInverse(current, operation.inverse, this.createId);
      const next = operation.commandType === 'ApplyEditBatch' ? withFrameSize(undone, frameSizeBefore(journal, operation) ?? undone.composition) : undone;
      next.revision = current.revision + 1;
      await this.commit(
        projectId,
        current,
        next,
        {
          commandType: 'Undo',
          payload: { operationId },
          inverse: { type: operation.commandType, payload: operation.payload },
        },
        { kind: 'undo', operationId },
      );
      return this.readValidContent(projectId);
    });
  }

  async redo(projectIdInput: unknown): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const journal = await this.readCombinedJournal(projectId);
      const operationId = journal.redoStack.at(-1);
      if (!operationId) throw new LocalProjectError('There is nothing to redo.', 'INVALID_INPUT');
      const operation = journal.operations.find((item) => item.id === operationId && item.status === 'committed');
      if (!operation) throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
      const next = reapplyOperation(current, operation, this.createId);
      next.revision = current.revision + 1;
      await this.commit(
        projectId,
        current,
        next,
        {
          commandType: 'Redo',
          payload: { operationId },
          inverse: operation.inverse,
        },
        { kind: 'redo', operationId },
      );
      return this.readValidContent(projectId);
    });
  }

  async history(projectIdInput: unknown): Promise<LocalHistoryView> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const content = await this.readOrBootstrap(projectId);
      const journal = await this.readCombinedJournal(projectId);
      return {
        canUndo: journal.undoStack.length > 0,
        canRedo: journal.redoStack.length > 0,
        undoCount: journal.undoStack.length,
        redoCount: journal.redoStack.length,
        revision: content.revision,
        retentionPolicy: LOCAL_HISTORY_RETENTION_POLICY,
      };
    });
  }

  private async applyEdit<T>(
    projectIdInput: unknown,
    commandType: LocalJournalCommandType,
    payloadInput: unknown,
    parse: (value: unknown) => T,
    apply: (current: LocalProjectContent, payload: T) => { content: LocalProjectContent; inverse: Record<string, unknown> },
  ): Promise<LocalProjectContent> {
    const projectId = assertLocalProjectId(projectIdInput);
    const payload = parse(payloadInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const current = await this.readOrBootstrap(projectId);
      const applied = apply(current, payload);
      if (SKIP_WHEN_UNCHANGED.includes(commandType) && JSON.stringify(applied.content.composition) === JSON.stringify(current.composition)) return current;
      await this.commit(
        projectId,
        current,
        applied.content,
        {
          commandType,
          payload: payload as unknown as Record<string, unknown>,
          inverse: applied.inverse,
        },
        { kind: 'edit' },
      );
      return this.readValidContent(projectId);
    });
  }

  async checkpoint(projectIdInput: unknown): Promise<LocalProjectCheckpoint> {
    const projectId = assertLocalProjectId(projectIdInput);
    return this.serial(projectId, async () => {
      await this.projects.get(projectId);
      await this.recover(projectId);
      const content = await this.readOrBootstrap(projectId);
      const combined = await this.readCombinedJournal(projectId);
      if (combined.operations.some((operation) => operation.status !== 'committed')) {
        throw new LocalProjectError('The local journal still has an unfinished edit and was not checkpointed.', 'WRITE_FAILED');
      }
      const checkpoint: LocalProjectCheckpoint = {
        schemaVersion: 1,
        projectId,
        id: this.createId(),
        status: 'complete',
        createdAt: new Date().toISOString(),
        contentRevision: content.revision,
        content,
        operations: combined.operations.filter((operation) => operation.status === 'committed'),
        undoStack: [...combined.undoStack],
        redoStack: [...combined.redoStack],
      };
      const previousCheckpoint = (await this.exists(this.checkpointPath(projectId)))
        ? await this.io.readFile(this.checkpointPath(projectId), 'utf8')
        : null;
      const previousJournal = (await this.exists(this.journalPath(projectId)))
        ? await this.io.readFile(this.journalPath(projectId), 'utf8')
        : null;
      try {
        if (previousCheckpoint != null) {
          try {
            parseCheckpoint(previousCheckpoint, projectId);
            await this.io.writeSynced(this.previousCheckpointPath(projectId), previousCheckpoint);
          } catch {
            // A corrupt leftover checkpoint is replaced only when the live journal is still complete.
          }
        }
        await this.writePendingCheckpoint(projectId, checkpoint);
        parseCheckpoint(await this.io.readFile(this.pendingCheckpointPath(projectId), 'utf8'), projectId);
        await this.writeCheckpoint(projectId, checkpoint);
        await this.writeJournal(projectId, {
          schemaVersion: 1,
          projectId,
          checkpointId: checkpoint.id,
          operations: [],
          undoStack: checkpoint.undoStack,
          redoStack: checkpoint.redoStack,
        });
        await this.io.rm(this.pendingCheckpointPath(projectId), { force: true }).catch(() => undefined);
        await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
        return parseCheckpoint(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
      } catch (error) {
        if (previousCheckpoint != null) {
          await this.io.writeSynced(this.checkpointPath(projectId), previousCheckpoint).catch(() => undefined);
        } else if (await this.exists(this.checkpointPath(projectId))) {
          const live = await this.io.readFile(this.checkpointPath(projectId), 'utf8').catch(() => null);
          if (live) {
            try {
              parseCheckpoint(live, projectId);
            } catch {
              await this.io.rm(this.checkpointPath(projectId), { force: true }).catch(() => undefined);
            }
          }
        }
        if (previousJournal != null) await this.io.writeSynced(this.journalPath(projectId), previousJournal).catch(() => undefined);
        await this.io.rm(this.pendingCheckpointPath(projectId), { force: true }).catch(() => undefined);
        await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
        if (error instanceof LocalProjectError) throw error;
        throw new LocalProjectError('The local checkpoint could not be saved. The previous state was preserved.', 'WRITE_FAILED');
      }
    });
  }

  async recover(projectIdInput: unknown): Promise<LocalProjectContent | null> {
    const projectId = assertLocalProjectId(projectIdInput);
    await this.recoverCheckpoint(projectId);
    const journal = await this.readJournalIfPresent(projectId);
    if (!journal) {
      const checkpoint = await this.readCheckpointIfValid(projectId);
      if (!(await this.exists(this.contentPath(projectId))) && checkpoint) {
        await this.writeContent(projectId, checkpoint.content);
        return checkpoint.content;
      }
      return (await this.exists(this.contentPath(projectId))) ? this.readValidContent(projectId) : null;
    }

    let content = (await this.exists(this.contentPath(projectId))) ? await this.readValidContent(projectId) : null;
    if (!content) {
      const checkpoint = await this.readCheckpointIfValid(projectId);
      if (checkpoint && journal.checkpointId === checkpoint.id) {
        await this.writeContent(projectId, checkpoint.content);
        content = checkpoint.content;
      }
      // Every committed operation records its result, so a lost content file must not reopen as an empty timeline.
      const last = journal.operations.filter((operation) => operation.status === 'committed').at(-1);
      if (last && last.revision > (content?.revision ?? 0)) {
        await this.writeContent(projectId, last.nextContent);
        content = last.nextContent;
      }
    }
    let changed = false;
    for (const [index, operation] of journal.operations.entries()) {
      if (operation.status !== 'staged') continue;
      if (content && content.revision === operation.revision) {
        journal.operations[index] = { ...operation, status: 'committed' };
        changed = true;
        continue;
      }
      const baseRevision = content?.revision ?? 0;
      if (baseRevision !== operation.baseRevision) {
        throw new LocalProjectError('This local project has an interrupted edit that could not be recovered safely. Files were left unchanged.', 'WRITE_FAILED');
      }
      parseContent(JSON.stringify(operation.nextContent), projectId);
      await this.writeContent(projectId, operation.nextContent);
      content = operation.nextContent;
      journal.operations[index] = { ...operation, status: 'committed' };
      changed = true;
    }
    if (changed) {
      applyRecoveredHistory(journal);
      await this.writeJournal(projectId, journal);
    }
    return content;
  }

  private async commit(
    projectId: string,
    current: LocalProjectContent,
    next: LocalProjectContent,
    operation: Pick<LocalJournalOperation, 'commandType' | 'payload' | 'inverse'>,
    history: HistoryChange,
  ): Promise<void> {
    parseContent(JSON.stringify(next), projectId);
    const journal = (await this.readJournalIfPresent(projectId)) ?? emptyJournal(projectId);
    const staged: LocalJournalOperation = {
      id: this.createId(),
      status: 'staged',
      commandType: operation.commandType,
      payload: operation.payload,
      inverse: operation.inverse,
      baseRevision: current.revision,
      revision: next.revision,
      nextContent: next,
    };
    const previousJournal = copyJournal(journal);
    journal.operations.push(staged);
    try {
      await this.writeJournal(projectId, journal);
      await this.writeContent(projectId, next);
      journal.operations[journal.operations.length - 1] = { ...staged, status: 'committed' };
      applyHistoryChange(journal, staged.id, history);
      await this.writeJournal(projectId, journal);
    } catch (error) {
      await this.writeJournal(projectId, previousJournal).catch(() => undefined);
      if (await this.exists(this.contentPath(projectId))) {
        const live = await this.io.readFile(this.contentPath(projectId), 'utf8').catch(() => null);
        if (live && current.revision > 0) {
          const parsed = safeParseContent(live, projectId);
          if (!parsed || parsed.revision !== current.revision) {
            await this.writeContent(projectId, current).catch(() => undefined);
          }
        } else if (current.revision === 0 && live) {
          await this.io.rm(this.contentPath(projectId), { force: true }).catch(() => undefined);
        }
      }
      if (error instanceof LocalProjectError) throw error;
      throw new LocalProjectError('The local edit could not be saved. The previous content was preserved.', 'WRITE_FAILED');
    }
  }

  private async readOrBootstrap(projectId: string): Promise<LocalProjectContent> {
    if (await this.exists(this.contentPath(projectId))) {
      this.bootstraps.delete(projectId);
      return this.readValidContent(projectId);
    }
    const bootstrap = this.bootstraps.get(projectId) ?? emptyContent(projectId, this.createId);
    this.bootstraps.set(projectId, bootstrap);
    return bootstrap;
  }

  private async readValidContent(projectId: string): Promise<LocalProjectContent> {
    return parseContent(await this.io.readFile(this.contentPath(projectId), 'utf8'), projectId);
  }

  private async readJournalIfPresent(projectId: string): Promise<LocalProjectJournal | null> {
    const path = this.journalPath(projectId);
    if (!(await this.exists(path))) return null;
    const raw = await this.io.readFile(path, 'utf8');
    if (this.journalCache?.projectId !== projectId || this.journalCache.raw !== raw) {
      this.journalCache = { projectId, raw, journal: parseJournal(raw, projectId) };
    }
    return copyJournal(this.journalCache.journal);
  }

  private async readCombinedJournal(projectId: string): Promise<LocalProjectJournal> {
    const live = (await this.readJournalIfPresent(projectId)) ?? emptyJournal(projectId);
    if (!live.checkpointId) return live;
    const checkpoint = await this.readRequiredCheckpoint(projectId, live.checkpointId);
    const operations = [...checkpoint.operations, ...live.operations];
    parseStack(live.undoStack, operations);
    parseStack(live.redoStack, operations);
    return {
      schemaVersion: 1,
      projectId,
      checkpointId: live.checkpointId,
      operations,
      undoStack: live.undoStack,
      redoStack: live.redoStack,
    };
  }

  private async recoverCheckpoint(projectId: string): Promise<void> {
    const pendingPath = this.pendingCheckpointPath(projectId);
    if (await this.exists(pendingPath)) {
      // Pending checkpoints are never adopted, even when they parse as complete.
      await this.io.rm(pendingPath, { force: true }).catch(() => undefined);
    }

    const journal = await this.readJournalIfPresent(projectId).catch(() => null);
    const current = await this.readCheckpointIfValid(projectId);
    const previous = await this.readPreviousCheckpointIfValid(projectId);

    if (!journal?.checkpointId) {
      if (await this.exists(this.checkpointPath(projectId))) {
        const raw = await this.io.readFile(this.checkpointPath(projectId), 'utf8');
        try {
          parseCheckpoint(raw, projectId);
        } catch {
          // Journal is still complete, so a corrupt checkpoint is not authoritative.
        }
      }
      return;
    }

    if (current && current.id === journal.checkpointId) {
      await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
      return;
    }

    if (previous && previous.id === journal.checkpointId) {
      await this.writeCheckpoint(projectId, previous);
      return;
    }

    let content: LocalProjectContent | null = null;
    if (await this.exists(this.contentPath(projectId))) {
      try {
        content = await this.readValidContent(projectId);
      } catch {
        content = null;
      }
      if (!content) {
        throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
      }
    }
    if (current && this.canAdoptSuccessorCheckpoint(journal, current, content)) {
      await this.writeJournal(projectId, {
        schemaVersion: 1,
        projectId,
        checkpointId: current.id,
        operations: [],
        undoStack: current.undoStack,
        redoStack: current.redoStack,
      });
      await this.io.rm(this.previousCheckpointPath(projectId), { force: true }).catch(() => undefined);
      return;
    }

    if (!(await this.exists(this.checkpointPath(projectId)))) {
      throw new LocalProjectError('This local project checkpoint is missing and the compacted journal was left unchanged.', 'CORRUPT');
    }
    parseCheckpoint(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
    throw new LocalProjectError('This local project checkpoint does not match the journal and was left unchanged.', 'CORRUPT');
  }

  private canAdoptSuccessorCheckpoint(
    journal: LocalProjectJournal,
    checkpoint: LocalProjectCheckpoint,
    content: LocalProjectContent | null,
  ): boolean {
    if (content && content.revision !== checkpoint.contentRevision) return false;
    if (journal.undoStack.join('\0') !== checkpoint.undoStack.join('\0')) return false;
    if (journal.redoStack.join('\0') !== checkpoint.redoStack.join('\0')) return false;
    const checkpointIds = new Set(checkpoint.operations.map((operation) => operation.id));
    return journal.operations.every((operation) => checkpointIds.has(operation.id));
  }

  private async readPreviousCheckpointIfValid(projectId: string): Promise<LocalProjectCheckpoint | null> {
    if (!(await this.exists(this.previousCheckpointPath(projectId)))) return null;
    try {
      return parseCheckpoint(await this.io.readFile(this.previousCheckpointPath(projectId), 'utf8'), projectId);
    } catch {
      return null;
    }
  }

  private async readCheckpointIfValid(projectId: string): Promise<LocalProjectCheckpoint | null> {
    if (!(await this.exists(this.checkpointPath(projectId)))) return null;
    try {
      return this.parseCheckpointOnce(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
    } catch {
      return null;
    }
  }

  private async readRequiredCheckpoint(projectId: string, checkpointId: string): Promise<LocalProjectCheckpoint> {
    if (!(await this.exists(this.checkpointPath(projectId)))) {
      throw new LocalProjectError('This local project checkpoint is missing and the compacted journal was left unchanged.', 'CORRUPT');
    }
    const checkpoint = this.parseCheckpointOnce(await this.io.readFile(this.checkpointPath(projectId), 'utf8'), projectId);
    if (checkpoint.id !== checkpointId) {
      throw new LocalProjectError('This local project checkpoint does not match the journal and was left unchanged.', 'CORRUPT');
    }
    return checkpoint;
  }

  private parseCheckpointOnce(raw: string, projectId: string): LocalProjectCheckpoint {
    if (this.checkpointCache?.projectId !== projectId || this.checkpointCache.raw !== raw) {
      this.checkpointCache = { projectId, raw, checkpoint: parseCheckpoint(raw, projectId) };
    }
    return this.checkpointCache.checkpoint;
  }

  private async writePendingCheckpoint(projectId: string, checkpoint: LocalProjectCheckpoint): Promise<void> {
    await this.io.writeSynced(this.pendingCheckpointPath(projectId), `${JSON.stringify(checkpoint, null, 2)}\n`);
  }

  private async writeCheckpoint(projectId: string, checkpoint: LocalProjectCheckpoint): Promise<void> {
    parseCheckpoint(JSON.stringify(checkpoint), projectId);
    await this.replaceFile(this.projectDir(projectId), 'checkpoint.json', `${JSON.stringify(checkpoint, null, 2)}\n`, (raw) => parseCheckpoint(raw, projectId));
  }

  private async readVersions(projectId: string): Promise<LocalVersions> {
    const path = join(this.projectDir(projectId), 'versions.json');
    return (await this.exists(path)) ? parseVersions(await this.io.readFile(path, 'utf8'), projectId) : { schemaVersion: 1, projectId, versions: [] };
  }

  private async writeVersions(projectId: string, saved: LocalVersions): Promise<ProjectVersionView[]> {
    await this.replaceFile(this.projectDir(projectId), 'versions.json', `${JSON.stringify(saved)}\n`, (raw) => parseVersions(raw, projectId));
    return versionViews(saved);
  }

  private async writeContent(projectId: string, content: LocalProjectContent): Promise<void> {
    await this.replaceFile(this.projectDir(projectId), 'content.json', `${JSON.stringify(content, null, 2)}\n`, (raw) => parseContent(raw, projectId));
  }

  private async writeJournal(projectId: string, journal: LocalProjectJournal): Promise<void> {
    const payload = serializeJournal(journal, projectId);
    await this.replaceFile(this.projectDir(projectId), 'journal.json', payload, (raw) => {
      if (raw !== payload) throw new LocalProjectError('The local edit could not be saved. The previous content was preserved.', 'WRITE_FAILED');
    });
    this.journalCache = { projectId, raw: payload, journal: copyJournal(journal) };
  }

  private async replaceFile(dir: string, name: string, payload: string, validate: (raw: string) => unknown): Promise<void> {
    const target = join(dir, name);
    const tempPath = join(dir, `${name}.${randomUUID()}.tmp`);
    const backupPath = join(dir, `${name}.${randomUUID()}.bak`);
    await this.io.writeSynced(tempPath, payload);
    validate(await this.io.readFile(tempPath, 'utf8'));
    try {
      await this.replaceAtomically(tempPath, target, backupPath);
      await this.io.syncDir(dir);
    } catch (error) {
      await this.io.rm(tempPath, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  private async replaceAtomically(tempPath: string, target: string, backupPath: string): Promise<void> {
    try {
      await this.io.rename(tempPath, target);
      return;
    } catch {
      // Windows cannot always rename over an existing file.
    }
    if (await this.exists(target)) await this.io.rename(target, backupPath);
    try {
      await this.io.rename(tempPath, target);
    } catch (error) {
      if (await this.exists(backupPath)) await this.io.rename(backupPath, target);
      throw error;
    }
    await this.io.rm(backupPath, { force: true }).catch(() => undefined);
  }

  private serial<T>(projectId: string, work: () => Promise<T>): Promise<T> {
    const key = resolve(this.projectDir(projectId));
    const next = (projectQueues.get(key) ?? Promise.resolve()).then(work, work);
    projectQueues.set(
      key,
      next.then(
        () => undefined,
        () => undefined,
      ),
    );
    return next;
  }

  private projectDir(projectId: string): string {
    const root = resolve(this.rootDir);
    const dir = resolve(root, projectId);
    if (dir !== root && !dir.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)) {
      throw new LocalProjectError('Invalid local project id', 'INVALID_INPUT');
    }
    return dir;
  }

  private contentPath(projectId: string): string {
    return join(this.projectDir(projectId), 'content.json');
  }

  private journalPath(projectId: string): string {
    return join(this.projectDir(projectId), 'journal.json');
  }

  private checkpointPath(projectId: string): string {
    return join(this.projectDir(projectId), 'checkpoint.json');
  }

  private pendingCheckpointPath(projectId: string): string {
    return join(this.projectDir(projectId), 'checkpoint.pending.json');
  }

  private previousCheckpointPath(projectId: string): string {
    return join(this.projectDir(projectId), 'checkpoint.prev.json');
  }

  private async exists(path: string): Promise<boolean> {
    try {
      await this.io.stat(path);
      return true;
    } catch {
      return false;
    }
  }
}

/** The newest first, without the timelines. */
const versionViews = ({ versions }: LocalVersions): ProjectVersionView[] => versions.map(({ id, name, createdAt }) => ({ id, name, createdAt })).reverse();

export function emptyContent(projectId: string, createId: () => string = () => randomUUID()): LocalProjectContent {
  return {
    schemaVersion: 1,
    projectId,
    revision: 0,
    composition: {
      id: createId(),
      name: 'Main',
      frameRate: DEFAULT_COMPOSITION_FPS,
      width: 1920,
      height: 1080,
      tracks: [
        emptyTrack(createId(), 'VIDEO', 'PRIMARY_VIDEO', 'V1', 0),
        emptyTrack(createId(), 'AUDIO', 'PRIMARY_AUDIO', 'A1', 1),
        emptyTrack(createId(), 'VIDEO', 'BROLL', 'V2 · B-roll', 2),
      ],
    },
    assets: [],
    linkGroups: [],
  };
}

function emptyTrack(id: string, kind: TrackKind, role: TrackRole, name: string, sortIndex: number): TrackView {
  return { id, kind, role, name, sortIndex, muted: false, locked: false, clips: [] };
}

function emptyJournal(projectId: string): LocalProjectJournal {
  return { schemaVersion: 1, projectId, checkpointId: null, operations: [], undoStack: [], redoStack: [] };
}

function copyJournal(journal: LocalProjectJournal): LocalProjectJournal {
  return { ...journal, operations: [...journal.operations], undoStack: [...journal.undoStack], redoStack: [...journal.redoStack] };
}

const serializedOperations = new WeakMap<LocalJournalOperation, string>();

/** Same JSON shape as before, one operation per line. Each operation is validated and serialized once, not on every edit. */
function serializeJournal(journal: LocalProjectJournal, projectId: string): string {
  const operations = journal.operations.map((operation) => {
    let text = serializedOperations.get(operation);
    if (text === undefined) {
      text = JSON.stringify(operation);
      parseJournalOperation(JSON.parse(text), projectId);
      serializedOperations.set(operation, text);
    }
    return text;
  });
  const checkpointId = journal.checkpointId && assertUuid(journal.checkpointId, 'This local project journal is corrupt and was left unchanged.');
  const parse = (stack: string[]) => (checkpointId ? parseStackIds(stack) : parseStack(stack, journal.operations));
  const header = JSON.stringify({ schemaVersion: 1, projectId, checkpointId, undoStack: parse(journal.undoStack), redoStack: parse(journal.redoStack) });
  return `${header.slice(0, -1)},"operations":[\n${operations.join(',\n')}\n]}\n`;
}

type HistoryChange =
  | { kind: 'none' }
  | { kind: 'edit' }
  | { kind: 'undo'; operationId: string }
  | { kind: 'redo'; operationId: string };

function applyHistoryChange(journal: LocalProjectJournal, stagedId: string, history: HistoryChange): void {
  if (history.kind === 'none') return;
  if (history.kind === 'edit') {
    journal.undoStack.push(stagedId);
    journal.redoStack = [];
    return;
  }
  if (history.kind === 'undo') {
    if (journal.undoStack.at(-1) !== history.operationId) {
      throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
    }
    journal.undoStack.pop();
    journal.redoStack.push(history.operationId);
    return;
  }
  if (journal.redoStack.at(-1) !== history.operationId) {
    throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
  }
  journal.redoStack.pop();
  journal.undoStack.push(history.operationId);
}

function applyRecoveredHistory(journal: LocalProjectJournal): void {
  for (const operation of journal.operations) {
    if (operation.status !== 'committed') continue;
    if (operation.commandType === 'Undo') {
      const operationId = typeof operation.payload.operationId === 'string' ? operation.payload.operationId.toLowerCase() : null;
      if (!operationId) continue;
      if (journal.undoStack.at(-1) === operationId) {
        journal.undoStack.pop();
        if (!journal.redoStack.includes(operationId)) journal.redoStack.push(operationId);
      }
      continue;
    }
    if (operation.commandType === 'Redo') {
      const operationId = typeof operation.payload.operationId === 'string' ? operation.payload.operationId.toLowerCase() : null;
      if (!operationId) continue;
      if (journal.redoStack.at(-1) === operationId) {
        journal.redoStack.pop();
        if (!journal.undoStack.includes(operationId)) journal.undoStack.push(operationId);
      }
      continue;
    }
    if (!UNDOABLE_COMMANDS.includes(operation.commandType)) continue;
    if (!journal.undoStack.includes(operation.id) && !journal.redoStack.includes(operation.id)) {
      journal.undoStack.push(operation.id);
      journal.redoStack = [];
    }
  }
}

export type LocalAddClipPayload = CommandPayload<'AddClip'> & { trackId?: string; label?: string; effects?: ClipEffects };

export function parseAddClipPayload(value: unknown): Omit<LocalAddClipPayload, 'trackKind'> & { trackKind?: TrackKind } {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid AddClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: ReturnType<typeof parseAddClipPayload> = { assetId: assertUuid(record.assetId, 'Invalid asset id') };
  if (record.trackId !== undefined) payload.trackId = assertUuid(record.trackId, 'Invalid track id');
  if (record.trackKind !== undefined || !payload.trackId) {
    const trackKind = record.trackKind === undefined ? 'VIDEO' : record.trackKind;
    if (trackKind !== 'VIDEO' && trackKind !== 'AUDIO') throw new LocalProjectError('Invalid track type', 'INVALID_INPUT');
    payload.trackKind = trackKind;
  }
  if (record.trackRole !== undefined) {
    if (!isTrackRole(record.trackRole)) throw new LocalProjectError('Invalid track identity', 'INVALID_INPUT');
    payload.trackRole = record.trackRole;
  }
  if (record.start !== undefined) payload.start = parseRational(record.start, 'Invalid timeline position');
  if (record.duration !== undefined) payload.duration = parseRational(record.duration, 'Invalid clip duration');
  if (record.inPoint !== undefined) payload.inPoint = parseRational(record.inPoint, 'Invalid clip in point');
  if (record.outPoint !== undefined) payload.outPoint = parseRational(record.outPoint, 'Invalid clip out point');
  if (record.effects !== undefined) {
    const effects = ClipEffects.safeParse(record.effects);
    if (!effects.success) throw new LocalProjectError('Invalid clip effects', 'INVALID_INPUT');
    payload.effects = effects.data;
  }
  return payload;
}

export function applyAddClip(
  current: LocalProjectContent,
  payload: ReturnType<typeof parseAddClipPayload> & { label?: string },
  createId: () => string,
  clipIdInput?: string,
): { content: LocalProjectContent; clipId: string } {
  const asset = current.assets.find((item) => item.id === payload.assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  if (asset.kind !== 'VIDEO' && asset.kind !== 'AUDIO' && asset.kind !== 'IMAGE') {
    throw new LocalProjectError('Unsupported media type', 'INVALID_INPUT');
  }
  const track = payload.trackId
    ? current.composition.tracks.find((item) => item.id === payload.trackId)
    : payload.trackRole
      ? current.composition.tracks.find((item) => item.role === payload.trackRole)
      : current.composition.tracks.find((item) => item.kind === payload.trackKind);
  if (!track) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  if (payload.trackKind && track.kind !== payload.trackKind) {
    throw new LocalProjectError(`${track.name} is not ${payload.trackKind === 'AUDIO' ? 'an audio' : 'a video'} track`, 'INVALID_INPUT');
  }
  if (track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  if (asset.kind === 'AUDIO' && track.kind !== 'AUDIO') throw new LocalProjectError('Audio media must be placed on an audio track', 'INVALID_INPUT');
  if (asset.kind !== 'AUDIO' && track.kind !== 'VIDEO') throw new LocalProjectError('Video and image media must be placed on a video track', 'INVALID_INPUT');

  const start = payload.start ?? trackEnd(track);
  const inPoint = payload.inPoint ?? ZERO;
  if (compareRational(start, ZERO) < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  if (compareRational(inPoint, ZERO) < 0) throw new LocalProjectError('Invalid clip in point', 'INVALID_INPUT');
  const sourceLength = payload.outPoint
    ? subtractRational(payload.outPoint, inPoint)
    : asset.kind === 'IMAGE' || !payload.inPoint || payload.duration
      ? null
      : subtractRational(durationForAsset(asset), inPoint);
  const duration = payload.duration ?? sourceLength ?? durationForAsset(asset);
  if (compareRational(duration, ZERO) <= 0) throw new LocalProjectError('Clip duration must be greater than zero', 'INVALID_INPUT');
  if (payload.outPoint && compareRational(subtractRational(payload.outPoint, inPoint), duration) !== 0) {
    throw new LocalProjectError('Clip duration must match the source in and out points.', 'INVALID_INPUT');
  }
  assertSourceBounds(current, asset.id, inPoint, duration, payload.outPoint, 'That range is longer than the source media.');
  const clipId = assertUuid(clipIdInput ?? createId(), 'Invalid clip id');
  if (current.composition.tracks.some((item) => item.clips.some((clip) => clip.id === clipId))) {
    throw new LocalProjectError('A clip with this id already exists.', 'DUPLICATE');
  }
  const clip: ClipView = {
    id: clipId,
    trackId: track.id,
    assetId: asset.id,
    linkedClipId: null,
    sortIndex: track.clips.length === 0 ? 0 : Math.max(...track.clips.map((item) => item.sortIndex)) + 1,
    start,
    duration,
    inPoint,
    outPoint: payload.outPoint ?? null,
    label: payload.label ?? asset.fileName,
    effects: payload.effects ?? null,
  };
  const composition: CompositionView = {
    ...current.composition,
    tracks: current.composition.tracks.map((item) => (item.id === track.id ? { ...item, clips: [...item.clips, clip] } : item)),
  };
  return {
    clipId,
    content: { ...current, revision: current.revision + 1, composition },
  };
}

function durationForAsset(asset: LocalContentAsset): RationalTime {
  if (asset.kind === 'IMAGE') return DEFAULT_STILL_DURATION;
  if (asset.durationSeconds == null || !(asset.durationSeconds > 0)) {
    throw new LocalProjectError('This media has no valid duration and cannot be added to the timeline.', 'INVALID_INPUT');
  }
  return rationalSeconds(asset.durationSeconds);
}

function trackEnd(track: TrackView): RationalTime {
  let end: RationalTime = ZERO;
  for (const clip of track.clips) {
    const clipEnd = addRational(clip.start, clip.duration);
    if (compareRational(clipEnd, end) > 0) end = clipEnd;
  }
  return end;
}

function parseImportedAssets(value: unknown): LocalContentAsset[] {
  if (!Array.isArray(value)) throw new LocalProjectError('Invalid local media list', 'INVALID_INPUT');
  return value.map((item) => parseAsset(item));
}

function mergeAssets(current: LocalContentAsset[], incoming: LocalContentAsset[]): LocalContentAsset[] {
  const next = [...current];
  for (const asset of incoming) {
    const index = next.findIndex((item) => item.id === asset.id);
    if (index >= 0) next[index] = asset;
    else next.push(asset);
  }
  return next;
}

function sameAssets(a: LocalContentAsset[], b: LocalContentAsset[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function parseContent(raw: string, expectedProjectId: string): LocalProjectContent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_CONTENT_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project content uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Number.isInteger(record.revision) || (record.revision as number) < 0) {
    throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
  }
  const composition = parseComposition(record.composition);
  const clipIds = new Set(composition.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
  return syncLinkedClipIds({
    schemaVersion: 1,
    projectId: expectedProjectId,
    revision: record.revision as number,
    composition,
    assets: Array.isArray(record.assets) ? record.assets.map(parseAsset) : invalidContent(),
    linkGroups: parseLinkGroups(record.linkGroups, clipIds),
  });
}

export function parseJournal(raw: string, expectedProjectId: string): LocalProjectJournal {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_JOURNAL_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project journal uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Array.isArray(record.operations)) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const operations = record.operations.map((operation) => parseJournalOperation(operation, expectedProjectId));
  const checkpointId = record.checkpointId == null ? null : assertUuid(record.checkpointId, 'This local project journal is corrupt and was left unchanged.');
  const undoStack =
    record.undoStack === undefined
      ? deriveUndoStack(operations)
      : checkpointId
        ? parseStackIds(record.undoStack)
        : parseStack(record.undoStack, operations);
  const redoStack = record.redoStack === undefined ? [] : checkpointId ? parseStackIds(record.redoStack) : parseStack(record.redoStack, operations);
  return {
    schemaVersion: 1,
    projectId: expectedProjectId,
    checkpointId,
    operations,
    undoStack,
    redoStack,
  };
}

export function parseCheckpoint(raw: string, expectedProjectId: string): LocalProjectCheckpoint {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!parsed || typeof parsed !== 'object') throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== LOCAL_CHECKPOINT_SCHEMA_VERSION) {
    throw new LocalProjectError('This local project checkpoint uses an unsupported schema version and was left unchanged.', 'UNSUPPORTED');
  }
  if (record.status !== 'complete') {
    throw new LocalProjectError('This local project checkpoint is incomplete and was not adopted.', 'CORRUPT');
  }
  if (typeof record.projectId !== 'string' || record.projectId.toLowerCase() !== expectedProjectId) {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Number.isInteger(record.contentRevision) || (record.contentRevision as number) < 0 || typeof record.createdAt !== 'string') {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!Array.isArray(record.operations)) throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  const content = parseContent(JSON.stringify(record.content), expectedProjectId);
  if (content.revision !== record.contentRevision) {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  const operations = record.operations.map((operation) => parseJournalOperation(operation, expectedProjectId));
  if (operations.some((operation) => operation.status !== 'committed')) {
    throw new LocalProjectError('This local project checkpoint is corrupt and was left unchanged.', 'CORRUPT');
  }
  return {
    schemaVersion: 1,
    projectId: expectedProjectId,
    id: assertUuid(record.id, 'This local project checkpoint is corrupt and was left unchanged.'),
    status: 'complete',
    createdAt: record.createdAt,
    contentRevision: record.contentRevision as number,
    content,
    operations,
    undoStack: parseStack(record.undoStack, operations),
    redoStack: parseStack(record.redoStack ?? [], operations),
  };
}

function parseStackIds(value: unknown): string[] {
  if (!Array.isArray(value)) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const ids = value.map((item) => assertUuid(item, 'This local project journal is corrupt and was left unchanged.'));
  if (new Set(ids).size !== ids.length) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  return ids;
}

function parseStack(value: unknown, operations: LocalJournalOperation[]): string[] {
  if (!Array.isArray(value)) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const ids = value.map((item) => assertUuid(item, 'This local project journal is corrupt and was left unchanged.'));
  if (new Set(ids).size !== ids.length) throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const byId = new Map(operations.map((operation) => [operation.id, operation]));
  for (const id of ids) {
    const operation = byId.get(id);
    if (!operation || operation.status !== 'committed' || !UNDOABLE_COMMANDS.includes(operation.commandType)) {
      throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
    }
  }
  return ids;
}

function deriveUndoStack(operations: LocalJournalOperation[]): string[] {
  return operations.filter((operation) => operation.status === 'committed' && UNDOABLE_COMMANDS.includes(operation.commandType)).map((operation) => operation.id);
}

function parseJournalOperation(value: unknown, projectId: string): LocalJournalOperation {
  if (!value || typeof value !== 'object') throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  const record = value as Record<string, unknown>;
  if (record.status !== 'staged' && record.status !== 'committed') {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!isJournalCommandType(record.commandType)) {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  if (!record.payload || typeof record.payload !== 'object' || !Number.isInteger(record.baseRevision) || !Number.isInteger(record.revision)) {
    throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
  }
  return {
    id: assertUuid(record.id, 'This local project journal is corrupt and was left unchanged.'),
    status: record.status,
    commandType: record.commandType,
    payload: record.payload as Record<string, unknown>,
    inverse: record.inverse === null ? null : ((record.inverse && typeof record.inverse === 'object' ? record.inverse : invalidJournal()) as Record<string, unknown>),
    baseRevision: record.baseRevision as number,
    revision: record.revision as number,
    nextContent: parseContent(JSON.stringify(record.nextContent), projectId),
  };
}

function parseComposition(value: unknown): CompositionView {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.tracks) || typeof record.name !== 'string' || !Number.isInteger(record.width) || !Number.isInteger(record.height)) {
    invalidContent();
  }
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    name: record.name as string,
    frameRate: parseRational(record.frameRate, 'This local project content is corrupt and was left unchanged.'),
    width: record.width as number,
    height: record.height as number,
    tracks: (record.tracks as unknown[]).map(parseTrack),
    ...parseTitles(record.titles),
    ...parseMarkers(record.markers),
  };
}

function parseTitles(value: unknown): Pick<CompositionView, 'titles'> {
  if (value === undefined) return {};
  const parsed = TextTitles.safeParse(value);
  return parsed.success ? { titles: parsed.data } : invalidContent();
}

function parseMarkers(value: unknown): Pick<CompositionView, 'markers'> {
  if (value === undefined) return {};
  const parsed = TimelineMarkers.safeParse(value);
  return parsed.success ? { markers: parsed.data } : invalidContent();
}

function parseTrack(value: unknown): TrackView {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  if ((record.kind !== 'VIDEO' && record.kind !== 'AUDIO') || !isTrackRole(record.role) || typeof record.name !== 'string' || !Array.isArray(record.clips)) {
    invalidContent();
  }
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    kind: record.kind as TrackKind,
    role: record.role as TrackRole,
    name: record.name as string,
    sortIndex: Number(record.sortIndex),
    muted: Boolean(record.muted),
    locked: Boolean(record.locked),
    clips: (record.clips as unknown[]).map(parseClip),
  };
}

function parseClip(value: unknown): ClipView {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    trackId: assertUuid(record.trackId, 'This local project content is corrupt and was left unchanged.'),
    assetId: assertUuid(record.assetId, 'This local project content is corrupt and was left unchanged.'),
    linkedClipId: record.linkedClipId == null ? null : assertUuid(record.linkedClipId, 'This local project content is corrupt and was left unchanged.'),
    sortIndex: Number(record.sortIndex),
    start: parseRational(record.start, 'This local project content is corrupt and was left unchanged.'),
    duration: parseRational(record.duration, 'This local project content is corrupt and was left unchanged.'),
    inPoint: parseRational(record.inPoint, 'This local project content is corrupt and was left unchanged.'),
    outPoint: record.outPoint == null ? null : parseRational(record.outPoint, 'This local project content is corrupt and was left unchanged.'),
    label: typeof record.label === 'string' ? record.label : null,
    effects: parseStoredEffects(record.effects),
    ...parseGroup(record.group),
  };
}

function parseAsset(value: unknown): LocalContentAsset {
  if (!value || typeof value !== 'object') invalidContent();
  const record = value as Record<string, unknown>;
  if (record.kind !== 'VIDEO' && record.kind !== 'AUDIO' && record.kind !== 'IMAGE') invalidContent();
  if (typeof record.fileName !== 'string' || typeof record.mimeType !== 'string' || typeof record.sha256 !== 'string') invalidContent();
  return {
    id: assertUuid(record.id, 'This local project content is corrupt and was left unchanged.'),
    kind: record.kind,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sha256: record.sha256,
    durationSeconds: typeof record.durationSeconds === 'number' ? record.durationSeconds : null,
    width: typeof record.width === 'number' ? record.width : null,
    height: typeof record.height === 'number' ? record.height : null,
  };
}

function parseRational(value: unknown, message: string): RationalTime {
  if (!value || typeof value !== 'object') throw new LocalProjectError(message, message.includes('corrupt') ? 'CORRUPT' : 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  if (!Number.isInteger(record.numerator) || !Number.isInteger(record.denominator) || (record.denominator as number) <= 0) {
    throw new LocalProjectError(message, message.includes('corrupt') ? 'CORRUPT' : 'INVALID_INPUT');
  }
  return { numerator: record.numerator as number, denominator: record.denominator as number };
}

function assertUuid(value: unknown, message: string): string {
  if (typeof value !== 'string' || !UUID_V4.test(value)) {
    throw new LocalProjectError(message, message.includes('corrupt') || message.includes('journal') ? 'CORRUPT' : 'INVALID_INPUT');
  }
  return value.toLowerCase();
}

function isTrackRole(value: unknown): value is TrackRole {
  return value === 'PRIMARY_VIDEO' || value === 'BROLL' || value === 'PRIMARY_AUDIO' || value === 'MUSIC' || value === 'SFX';
}

function isJournalCommandType(value: unknown): value is LocalJournalCommandType {
  return value === 'RecordLocalAssets' || value === 'Undo' || value === 'Redo' || (UNDOABLE_COMMANDS as readonly unknown[]).includes(value);
}

function invalidContent(): never {
  throw new LocalProjectError('This local project content is corrupt and was left unchanged.', 'CORRUPT');
}

function invalidJournal(): never {
  throw new LocalProjectError('This local project journal is corrupt and was left unchanged.', 'CORRUPT');
}

function safeParseContent(raw: string, projectId: string): LocalProjectContent | null {
  try {
    return parseContent(raw, projectId);
  } catch {
    return null;
  }
}

export interface LocalMoveClipPayload {
  clipId: string;
  start: RationalTime;
  trackId?: string;
}

export interface LocalTrimClipPayload {
  clipId: string;
  start?: RationalTime;
  duration?: RationalTime;
  inPoint?: RationalTime;
  outPoint?: RationalTime | null;
}

export function parseMoveClipPayload(value: unknown): LocalMoveClipPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid MoveClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalMoveClipPayload = {
    clipId: assertUuid(record.clipId, 'Invalid clip id'),
    start: parseRational(record.start, 'Invalid timeline position'),
  };
  if (payload.start.numerator < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  if (record.trackId !== undefined) payload.trackId = assertUuid(record.trackId, 'Invalid track id');
  return payload;
}

export function parseTrimClipPayload(value: unknown): LocalTrimClipPayload {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid TrimClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  const payload: LocalTrimClipPayload = { clipId: assertUuid(record.clipId, 'Invalid clip id') };
  if (record.start !== undefined) payload.start = parseRational(record.start, 'Invalid timeline position');
  if (record.duration !== undefined) payload.duration = parseRational(record.duration, 'Invalid clip duration');
  if (record.inPoint !== undefined) payload.inPoint = parseRational(record.inPoint, 'Invalid clip in point');
  if (record.outPoint === null) payload.outPoint = null;
  else if (record.outPoint !== undefined) payload.outPoint = parseRational(record.outPoint, 'Invalid clip out point');
  if (payload.start === undefined && payload.duration === undefined && payload.inPoint === undefined && payload.outPoint === undefined) {
    throw new LocalProjectError('Provide a trim or move field', 'INVALID_INPUT');
  }
  return payload;
}

export function parseSplitClipPayload(value: unknown): CommandPayload<'SplitClip'> {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid SplitClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  return {
    clipId: assertUuid(record.clipId, 'Invalid clip id'),
    at: parseRational(record.at, 'Invalid split position'),
  };
}

export function parseRemoveClipPayload(value: unknown): CommandPayload<'RemoveClip'> {
  if (!value || typeof value !== 'object') throw new LocalProjectError('Invalid RemoveClip payload', 'INVALID_INPUT');
  const record = value as Record<string, unknown>;
  return { clipId: assertUuid(record.clipId, 'Invalid clip id') };
}

export function applyMoveClip(
  current: LocalProjectContent,
  payload: LocalMoveClipPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const target = payload.trackId ? current.composition.tracks.find((track) => track.id === payload.trackId) : found.track;
  if (!target) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  if (target.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  assertTrackCompatible(current, found.clip, target);
  const moved: ClipView = { ...found.clip, trackId: target.id, start: payload.start };
  const tracks =
    target.id === found.track.id
      ? current.composition.tracks.map((track) =>
          track.id === found.track.id ? { ...track, clips: track.clips.map((clip) => (clip.id === moved.id ? moved : clip)) } : track,
        )
      : current.composition.tracks.map((track) => {
          if (track.id === found.track.id) {
            return { ...track, clips: track.clips.filter((clip) => clip.id !== found.clip.id).map((clip, index) => ({ ...clip, sortIndex: index })) };
          }
          if (track.id === target.id) {
            const nextIndex = track.clips.length === 0 ? 0 : Math.max(...track.clips.map((clip) => clip.sortIndex)) + 1;
            return { ...track, clips: [...track.clips, { ...moved, sortIndex: nextIndex }] };
          }
          return track;
        });
  return {
    content: { ...current, revision: current.revision + 1, composition: { ...current.composition, tracks } },
    inverse: { type: 'MoveClip', payload: { clipId: found.clip.id, start: found.clip.start, trackId: found.track.id } },
  };
}

export function applyTrimClip(
  current: LocalProjectContent,
  payload: LocalTrimClipPayload,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const start = payload.start ?? found.clip.start;
  const inPoint = payload.inPoint ?? found.clip.inPoint;
  let duration = payload.duration ?? found.clip.duration;
  let outPoint = payload.outPoint === undefined ? found.clip.outPoint : payload.outPoint;
  const speed = clipSpeed(found.clip);
  if (speed === 0 && payload.outPoint != null) throw new LocalProjectError('A still frame has no source range. Change its length instead.', 'INVALID_INPUT');
  if (speed !== 0 && payload.inPoint && payload.duration === undefined && payload.outPoint === undefined) {
    // Moving only the in point trims the head, so the source out point stays where it was.
    outPoint = sourceEndOf(found.clip.inPoint, found.clip.duration, speed)!;
    duration = toTimelineTime(subtractRational(outPoint, inPoint), speed);
  }
  if (payload.outPoint != null && payload.duration === undefined) duration = toTimelineTime(subtractRational(payload.outPoint, inPoint), speed);
  if (payload.duration && payload.outPoint === undefined) outPoint = sourceEndOf(inPoint, duration, speed);
  if (payload.outPoint != null && payload.duration && compareRational(toSourceTime(payload.duration, speed), subtractRational(payload.outPoint, inPoint)) !== 0) {
    throw new LocalProjectError('Trim duration must match the source in and out points.', 'INVALID_INPUT');
  }
  if (compareRational(start, ZERO) < 0) throw new LocalProjectError('Invalid timeline position', 'INVALID_INPUT');
  if (compareRational(duration, ZERO) <= 0) throw new LocalProjectError('Clip duration must be greater than zero', 'INVALID_INPUT');
  if (compareRational(inPoint, ZERO) < 0) throw new LocalProjectError('Invalid clip in point', 'INVALID_INPUT');
  if (outPoint && compareRational(outPoint, inPoint) <= 0) throw new LocalProjectError('Clip duration must be greater than zero', 'INVALID_INPUT');
  assertSourceBounds(current, found.clip.assetId, inPoint, toSourceTime(duration, speed), outPoint);
  const effects = shiftTimed(found.clip, inPoint);
  const trimmed: ClipView = { ...found.clip, start, duration, inPoint, outPoint, effects };
  // Captions cut off with the start of a clip cannot be worked out again from its times, so undo needs the whole clip.
  if (effects !== found.clip.effects) return { content: replaceClip(current, trimmed), inverse: restoreInverse(current) };
  return {
    content: replaceClip(current, trimmed),
    inverse: {
      type: 'TrimClip',
      payload: {
        clipId: found.clip.id,
        start: found.clip.start,
        duration: found.clip.duration,
        inPoint: found.clip.inPoint,
        outPoint: found.clip.outPoint,
      },
    },
  };
}

export function applySplitClip(
  current: LocalProjectContent,
  payload: CommandPayload<'SplitClip'>,
  createId: () => string,
  rightClipIdInput?: string,
): { content: LocalProjectContent; inverse: Record<string, unknown>; rightClipId: string } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const end = addRational(found.clip.start, found.clip.duration);
  if (compareRational(payload.at, found.clip.start) <= 0 || compareRational(payload.at, end) >= 0) {
    throw new LocalProjectError('Split point must be inside the clip', 'INVALID_INPUT');
  }
  const leftDuration = subtractRational(payload.at, found.clip.start);
  const rightDuration = subtractRational(end, payload.at);
  if (compareRational(leftDuration, ZERO) <= 0 || compareRational(rightDuration, ZERO) <= 0) {
    throw new LocalProjectError('Split point must be inside the clip', 'INVALID_INPUT');
  }
  const speed = clipSpeed(found.clip);
  const rightInPoint = addRational(found.clip.inPoint, toSourceTime(leftDuration, speed));
  const rightClipId = assertUuid(rightClipIdInput ?? createId(), 'Invalid clip id');
  if (current.composition.tracks.some((track) => track.clips.some((clip) => clip.id === rightClipId))) {
    throw new LocalProjectError('A clip with this id already exists.', 'DUPLICATE');
  }
  const effects = splitEffects(found.clip.effects, leftDuration);
  const left: ClipView = { ...found.clip, duration: leftDuration, outPoint: speed === 0 ? null : rightInPoint, effects: effects.left };
  const right: ClipView = {
    ...found.clip,
    id: rightClipId,
    start: payload.at,
    duration: rightDuration,
    inPoint: rightInPoint,
    outPoint: found.clip.outPoint,
    sortIndex: found.clip.sortIndex + 1,
    effects: effects.right,
  };
  const tracks = current.composition.tracks.map((track) => {
    if (track.id !== found.track.id) return track;
    const clips = track.clips
      .flatMap((clip) => {
        if (clip.id === found.clip.id) return [left, right];
        if (clip.sortIndex > found.clip.sortIndex) return [{ ...clip, sortIndex: clip.sortIndex + 1 }];
        return [clip];
      })
      .sort((a, b) => a.sortIndex - b.sortIndex || compareRational(a.start, b.start))
      .map((clip, index) => ({ ...clip, sortIndex: index }));
    return { ...track, clips };
  });
  return {
    rightClipId,
    content: { ...current, revision: current.revision + 1, composition: { ...current.composition, tracks } },
    inverse: { type: 'UnsplitClip', payload: { leftClip: found.clip, rightClipId } },
  };
}

export function applyRemoveClip(
  current: LocalProjectContent,
  payload: CommandPayload<'RemoveClip'>,
): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  if (found.track.locked) throw new LocalProjectError('That track is locked', 'INVALID_INPUT');
  const tracks = current.composition.tracks.map((track) => {
    if (track.id !== found.track.id) return track;
    return { ...track, clips: track.clips.filter((clip) => clip.id !== found.clip.id).map((clip, index) => ({ ...clip, sortIndex: index })) };
  });
  return {
    content: { ...current, revision: current.revision + 1, composition: { ...current.composition, tracks } },
    inverse: { type: 'RestoreClip', payload: { clip: found.clip } },
  };
}

function applyInverse(current: LocalProjectContent, inverse: Record<string, unknown>, createId: () => string): LocalProjectContent {
  const type = inverse.type;
  const payload = inverse.payload;
  if (type === 'RemoveClip') return applyLinkedRemove(current, parseRemoveClipPayload(payload), applyRemoveClip).content;
  if (type === 'MoveClip') return applyLinkedMove(current, parseMoveClipPayload(payload), applyMoveClip).content;
  if (type === 'TrimClip') return restoreTrim(current, parseTrimClipPayload(payload));
  if (type === 'SetClipEffects') return applySetClipEffects(current, parseSetClipEffectsPayload(payload)).content;
  if (type === 'SetTrackState') return applySetTrackState(current, parseSetTrackStatePayload(payload)).content;
  if (type === 'RestoreClip') return restoreClip(current, payload);
  if (type === 'UnsplitClip') return unsplitClip(current, payload);
  if (type === 'RestoreTimeline') return restoreTimeline(current, payload);
  if (type === 'RemoveTrack') return applyRemoveTrack(current, parseRemoveTrackPayload(payload)).content;
  if (type === 'RenameTrack') return applyRenameTrack(current, parseRenameTrackPayload(payload)).content;
  if (type === 'ReorderTracks') return applyReorderTracks(current, parseReorderTracksPayload(payload)).content;
  if (type === 'UnlinkClips') return applyUnlinkClips(current, parseUnlinkClipsPayload(payload)).content;
  if (type === 'AddTrack') {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    return applyAddTrack(current, parseAddTrackPayload(record), createId).content;
  }
  if (type === 'LinkClips') {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    return applyLinkClips(current, parseLinkClipsPayload(record), createId).content;
  }
  if (type === 'AddClip') {
    const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
    return applyAddClip(current, parseAddClipPayload(record), createId, typeof record.clipId === 'string' ? record.clipId : undefined).content;
  }
  throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
}

/**
 * Every record holds the full result of its edit, so the size and frame rate before an edit are in the record that came before it. A
 * project without any record is one that was created in the default shape. Null when that history was lost.
 */
function frameSizeBefore(journal: LocalProjectJournal, operation: LocalJournalOperation): (FrameSize & { frameRate: RationalTime }) | null {
  const previous = journal.operations.find((item) => item.status === 'committed' && item.revision === operation.baseRevision);
  return previous?.nextContent.composition ?? (operation.baseRevision === 0 ? { ...frameShape(DEFAULT_FRAME_SHAPE)!, frameRate: DEFAULT_COMPOSITION_FPS } : null);
}

function reapplyOperation(current: LocalProjectContent, operation: LocalJournalOperation, createId: () => string): LocalProjectContent {
  if (operation.commandType === 'AddClip') {
    const clipId = typeof operation.payload.clipId === 'string' ? operation.payload.clipId : removeClipId(operation.inverse);
    return applyAddClip(current, parseAddClipPayload(operation.payload), createId, clipId).content;
  }
  if (operation.commandType === 'MoveClip') return applyLinkedMove(current, parseMoveClipPayload(operation.payload), applyMoveClip).content;
  if (operation.commandType === 'TrimClip') return applyLinkedTrim(current, parseTrimClipPayload(operation.payload), applyTrimClip).content;
  if (operation.commandType === 'SplitClip') {
    const rightClipId = typeof operation.payload.rightClipId === 'string' ? operation.payload.rightClipId : undefined;
    const partnerRightClipIds =
      operation.payload.partnerRightClipIds && typeof operation.payload.partnerRightClipIds === 'object'
        ? (operation.payload.partnerRightClipIds as Record<string, string>)
        : undefined;
    const rightGroupId = typeof operation.payload.rightGroupId === 'string' ? operation.payload.rightGroupId : undefined;
    return applyLinkedSplit(current, parseSplitClipPayload(operation.payload), createId, applySplitClip, {
      rightClipId,
      partnerRightClipIds,
      rightGroupId,
    }).content;
  }
  if (operation.commandType === 'RemoveClip') return applyLinkedRemove(current, parseRemoveClipPayload(operation.payload), applyRemoveClip).content;
  if (operation.commandType === 'AddTrack') {
    const trackId = typeof operation.payload.trackId === 'string' ? operation.payload.trackId : undefined;
    return applyAddTrack(current, { ...parseAddTrackPayload(operation.payload), trackId }, createId).content;
  }
  if (operation.commandType === 'RenameTrack') return applyRenameTrack(current, parseRenameTrackPayload(operation.payload)).content;
  if (operation.commandType === 'ReorderTracks') return applyReorderTracks(current, parseReorderTracksPayload(operation.payload)).content;
  if (operation.commandType === 'RemoveTrack') return applyRemoveTrack(current, parseRemoveTrackPayload(operation.payload)).content;
  if (operation.commandType === 'LinkClips') {
    const groupId = typeof operation.payload.groupId === 'string' ? operation.payload.groupId : undefined;
    return applyLinkClips(current, { ...parseLinkClipsPayload(operation.payload), groupId }, createId).content;
  }
  if (operation.commandType === 'UnlinkClips') return applyUnlinkClips(current, parseUnlinkClipsPayload(operation.payload)).content;
  if (operation.commandType === 'RepairLinks') return applyRepairLinks(current).content;
  if (operation.commandType === 'SetClipEffects') return applySetClipEffects(current, parseSetClipEffectsPayload(operation.payload)).content;
  if (operation.commandType === 'SetTrackState') return applySetTrackState(current, parseSetTrackStatePayload(operation.payload)).content;
  if (operation.commandType === 'ApplyEditBatch' || operation.commandType === 'SetCaptions') {
    // The recorded result already holds every generated id, so redo never replays the actions.
    const { composition, linkGroups } = operation.nextContent;
    const { width, height, frameRate, tracks, titles, markers } = composition;
    return withMarkers(withTitles({ ...current, composition: { ...current.composition, width, height, frameRate, tracks }, linkGroups }, titles), markers);
  }
  throw new LocalProjectError('The latest undone edit cannot be redone.', 'INVALID_INPUT');
}

/** Puts recorded times back without re-checking the source, so undo still works after media is relinked to a shorter file. */
function restoreTrim(current: LocalProjectContent, payload: LocalTrimClipPayload): LocalProjectContent {
  const found = findClip(current, payload.clipId);
  if (!found) throw new LocalProjectError('That clip was not found.', 'NOT_FOUND');
  const { start = found.clip.start, duration = found.clip.duration, inPoint = found.clip.inPoint, outPoint = found.clip.outPoint } = payload;
  return replaceClip(current, { ...found.clip, start, duration, inPoint, outPoint });
}

function restoreClip(current: LocalProjectContent, payload: unknown): LocalProjectContent {
  if (!payload || typeof payload !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const clip = parseClip((payload as Record<string, unknown>).clip);
  if (current.composition.tracks.some((track) => track.clips.some((item) => item.id === clip.id))) {
    throw new LocalProjectError('A clip with this id already exists.', 'DUPLICATE');
  }
  const track = current.composition.tracks.find((item) => item.id === clip.trackId);
  if (!track) throw new LocalProjectError('That track was not found.', 'NOT_FOUND');
  const clips = [
    ...track.clips.map((item) => (item.sortIndex >= clip.sortIndex ? { ...item, sortIndex: item.sortIndex + 1 } : item)),
    clip,
  ]
    .sort((a, b) => a.sortIndex - b.sortIndex)
    .map((item, index) => ({ ...item, sortIndex: index }));
  return {
    ...current,
    revision: current.revision + 1,
    composition: {
      ...current.composition,
      tracks: current.composition.tracks.map((item) => (item.id === track.id ? { ...item, clips } : item)),
    },
  };
}

function unsplitClip(current: LocalProjectContent, payload: unknown): LocalProjectContent {
  if (!payload || typeof payload !== 'object') throw new LocalProjectError('The latest local edit cannot be undone.', 'INVALID_INPUT');
  const record = payload as Record<string, unknown>;
  const leftClip = parseClip(record.leftClip);
  const rightClipId = assertUuid(record.rightClipId, 'Invalid clip id');
  const withoutRight = applyRemoveClip(current, { clipId: rightClipId }).content;
  return replaceClip({ ...withoutRight, revision: current.revision }, leftClip);
}

function replaceClip(current: LocalProjectContent, clip: ClipView): LocalProjectContent {
  return {
    ...current,
    revision: current.revision + 1,
    composition: {
      ...current.composition,
      tracks: current.composition.tracks.map((track) =>
        track.id === clip.trackId ? { ...track, clips: track.clips.map((item) => (item.id === clip.id ? clip : item)) } : track,
      ),
    },
  };
}

function assertTrackCompatible(current: LocalProjectContent, clip: ClipView, track: TrackView): void {
  const asset = current.assets.find((item) => item.id === clip.assetId);
  if (!asset) throw new LocalProjectError('That local media is not in this project.', 'NOT_FOUND');
  if (asset.kind === 'AUDIO' && track.kind !== 'AUDIO') throw new LocalProjectError('Audio media must stay on an audio track', 'INVALID_INPUT');
  // Sound detached from a video by a J-cut or L-cut lives on an audio track although its media is a video file.
  const detachedAudio = asset.kind === 'VIDEO' && current.composition.tracks.some((item) => item.id === clip.trackId && item.kind === 'AUDIO');
  if (detachedAudio && track.kind !== 'AUDIO') throw new LocalProjectError('Detached audio must stay on an audio track', 'INVALID_INPUT');
  if (!detachedAudio && asset.kind !== 'AUDIO' && track.kind !== 'VIDEO') {
    throw new LocalProjectError('Video and image media must stay on a video track', 'INVALID_INPUT');
  }
}

function removeClipId(inverse: Record<string, unknown> | null): string | undefined {
  if (!inverse || inverse.type !== 'RemoveClip' || !inverse.payload || typeof inverse.payload !== 'object') return undefined;
  const clipId = (inverse.payload as Record<string, unknown>).clipId;
  return typeof clipId === 'string' ? clipId : undefined;
}
