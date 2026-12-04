import { join, normalize, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent, app, ipcMain, net, protocol, session, shell } from 'electron';
import { type DesktopConfig, IPC } from '../shared/bridge';
import { contentSecurityPolicy, loadMainConfig } from './config';
import { assertAllowedDownloadUrl, saveRemoteFile } from './downloads';
import { SessionStore } from './session-store';

const APP_SCHEME = 'app';
const APP_ORIGIN = `${APP_SCHEME}://acp`;
const RENDERER_DIR = join(__dirname, '..', 'renderer');

const config = loadMainConfig();
const csp = contentSecurityPolicy(config);
const rendererOrigin = config.rendererDevUrl ?? APP_ORIGIN;

if (process.env.ACP_USER_DATA_DIR) app.setPath('userData', process.env.ACP_USER_DATA_DIR);

protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
app.enableSandbox();

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
const sessionStore = new SessionStore(join(app.getPath('userData'), 'session.bin'));

function isRendererUrl(url: string): boolean {
  try {
    // WHATWG URL reports origin "null" for custom schemes, so compare scheme and host explicitly.
    const u = new URL(url);
    return `${u.protocol}//${u.host}` === rendererOrigin;
  } catch {
    return false;
  }
}

/** IPC is only honoured from the main frame of our own window showing our renderer origin. */
function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent, { allowUncommitted = false } = {}): boolean {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender.id !== mainWindow.webContents.id || !frame || frame.parent !== null) return false;
  // The preload runs before the document URL commits, so the synchronous config call cannot check the origin yet.
  return isRendererUrl(frame.url) || (allowUncommitted && (frame.url === '' || frame.url === 'about:blank'));
}

function assertTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent): void {
  if (!isTrustedSender(event)) throw new Error('Untrusted IPC sender');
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

function hardenSessions(): void {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  if (config.rendererDevUrl) {
    ses.webRequest.onHeadersReceived({ urls: [`${config.rendererDevUrl}/*`] }, (details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } });
    });
  }
}

function registerIpc(): void {
  ipcMain.on(IPC.getConfig, (event) => {
    // A synchronous IPC call must always receive a value, otherwise the renderer blocks forever.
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
    // Links open in the system browser; the app never spawns extra Electron windows.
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
  await sessionStore.init();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});
