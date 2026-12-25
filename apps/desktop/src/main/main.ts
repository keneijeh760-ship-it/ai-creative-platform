import { basename, join, normalize, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, app, ipcMain, net, protocol, session, shell } from 'electron';
import type { CompositionView } from '@acp/contracts';
import { type DesktopConfig, IPC } from '../shared/bridge';
import { parseAddClipInput, parseConfirmFlag, parseLocalAddClipResult, parseLocalAssetId, parseLocalCheckpointResult, parseLocalEditInput, parseLocalHistoryView, parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId, parseLocalProjectList, parseLocalProjectName, parseLocalProjectView } from '../shared/local-project-view';
import { contentSecurityPolicy, loadMainConfig } from './config';
import { installCrashLogging } from './crash-log';
import { assertAllowedDownloadUrl, saveRemoteFile } from './downloads';
import { LocalMediaStore } from './local-media';
import { LocalProjectContentStore } from './local-project-content';
import { LocalProjectError, LocalProjectStore } from './local-projects';
import { SessionStore } from './session-store';

const APP_SCHEME = 'app';
const LOCAL_MEDIA_SCHEME = 'acplocal';
const APP_ORIGIN = `${APP_SCHEME}://acp`;
const RENDERER_DIR = join(__dirname, '..', 'renderer');

const config = loadMainConfig();
const csp = contentSecurityPolicy(config);
const rendererOrigin = config.rendererDevUrl ?? APP_ORIGIN;

if (process.env.ACP_USER_DATA_DIR) app.setPath('userData', process.env.ACP_USER_DATA_DIR);

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: LOCAL_MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);
app.enableSandbox();

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

installCrashLogging();

let mainWindow: BrowserWindow | null = null;
const sessionStore = new SessionStore(join(app.getPath('userData'), 'session.bin'));
let localMedia: LocalMediaStore | null = null;
let localProjects: LocalProjectStore | null = null;
let localContent: LocalProjectContentStore | null = null;

function isRendererUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}` === rendererOrigin;
  } catch {
    return false;
  }
}

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent, { allowUncommitted = false } = {}): boolean {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender.id !== mainWindow.webContents.id || !frame || frame.parent !== null) return false;
  return isRendererUrl(frame.url) || (allowUncommitted && (frame.url === '' || frame.url === 'about:blank'));
}

function assertTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): void {
  if (!isTrustedSender(event)) throw new Error('Untrusted IPC sender');
}

function assertProjectId(projectId: unknown): string {
  if (typeof projectId !== 'string' || projectId.length < 8) throw new Error('Invalid project id');
  return projectId;
}

function serveRendererFiles(): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== 'acp') return new Response('Not found', { status: 404 });
    const requested = normalize(join(RENDERER_DIR, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    const rel = relative(RENDERER_DIR, requested);
    if (rel.startsWith('..') || rel.includes(`..${sep}`)) return new Response('Forbidden', { status: 403 });
    const file = await net.fetch(pathToFileURL(requested).toString()).catch(() => null);
    if (!file || !file.ok) return new Response('Not found', { status: 404 });
    const headers = new Headers(file.headers);
    headers.set('Content-Security-Policy', csp);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(file.body, { status: 200, headers });
  });
}

export function hardenSessions(ses: Electron.Session = session.defaultSession): void {
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    if (
      permission === 'media' &&
      'mediaTypes' in details &&
      details.mediaTypes!.includes('audio') &&
      !details.mediaTypes!.includes('video') &&
      isRendererUrl(details.requestingUrl)
    ) {
      callback(true);
      return;
    }
    callback(false);
  });

  ses.setPermissionCheckHandler((_wc, permission, requestingOrigin, details) => {
    if (permission === 'media' && details.mediaType === 'audio' && requestingOrigin === rendererOrigin) {
      return true;
    }
    return false;
  });

  if (config.rendererDevUrl) {
    ses.webRequest.onHeadersReceived({ urls: [`${config.rendererDevUrl}/*`] }, (details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } });
    });
  }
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
  ipcMain.handle(IPC.sessionGet, (event) => {
    assertTrustedSender(event);
    return sessionStore.get();
  });
  ipcMain.handle(IPC.sessionSet, (event, token: unknown) => {
    assertTrustedSender(event);
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw new Error('Invalid token');
    return sessionStore.set(token);
  });
  ipcMain.handle(IPC.sessionClear, (event) => {
    assertTrustedSender(event);
    return sessionStore.clear();
  });
  ipcMain.handle(IPC.saveFile, (event, rawUrl: unknown, suggestedName: unknown) => {
    assertTrustedSender(event);
    const url = assertAllowedDownloadUrl(rawUrl, config.storageOrigins);
    const name = typeof suggestedName === 'string' ? suggestedName : 'download';
    return saveRemoteFile(BrowserWindow.fromWebContents(event.sender), url, name);
  });
  ipcMain.handle(IPC.localMediaImport, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.importWithDialog(assertProjectId(projectId), BrowserWindow.fromWebContents(event.sender));
  });
  ipcMain.handle(IPC.localMediaList, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    return localMedia.list(assertProjectId(projectId));
  });
  ipcMain.handle(IPC.localMediaRelink, async (event, projectId: unknown, assetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof assetId !== 'string') throw new Error('Invalid local asset id');
    return localMedia.relinkWithDialog(
      assertProjectId(projectId),
      assetId,
      BrowserWindow.fromWebContents(event.sender),
    );
  });
  ipcMain.handle(IPC.localMediaIndex, async (event, projectId: unknown, localAssetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof localAssetId !== 'string') throw new Error('Invalid local asset id');
    return localMedia.indexAsset(assertProjectId(projectId), localAssetId);
  });
  ipcMain.handle(IPC.localMediaGetIndex, async (event, localAssetId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof localAssetId !== 'string') throw new Error('Invalid local asset id');
    return localMedia.getIndexView(localAssetId);
  });
  ipcMain.handle(IPC.localEditAgent, async (event, projectId: unknown, instruction: unknown, range: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof instruction !== 'string' || !instruction.trim()) throw new Error('Instruction required');
    const editRange =
      range && typeof range === 'object'
        ? (range as {
            playheadSeconds: number;
            selectionStartSeconds?: number;
            selectionEndSeconds?: number;
            selectedClipId?: string | null;
          })
        : null;
    return localMedia.runEditAgent(assertProjectId(projectId), instruction.trim(), editRange);
  });
  ipcMain.handle(IPC.localEditCompile, async (event, projectId: unknown, proposalId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof proposalId !== 'string') throw new Error('Invalid proposal id');
    return localMedia.compileProposal(assertProjectId(projectId), proposalId);
  });
  ipcMain.handle(IPC.localEditExport, async (event, projectId: unknown, proposalId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (typeof proposalId !== 'string') throw new Error('Invalid proposal id');
    return localMedia.exportProposal(assertProjectId(projectId), proposalId, BrowserWindow.fromWebContents(event.sender));
  });
  ipcMain.handle(IPC.localRenderStart, async (event, projectId: unknown, revision: unknown, composition: unknown) => {
    assertTrustedSender(event);
    if (!localMedia) throw new Error('Local media store not ready');
    if (!Number.isInteger(revision) || !composition || typeof composition !== 'object') throw new Error('Invalid composition snapshot');
    return localMedia.startCompositionRender(assertProjectId(projectId), revision as number, composition as CompositionView);
  });
  ipcMain.handle(IPC.localRenderGet, (event, jobId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || typeof jobId !== 'string') return null;
    return localMedia.getRenderJob(jobId);
  });
  ipcMain.handle(IPC.localRenderCancel, (event, jobId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || typeof jobId !== 'string') throw new Error('Invalid render job');
    localMedia.cancelRender(jobId);
  });
  ipcMain.handle(IPC.localRenderExport, (event, jobId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || typeof jobId !== 'string') throw new Error('Invalid render job');
    return localMedia.exportRender(jobId, BrowserWindow.fromWebContents(event.sender));
  });
  ipcMain.handle(IPC.localProjectsList, async (event) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    return parseLocalProjectList(await localProjects.list());
  });
  ipcMain.handle(IPC.localProjectsCreate, async (event, name: unknown) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    try {
      return parseLocalProjectView(await localProjects.create(parseLocalProjectName(name)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectsRename, async (event, projectId: unknown, name: unknown) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    try {
      return parseLocalProjectView(
        await localProjects.updateName(parseLocalProjectId(projectId), parseLocalProjectName(name)),
      );
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectsGet, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localProjects) throw new Error('Local project store not ready');
    try {
      return parseLocalProjectView(await localProjects.get(parseLocalProjectId(projectId)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectContentGet, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.open(parseLocalProjectId(projectId)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectMediaImport, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localMedia || !localContent) throw new Error('Local project content store not ready');
    const id = parseLocalProjectId(projectId);
    try {
      const imported = await localMedia.importWithDialog(id, BrowserWindow.fromWebContents(event.sender));
      if (imported.length > 0) {
        await localContent.recordImportedAssets(
          id,
          imported.map((asset) => ({
            id: asset.id,
            kind: asset.kind,
            fileName: asset.fileName,
            mimeType: asset.mimeType,
            sha256: asset.sha256,
            durationSeconds: asset.durationSeconds,
            width: asset.width,
            height: asset.height,
          })),
        );
      }
      return localMedia.list(id);
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });

  ipcMain.handle(IPC.localProjectAddClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalAddClipResult(await localContent.addClip(parseLocalProjectId(projectId), parseAddClipInput(payload)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectMoveClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.moveClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'MoveClip')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectTrimClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.trimClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'TrimClip')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectSplitClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.splitClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'SplitClip')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectRemoveClip, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.removeClip(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveClip')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectUndo, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.undo(parseLocalProjectId(projectId)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectRedo, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.redo(parseLocalProjectId(projectId)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectHistoryGet, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalHistoryView(await localContent.history(parseLocalProjectId(projectId)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectCheckpoint, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      const checkpoint = await localContent.checkpoint(parseLocalProjectId(projectId));
      return parseLocalCheckpointResult({ id: checkpoint.id, contentRevision: checkpoint.contentRevision });
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectMediaRelink, async (event, projectId: unknown, assetId: unknown) => {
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
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectMediaRelinkConfirm, async (event, projectId: unknown, assetId: unknown, confirmed: unknown) => {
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
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectAddTrack, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.addTrack(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'AddTrack')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectRenameTrack, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.renameTrack(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RenameTrack')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectReorderTracks, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.reorderTracks(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'ReorderTracks')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectRemoveTrack, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.removeTrack(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'RemoveTrack')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectLinkClips, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.linkClips(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'LinkClips')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectUnlinkClips, async (event, projectId: unknown, payload: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.unlinkClips(parseLocalProjectId(projectId), parseLocalEditInput(payload, 'UnlinkClips')));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
  ipcMain.handle(IPC.localProjectRepairLinks, async (event, projectId: unknown) => {
    assertTrustedSender(event);
    if (!localContent) throw new Error('Local project content store not ready');
    try {
      return parseLocalProjectContentView(await localContent.repairLinks(parseLocalProjectId(projectId)));
    } catch (error) {
      throw localProjectIpcError(error);
    }
  });
}

function localProjectIpcError(error: unknown): Error {
  if (error instanceof LocalProjectError) return new Error(error.message);
  if (error instanceof Error) return error;
  return new Error('The local project request failed.');
}

async function serveFile(absolutePath: string, contentType: string): Promise<Response> {
  const file = await net.fetch(pathToFileURL(absolutePath).toString()).catch(() => null);
  if (!file || !file.ok) return new Response('Not found', { status: 404 });
  const headers = new Headers(file.headers);
  headers.set('Content-Type', contentType);
  headers.set('Cache-Control', 'no-store');
  return new Response(file.body, { status: 200, headers });
}

function serveLocalMedia(): void {
  protocol.handle(LOCAL_MEDIA_SCHEME, async (request) => {
    if (!localMedia) return new Response('Not ready', { status: 503 });
    const url = new URL(request.url);
    const pathPart = decodeURIComponent(url.pathname.replace(/^\//, ''));
    if (url.host === 'media') {
      const asset = localMedia.get(pathPart);
      if (!asset || asset.bindingStatus !== 'available') return new Response('Not found', { status: 404 });
      return serveFile(asset.absolutePath, asset.mimeType);
    }
    if (url.host === 'frame') {
      const [assetId, ...rest] = pathPart.split('/');
      const fileName = rest.join('/');
      if (!assetId || !fileName) return new Response('Not found', { status: 404 });
      const framePath = localMedia.getFramePath(assetId, basename(fileName));
      if (!framePath) return new Response('Not found', { status: 404 });
      return serveFile(framePath, 'image/jpeg');
    }
    if (url.host === 'preview') {
      const previewPath = localMedia.getPreviewPath(pathPart);
      if (!previewPath) return new Response('Not found', { status: 404 });
      return serveFile(previewPath, 'video/mp4');
    }
    return new Response('Not found', { status: 404 });
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#0f1115',
    title: 'Creative Studio',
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

void app.whenReady().then(async () => {
  hardenSessions();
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
  serveLocalMedia();
  await sessionStore.init();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
