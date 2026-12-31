import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { musicOf, parseExportOptions, soundEffect, stickerOf } from '@acp/media-local';
import { BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, app, dialog, ipcMain, net, protocol, safeStorage, session, shell } from 'electron';
import { type DesktopConfig, IPC } from '../shared/bridge';
import { parseAddClipInput, parseConfirmFlag, parseLocalAddClipResult, parseLocalAssetId, parseLocalCheckpointResult, parseLocalEditInput, parseLocalHistoryView, parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectList, parseLocalProjectName, parseLocalProjectView } from '../shared/local-project-view';
import { type AgentSetup, createAgentService, prepareFrame, registerAgentIpc } from './agent/setup';
import { registerCaptionIpc } from './caption-setup';
import { contentSecurityPolicy, loadMainConfig } from './config';
import { installCrashLogging, recordCrash } from './crash-log';
import { assertAllowedDownloadUrl, saveRemoteFile } from './downloads';
import { assertIpcUuid, assertSoundSettings, parseRetimeInput, assertSeconds, parseSoundParts, parseEditRange, parseInstruction, parseRenderComposition, userFacingError } from './ipc-validation';
import { parseProjectFormat } from './local-frame-shape';
import { LicenceFile } from './licence/licence-file';
import { registerLicenceIpc } from './licence/licence-ipc';
import { LicenceService } from './licence/licence-service';
import { LocalMediaStore } from './local-media';
import { type LocalContentAsset, LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';
import { keepRecording, parseRecording } from './local-recordings';
import { LocalTakes } from './local-takes';
import { answerScreenRequests, registerRecordingIpc } from './recording-setup';
import { registerCutoutIpc } from './cutout-setup';
import { LocalCutouts } from './local-cutouts';
import { ScreenChoiceKeeper } from './screen-choice';
import { bringSounds } from './local-batch-sounds';
import { parseBatchForSounds } from './local-edit-batch';
import { keepMusic, keepSound, keepSticker } from './local-sounds';
import { decodeUrlPath, localMediaError, parseFrameRequest, resolveInside, serveMediaFile } from './media-protocol';
import { hardenSessions, hasOrigin } from './session-permissions';
import { SessionStore } from './session-store';
import { setUpPosting } from './posting/posting-setup';
import { registerProjectIpc } from './project-setup';
import { createSpeechSetup, createSplitSetup, registerSetupIpc, useBundledFfmpeg } from './setup/setup';
import type { SpeechSetup } from './setup/speech-setup';
import type { SplitSetup } from './setup/split-setup';

const APP_SCHEME = 'app';
const LOCAL_MEDIA_SCHEME = 'acplocal';
const APP_ORIGIN = `${APP_SCHEME}://acp`;
const RENDERER_DIR = join(__dirname, '..', 'renderer');

const config = loadMainConfig(process.env, app.isPackaged);
const csp = contentSecurityPolicy(config);
const rendererOrigin = config.rendererDevUrl ?? APP_ORIGIN;

if (process.env.ACP_USER_DATA_DIR) app.setPath('userData', process.env.ACP_USER_DATA_DIR);

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: LOCAL_MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);
app.enableSandbox();

// quit() is asynchronous, so a second instance must also skip startup or it would open the same project files.
const isPrimaryInstance = app.requestSingleInstanceLock();
if (!isPrimaryInstance) app.quit();

installCrashLogging();
useBundledFfmpeg();

let mainWindow: BrowserWindow | null = null;
const sessionStore = new SessionStore(join(app.getPath('userData'), 'session.bin'));
let localMedia: LocalMediaStore | null = null;
let localProjects: LocalProjectStore | null = null;
let localContent: LocalProjectContentStore | null = null;
let agents: AgentSetup | null = null;
let speech: SpeechSetup | null = null;
let split: SplitSetup | null = null;
let takes: LocalTakes | null = null;
let cutouts: LocalCutouts | null = null;
const screens = new ScreenChoiceKeeper();

/** What the project file keeps of a media item. The path on this computer is not part of it. */
const contentAsset = ({ id, kind, fileName, mimeType, sha256, durationSeconds, width, height }: LocalContentAsset): LocalContentAsset => ({
  id, kind, fileName, mimeType, sha256, durationSeconds, width, height,
});

/** A sound or a sticker that ships with the app. */
async function addSound(projectId: string, soundId: unknown) {
  if (!localMedia || !localContent) throw new Error('Local project content store not ready');
  const sound = soundEffect(soundId);
  const sticker = stickerOf(soundId);
  const music = musicOf(soundId);
  if (!sound && !sticker && !music) throw new Error('That sound or sticker is not in this version.');
  const file = music
    ? await keepMusic(music, join(__dirname, '../music'), join(app.getPath('userData'), 'music'))
    : sticker
    ? await keepSticker(sticker, join(__dirname, '../stickers'), join(app.getPath('userData'), 'stickers'))
    : await keepSound(sound!, join(__dirname, '../sounds'), join(app.getPath('userData'), 'sounds'));
  const [asset] = await localMedia.importPaths(projectId, [file]);
  await localContent.recordImportedAssets(projectId, [contentAsset(asset!)]);
  return asset!;
}

const isRendererUrl = (url: string): boolean => hasOrigin(url, rendererOrigin);

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent, { allowUncommitted = false } = {}): boolean {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender.id !== mainWindow.webContents.id || !frame || frame.parent !== null) return false;
  return isRendererUrl(frame.url) || (allowUncommitted && (frame.url === '' || frame.url === 'about:blank'));
}

function assertTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): void {
  if (!isTrustedSender(event)) throw new Error('Untrusted IPC sender');
}

function assertProjectId(projectId: unknown): string {
  return assertIpcUuid(projectId, 'Invalid project id');
}

function assertAssetId(assetId: unknown): string {
  return assertIpcUuid(assetId, 'Invalid local asset id');
}

/** Registers a handler whose failures reach the renderer as plain messages, without file paths or system error text. */
function handle(channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, async (event, ...args: unknown[]) => {
    try {
      return await listener(event, ...args);
    } catch (error) {
      throw userFacingError(error);
    }
  });
}

function serveRendererFiles(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'acp') return new Response('Not found', { status: 404 });
    const path = decodeUrlPath(url.pathname);
    const requested = path === null ? null : resolveInside(RENDERER_DIR, path === '/' ? '/index.html' : path);
    if (!requested) return new Response('Forbidden', { status: 403 });
    const file = await net.fetch(pathToFileURL(requested).toString()).catch(() => null);
    if (!file || !file.ok) return new Response('Not found', { status: 404 });
    const headers = new Headers(file.headers);
    headers.set('Content-Security-Policy', csp);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(file.body, { status: 200, headers });
  });
}

function registerIpc(): void {
  ipcMain.on(IPC.getConfig, (event) => {
    if (!isTrustedSender(event, { allowUncommitted: true })) {
      console.warn(`Refused desktop bridge for ${event.senderFrame?.url ?? 'unknown frame'}`);
      event.returnValue = null;
      return;
    }
    const value: DesktopConfig = { apiBaseUrl: config.apiBaseUrl, appVersion: app.getVersion(), persistsSession: sessionStore.persists };
    event.returnValue = value;
  });
  handle(IPC.sessionGet, (event) => {
    assertTrustedSender(event);
    return sessionStore.get();
  });
  handle(IPC.sessionSet, (event, token: unknown) => {
    assertTrustedSender(event);
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw new Error('Invalid token');
    return sessionStore.set(token);
  });
  handle(IPC.sessionClear, (event) => {
    assertTrustedSender(event);
    return sessionStore.clear();
  });
  handle(IPC.saveFile, (event, rawUrl: unknown, suggestedName: unknown) => {
    assertTrustedSender(event);
    const url = assertAllowedDownloadUrl(rawUrl, config.storageOrigins);
    const name = typeof suggestedName === 'string' ? suggestedName : 'download';
    return saveRemoteFile(BrowserWindow.fromWebContents(event.sender), url, name);
  });
  handle(IPC.localMediaImport, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.importWithDialog(assertProjectId(projectId), BrowserWindow.fromWebContents(event.sender));
  });
  handle(IPC.localMediaList, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.list(assertProjectId(projectId));
  });
  handle(IPC.localMediaRelink, async (event, projectId: unknown, assetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.relinkWithDialog(
      assertProjectId(projectId),
      assertAssetId(assetId),
      BrowserWindow.fromWebContents(event.sender),
    );
  });
  handle(IPC.localMediaIndex, async (event, projectId: unknown, localAssetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.indexAsset(assertProjectId(projectId), assertAssetId(localAssetId));
  });
  handle(IPC.localMediaGetIndex, async (event, localAssetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.getIndexView(assertAssetId(localAssetId));
  });
  handle(IPC.localEditAgent, async (event, projectId: unknown, instruction: unknown, range: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.runEditAgent(assertProjectId(projectId), parseInstruction(instruction), parseEditRange(range));
  });
  handle(IPC.localEditCompile, async (event, projectId: unknown, proposalId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof proposalId !== 'string' || !proposalId) throw new Error('Invalid proposal id');
    return localMedia.compileProposal(assertProjectId(projectId), proposalId);
  });
  handle(IPC.localEditExport, async (event, projectId: unknown, proposalId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof proposalId !== 'string' || !proposalId) throw new Error('Invalid proposal id');
    return localMedia.exportProposal(assertProjectId(projectId), proposalId, BrowserWindow.fromWebContents(event.sender));
  });
  handle(IPC.localRenderStart, async (event, projectId: unknown, revision: unknown, composition: unknown, options: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (!Number.isSafeInteger(revision) || (revision as number) < 0) throw new Error('Invalid composition snapshot');
    return localMedia.startCompositionRender(assertProjectId(projectId), revision as number, parseRenderComposition(composition), parseExportOptions(options));
  });
  handle(IPC.localRenderGet, (event, jobId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || typeof jobId !== 'string') return null;
    return localMedia.getRenderJob(jobId);
  });
  handle(IPC.localRenderCancel, (event, jobId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || typeof jobId !== 'string') throw new Error('Invalid render job');
    localMedia.cancelRender(jobId);
  });
  handle(IPC.localRenderExport, (event, jobId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || typeof jobId !== 'string') throw new Error('Invalid render job');
    return localMedia.exportRender(jobId, BrowserWindow.fromWebContents(event.sender));
  });
  handle(IPC.localProjectsList, async (event) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    return parseLocalProjectList(await localProjects.list());
  });
  handle(IPC.localProjectsCreate, async (event, name: unknown, formatInput: unknown) => {
    assertTrustedSender(event);
    if (!localProjects || !localContent) throw new Error('Local project store not ready');
    try {
      const format = parseProjectFormat(formatInput);
      const project = await localProjects.create(parseLocalProjectName(name));
      await localContent.startWithFormat(project.projectId, format);
      return parseLocalProjectView(project);
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectsRename, async (event, projectId: unknown, name: unknown) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    try {
      return parseLocalProjectView(
        await localProjects.updateName(parseLocalProjectId(projectId), parseLocalProjectName(name)),
      );
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectsGet, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    try {
      return parseLocalProjectView(await localProjects.get(parseLocalProjectId(projectId)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectContentGet, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.open(parseLocalProjectId(projectId)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectMediaImport, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localContent) throw new Error('Local project content store not ready');
    const id = parseLocalProjectId(projectId);
    try {
      const imported = await localMedia.importWithDialog(id, BrowserWindow.fromWebContents(event.sender));
      if (imported.length > 0) {
        await localContent.recordImportedAssets(
          id,
          imported.map(contentAsset),
        );
      }
      return localMedia.list(id);
    } catch (error) {
      throw userFacingError(error);
    }
  });

  handle(IPC.musicRead, async (event, id: unknown) => {
    assertTrustedSender(event);
    const track = typeof id === 'string' ? musicOf(`music:${id}`) : undefined;
    if (!track) throw new Error('That track is not in this version.');
    return readFile(join(__dirname, '../music', `${track.id}.mp3`));
  });
  handle(IPC.localProjectSoundAdd, async (event, projectId: unknown, soundId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localContent) throw new Error('Local project content store not ready');
    const id = parseLocalProjectId(projectId);
    try {
      return await addSound(id, soundId);
    } catch (error) {
      throw userFacingError(error);
    }
  });

  handle(IPC.localProjectRecordingAdd, async (event, projectId: unknown, recording: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localContent) throw new Error('Local project content store not ready');
    const id = parseLocalProjectId(projectId);
    try {
      // The project has to be there first, so that no recording is left without one.
      await localContent.open(id);
      const file = await keepRecording(parseRecording(recording), join(app.getPath('userData'), 'recordings', id));
      const [asset] = await localMedia.importPaths(id, [file]);
      await localContent.recordImportedAssets(id, [contentAsset(asset!)]);
      return asset;
    } catch (error) {
      throw userFacingError(error);
    }
  });

  handle(IPC.localProjectAddClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalAddClipResult(await localContent.addClip(parseLocalProjectId(projectId), parseAddClipInput(payload)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectMoveClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.moveClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'MoveClip')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectTrimClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.trimClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'TrimClip')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectSplitClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.splitClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SplitClip')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectRemoveClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.removeClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveClip')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectUndo, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.undo(parseLocalProjectId(projectId)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectRedo, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.redo(parseLocalProjectId(projectId)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectHistoryGet, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalHistoryView(await localContent.history(parseLocalProjectId(projectId)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectCheckpoint, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      const checkpoint = await localContent.checkpoint(parseLocalProjectId(projectId));
      return parseLocalCheckpointResult({ id: checkpoint.id, contentRevision: checkpoint.contentRevision });
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectMediaRelink, async (event, projectId: unknown, assetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localProjects) throw new Error('Local project content store not ready');
    const id = parseLocalProjectId(projectId);
    try {
      await localProjects.get(id);
      const result = await localMedia.relinkLocalProjectWithDialog(id, parseLocalAssetId(assetId), BrowserWindow.fromWebContents(event.sender));
      if (result.status === 'relinked' && localContent) {
        await localContent.recordImportedAssets(id, [
          {
            id: result.asset.id,
            kind: result.asset.kind,
            fileName: result.asset.fileName,
            mimeType: result.asset.mimeType,
            sha256: result.asset.sha256,
            durationSeconds: result.asset.durationSeconds,
            width: result.asset.width,
            height: result.asset.height,
          },
        ]);
      }
      return result;
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectMediaRelinkConfirm, async (event, projectId: unknown, assetId: unknown, confirmed: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localProjects || !localContent) throw new Error('Local project content store not ready');
    const id = parseLocalProjectId(projectId);
    try {
      await localProjects.get(id);
      const asset = await localMedia.confirmLocalProjectRelink(id, parseLocalAssetId(assetId), parseConfirmFlag(confirmed));
      if (asset) {
        await localContent.recordImportedAssets(id, [
          {
            id: asset.id,
            kind: asset.kind,
            fileName: asset.fileName,
            mimeType: asset.mimeType,
            sha256: asset.sha256,
            durationSeconds: asset.durationSeconds,
            width: asset.width,
            height: asset.height,
          },
        ]);
      }
      return asset;
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectAddTrack, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.addTrack(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'AddTrack')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectRenameTrack, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.renameTrack(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RenameTrack')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectReorderTracks, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.reorderTracks(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'ReorderTracks')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectRemoveTrack, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.removeTrack(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveTrack')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectLinkClips, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.linkClips(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'LinkClips')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectUnlinkClips, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.unlinkClips(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'UnlinkClips')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectRepairLinks, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.repairLinks(parseLocalProjectId(projectId)));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectSetClipEffects, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.setClipEffects(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetClipEffects')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectSetTrackState, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.setTrackState(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetTrackState')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectSetVisuals, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.setVisuals(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetVisuals')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectSetFrame, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.setFrame(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SetFrame')));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localProjectApplyBatch, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      const id = parseLocalProjectId(projectId);
      const store = localContent;
      const batch = await bringSounds(parseBatchForSounds(parseLocalEditInput(payload, 'ApplyEditBatch')), { open: () => store.open(id), addSound: (soundId) => addSound(id, soundId) });
      return parseLocalProjectContentView(await store.applyBatch(id, batch));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localDirectorStatus, (event) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.directorStatus();
  });
  handle(IPC.localEditCancel, (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    localMedia.cancelEditAgent(assertProjectId(projectId));
  });
  handle(IPC.localMediaWaveform, async (event, projectId: unknown, assetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.getWaveform(assertProjectId(projectId), assertAssetId(assetId));
  });
  handle(IPC.localMediaClean, async (event, projectId: unknown, assetId: unknown, settings: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localContent) throw new Error('Local media store not ready');
    const id = assertProjectId(projectId);
    try {
      const asset = await localMedia.cleanSound(id, assertAssetId(assetId), assertSoundSettings(settings), join(app.getPath('userData'), 'recordings', id), split?.split);
      await localContent.recordImportedAssets(id, [contentAsset(asset)]);
      return asset;
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localMediaRetime, async (event, projectId: unknown, input: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localContent) throw new Error('Local media store not ready');
    const id = assertProjectId(projectId);
    try {
      const asset = await localMedia.retime(id, parseRetimeInput(input), join(app.getPath('userData'), 'recordings', id));
      await localContent.recordImportedAssets(id, [contentAsset(asset)]);
      return asset;
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localMediaPauses, async (event, projectId: unknown, assetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    try {
      return await localMedia.findPauses(assertProjectId(projectId), assertAssetId(assetId));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localMediaMatch, async (event, projectId: unknown, assetId: unknown, otherId: unknown, near: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    try {
      return await localMedia.matchSound(assertProjectId(projectId), assertAssetId(assetId), assertAssetId(otherId), assertSeconds(near));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localMediaMeasure, async (event, projectId: unknown, parts: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    try {
      return await localMedia.measureSound(assertProjectId(projectId), parseSoundParts(parts));
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localMediaCopies, async (event, projectId: unknown, on: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    try {
      const { ready, waiting } = await localMedia.smoothCopies(assertProjectId(projectId), on === true);
      return { ready: Object.fromEntries(ready.map((id) => [id, `${LOCAL_MEDIA_SCHEME}://copy/${id}`])), waiting };
    } catch (error) {
      throw userFacingError(error);
    }
  });
  handle(IPC.localMediaBeats, async (event, projectId: unknown, assetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    try {
      return await localMedia.findBeats(assertProjectId(projectId), assertAssetId(assetId));
    } catch (error) {
      throw userFacingError(error);
    }
  });
}

function serveLocalMedia(): void {
  const notFound = (): Response => localMediaError(404, 'Not found', rendererOrigin);
  protocol.handle(LOCAL_MEDIA_SCHEME, async (request) => {
    if (!localMedia) return localMediaError(503, 'Not ready', rendererOrigin);
    const url = new URL(request.url);
    const pathPart = decodeUrlPath(url.pathname)?.replace(/^\//, '');
    if (!pathPart) return notFound();
    if (url.host === 'media') {
      const asset = localMedia.get(pathPart);
      if (!asset || asset.bindingStatus !== 'available') return notFound();
      return serveMediaFile(request, asset.absolutePath, asset.mimeType, rendererOrigin);
    }
    if (url.host === 'copy') {
      const copy = localMedia.getCopyPath(pathPart);
      return copy ? serveMediaFile(request, copy, 'video/mp4', rendererOrigin) : notFound();
    }
    if (url.host === 'take') {
      const [projectId = '', takeId = '', role = ''] = pathPart.split('/');
      const raw = await takes?.raw(projectId, takeId, role);
      return raw ? serveMediaFile(request, raw.path, raw.mimeType, rendererOrigin) : notFound();
    }
    if (url.host === 'frame') {
      const frame = parseFrameRequest(pathPart);
      const framePath = frame && localMedia.getFramePath(frame.assetId, frame.fileName);
      if (!framePath) return notFound();
      return serveMediaFile(request, framePath, 'image/jpeg', rendererOrigin);
    }
    if (url.host === 'preview') {
      const previewPath = localMedia.getPreviewPath(pathPart);
      if (!previewPath) return notFound();
      return serveMediaFile(request, previewPath, previewPath.endsWith('.m4a') ? 'audio/mp4' : 'video/mp4', rendererOrigin);
    }
    return notFound();
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#0e0e0f',
    title: 'ClipAide',
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => (mainWindow = null));
  void mainWindow.loadURL(config.rendererDevUrl ? `${config.rendererDevUrl}/` : `${APP_ORIGIN}/index.html`);
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    if (!isRendererUrl(url)) event.preventDefault();
  });
  contents.on('will-attach-webview', (event) => event.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/** FFmpeg children outlive Electron on Windows, so running work has to be stopped before the process goes. */
app.on('before-quit', () => {
  agents?.service.shutdown();
  void speech?.cancel();
  void split?.cancel();
  localMedia?.shutdown();
  takes?.shutdown();
  cutouts?.shutdown();
});

async function start(): Promise<void> {
  hardenSessions(session.defaultSession, { rendererOrigin, rendererDevUrl: config.rendererDevUrl, csp, screenChosen: () => screens.waiting() });
  answerScreenRequests(session.defaultSession, screens, rendererOrigin);
  serveRendererFiles();
  const userData = app.getPath('userData');
  localMedia = new LocalMediaStore(
    join(userData, 'local-media'),
    join(userData, 'local-media-cache'),
    config.director,
  );
  await localMedia.init();
  localProjects = new LocalProjectStore(join(userData, 'Projects'));
  await localProjects.init();
  localContent = new LocalProjectContentStore(localProjects, join(userData, 'Projects'));
  localMedia.setProjectContext({ content: (id) => localContent!.open(id), name: async (id) => (await localProjects!.get(id)).name });
  const licence = new LicenceService({ file: new LicenceFile(join(userData, 'licence.bin'), safeStorage), serverUrl: config.aiServerUrl, openExternal: (url) => shell.openExternal(url) });
  await licence.load();
  const agentSetup = await createAgentService({ userData, media: localMedia, content: localContent, addSound, window: () => mainWindow, licence, aiServerUrl: config.aiServerUrl });
  agents = agentSetup;
  localMedia.setDirectorOptions(
    { model: agentSetup.directorModel, prepareFrame },
    config.aiServerUrl ? { wantsAi: () => config.director.followLicence && licence.keyForAi() !== null, problem: () => licence.view().problem } : null,
  );
  speech = createSpeechSetup(userData, () => mainWindow);
  split = createSplitSetup(userData);
  serveLocalMedia();
  await sessionStore.init();
  registerIpc();
  registerAgentIpc(agentSetup.service, assertTrustedSender);
  takes = new LocalTakes(join(userData, 'recordings'));
  const [media, content] = [localMedia, localContent];
  const keep = async (projectId: string, files: string[]) => {
    // The project has to be there first, so that no recording is left without one.
    await content.open(projectId);
    const assets = await media.importPaths(projectId, files);
    await content.recordImportedAssets(projectId, assets.map(contentAsset));
    return assets;
  };
  registerRecordingIpc({ takes, screens, keep }, assertTrustedSender);
  cutouts = new LocalCutouts(join(userData, 'recordings'), (projectId, assetId) => media.sourceOf(projectId, assetId), keep);
  registerCutoutIpc(cutouts, assertTrustedSender);
  registerCaptionIpc({ media: localMedia, content: localContent, projects: localProjects }, assertTrustedSender);
  registerProjectIpc({ media: localMedia, content: localContent, projects: localProjects, userData }, assertTrustedSender);
  registerSetupIpc(speech, split, assertTrustedSender);
  await setUpPosting({ userData, media: localMedia, licence, serverUrl: config.aiServerUrl }, assertTrustedSender);
  const { licenceChanged } = agentSetup;
  registerLicenceIpc(licence, assertTrustedSender, licenceChanged);
  // Not awaited: a slow or missing connection must not hold up the app.
  const checkLicence = () => void licence.refresh().then(licenceChanged, () => undefined);
  checkLicence();
  setInterval(checkLicence, 3_600_000).unref();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}

if (isPrimaryInstance) {
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      const message = userFacingError(error).message;
      recordCrash('startup', error);
      dialog.showErrorBox('ClipAide could not start', `${message}\n\nYour projects were not changed.`);
      app.exit(1);
    });
}
