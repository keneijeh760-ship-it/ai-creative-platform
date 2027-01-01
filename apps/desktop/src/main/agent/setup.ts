import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  AiUnavailableError,
  BudgetedModel,
  BudgetLedger,
  DEFAULT_MODELS,
  differenceHash,
  createRemoteClient,
  localPrice,
  MemoryLedgerStore,
  MODEL_PRICES,
  type ModelClient,
  type ModelReply,
  type ModelRequest,
  OllamaModelClient,
  PriceTable,
  providerKeyPresent,
  SCRIPTED_MODEL,
  SCRIPTED_PRICE,
  ScriptedModelClient,
  type ScriptedTurn,
  ServerModelClient,
} from '@acp/agent-runtime';
import { type PreparedFrame, watchVideo } from '@acp/media-local';
import { app, type BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, nativeImage, shell } from 'electron';
import { AGENT_IPC, parseDecision, parseId, parseKind, parseNote, parseOneOf, parseTaskInput } from '../../shared/agent-ipc';
import { userFacingError } from '../ipc-validation';
import type { LicenceService } from '../licence/licence-service';
import type { LocalMediaStore } from '../local-media';
import type { LocalProjectContentStore } from '../local-project-content';
import { AgentFiles, FileLedgerStore } from './agent-files';
import { FolderAccess } from './folder-access';
import { AgentService } from './service';

const FRAME_WIDTH = 384;

/** System folders, every app's settings, and this app's own data. */
function protectedRoots(userData: string): string[] {
  const { env } = process;
  const home = homedir();
  const paths = [
    env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.ProgramData, env.APPDATA, env.LOCALAPPDATA,
    join(home, 'AppData'), join(home, '.ssh'), join(home, '.config'), join(home, 'Library'), userData, app.getAppPath(),
    ...(process.platform === 'win32' ? [] : ['/etc', '/usr', '/bin', '/sbin', '/var', '/System', '/Library', '/Applications', '/private']),
  ].filter((path): path is string => Boolean(path));
  return [...new Set(paths.flatMap((path) => {
    try {
      return [path, realpathSync.native(path)];
    } catch {
      return [path];
    }
  }))];
}

/** Development and tests only. A packaged app never reads this, so nobody can mistake a script for AI. */
function scriptedClient(): ModelClient | null {
  const path = process.env.ACP_AGENT_SCRIPTED_MODEL;
  if (!path || app.isPackaged) return null;
  const scripts = JSON.parse(readFileSync(path, 'utf8')) as { match: string; turns: ScriptedTurn[] }[];
  return new ScriptedModelClient((text) => scripts.find((script) => text.includes(script.match))?.turns ?? []);
}

/** With a licence, calls go to our server. Without one, a developer's own key in the environment is used. */
class LicensedModelClient implements ModelClient {
  readonly scripted = false;
  private readonly own = createRemoteClient();
  private readonly server: ServerModelClient;

  constructor(private readonly licence: LicenceService, serverUrl: string) {
    this.server = new ServerModelClient({ baseURL: serverUrl, key: () => licence.keyForAi() });
  }
  private get current(): ModelClient {
    return this.licence.keyForAi() ? this.server : this.own;
  }
  get provider(): string {
    return this.current.provider;
  }
  configured(): boolean {
    return this.current.configured();
  }
  async generate(request: ModelRequest): Promise<ModelReply> {
    try {
      return await this.current.generate(request);
    } catch (error) {
      // A larger model can be refused while there is still enough for the small one.
      if (error instanceof AiUnavailableError && request.model === DEFAULT_MODELS.small) this.licence.noteRefusal(error.code);
      throw error;
    }
  }
}

/** The name of a model in Ollama on this computer, for work that costs nothing and sends nothing. */
function localModel(): string | null {
  return process.env.ACP_AGENT_LOCAL_MODEL?.trim() || null;
}

/** Makes a frame small before it is sent, and measures how alike two frames are. */
export function prepareFrame(bytes: Uint8Array): PreparedFrame | null {
  const image = nativeImage.createFromBuffer(Buffer.from(bytes));
  if (image.isEmpty()) return null;
  const small = image.getSize().width > FRAME_WIDTH ? image.resize({ width: FRAME_WIDTH, quality: 'good' }) : image;
  const thumb = image.resize({ width: 9, height: 8, quality: 'good' }).toBitmap();
  if (thumb.length < 9 * 8 * 4) return null;
  const grey = Array.from({ length: 72 }, (_, i) => thumb[i * 4]! * 0.114 + thumb[i * 4 + 1]! * 0.587 + thumb[i * 4 + 2]! * 0.299);
  return { bytes: small.toJPEG(70), ...small.getSize(), hash: differenceHash(grey) };
}

export interface AgentSetup {
  service: AgentService;
  /** Call it when the licence changed. */
  licenceChanged(): void;
  /** Shared with the edit assistant, so there is one budget. */
  directorModel: BudgetedModel;
}

export async function createAgentService(options: {
  userData: string;
  media: LocalMediaStore;
  content: LocalProjectContentStore;
  addSound(projectId: string, soundId: string): Promise<{ id: string }>;
  window: () => BrowserWindow | null;
  licence: LicenceService;
  aiServerUrl: string | null;
}): Promise<AgentSetup> {
  const { userData, media, content, addSound, window, licence, aiServerUrl } = options;
  const files = new AgentFiles(join(userData, 'agents'));
  const settings = await files.loadSettings();
  const scripted = scriptedClient();
  const local = scripted ? null : localModel();
  const prices = new PriceTable([...MODEL_PRICES, ...(scripted ? [SCRIPTED_PRICE] : []), ...(local ? [localPrice(local)] : [])]);
  const ledger = await BudgetLedger.open(new FileLedgerStore(files.ledgerPath), settings.caps).catch(() => null);
  let service: AgentService | null = null;
  // With a licence our server keeps the limits, and bought credits may go past the ones of this computer.
  const useCaps = () => ledger?.setCaps(licence.keyForAi() ? { ...settings.caps, totalUsd: 1_000, userTotalUsd: 1_000, dailyUsd: 50, userDailyUsd: 50 } : settings.caps);
  useCaps();
  const budgeted = (client: ModelClient) => ledger && new BudgetedModel(client, prices, ledger, { onCall: (record) => service?.logCall(record) });
  const realClient = aiServerUrl ? new LicensedModelClient(licence, aiServerUrl) : createRemoteClient();
  const real = budgeted(realClient);

  const ask = <T>(show: (parent: BrowserWindow | null) => Promise<T>): Promise<T> => show(window());
  service = new AgentService({
    files,
    settings,
    access: new FolderAccess({ protectedRoots: protectedRoots(userData), trash: (path) => shell.trashItem(path), inUse: (path) => media.usesFile(path) }),
    model: scripted ? budgeted(scripted) : local ? budgeted(new OllamaModelClient({ baseURL: process.env.ACP_AGENT_OLLAMA_URL?.trim() || undefined, contextTokens: 4_096 })) : real,
    models: scripted ? { small: SCRIPTED_MODEL } : local ? { small: local } : { ...DEFAULT_MODELS, ...(process.env.ACP_AGENT_MODEL?.trim() ? { small: process.env.ACP_AGENT_MODEL.trim() } : {}) },
    onThisComputer: Boolean(local),
    aiProblem: scripted || local || !aiServerUrl ? undefined : () => (licence.keyForAi() || !providerKeyPresent() ? licence.view().problem : null),
    // A model on an ordinary computer needs minutes for a long answer, and its memory is small.
    limits: local ? { callTimeoutMs: 300_000, maxOutputTokens: 600, maxHistoryTokens: 2_200 } : undefined,
    media,
    content,
    addSound,
    watchVideo,
    dialogs: {
      pickFolder: () =>
        ask(async (parent) => {
          const settings = { title: 'Choose a folder the assistant may use', buttonLabel: 'Allow this folder', defaultPath: app.getPath('videos'), properties: ['openDirectory' as const] };
          const result = parent ? await dialog.showOpenDialog(parent, settings) : await dialog.showOpenDialog(settings);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        }),
      confirmChanges: (name) =>
        ask(async (parent) => {
          const settings = {
            type: 'warning' as const,
            title: 'Allow changes',
            message: `Let the assistant change files in ${name}?`,
            detail: 'The assistant asks before each change, unless you choose Full auto. Replaced and deleted files go to the recycle bin.',
            buttons: ['Cancel', 'Allow changes'],
            defaultId: 0,
            cancelId: 0,
          };
          const result = parent ? await dialog.showMessageBox(parent, settings) : await dialog.showMessageBox(settings);
          return result.response === 1;
        }),
    },
    onChange: (overview) => {
      const target = window();
      if (target && !target.isDestroyed()) target.webContents.send(AGENT_IPC.changed, overview);
    },
  });
  await service.load();
  // Without a readable record nothing may be spent, by the assistant either.
  const closed = await BudgetLedger.open(new MemoryLedgerStore(), { totalUsd: 0, dailyUsd: 0, userTotalUsd: 0, userDailyUsd: 0, taskUsd: 0 });
  const ready = service;
  return { service, licenceChanged: () => (useCaps(), ready.refreshView()), directorModel: real ?? new BudgetedModel(realClient, prices, closed) };
}

export function registerAgentIpc(service: AgentService, assertTrustedSender: (event: IpcMainInvokeEvent) => void): void {
  const handle = (channel: string, listener: (...args: unknown[]) => unknown) =>
    ipcMain.handle(channel, async (event, ...args: unknown[]) => {
      try {
        assertTrustedSender(event);
        return await listener(...args);
      } catch (error) {
        throw userFacingError(error);
      }
    });
  handle(AGENT_IPC.get, () => service.overview());
  handle(AGENT_IPC.start, (input) => service.start(parseTaskInput(input)));
  handle(AGENT_IPC.control, (taskId, action) => service.control(parseId(taskId), parseOneOf(action, ['pause', 'cancel', 'resume', 'remove'])));
  handle(AGENT_IPC.decide, (id, decision) => service.decide(parseId(id), parseDecision(decision)));
  handle(AGENT_IPC.addFolder, () => service.addFolder());
  handle(AGENT_IPC.setFolderAccess, (id, access) => service.setFolderAccess(parseId(id), parseOneOf(access, ['read', 'write'])));
  handle(AGENT_IPC.removeFolder, (id) => service.removeFolder(parseId(id)));
  handle(AGENT_IPC.removeNote, (note) => service.removeNote(parseNote(note)));
  handle(AGENT_IPC.learnStyle, (id) => service.learnStyle(parseId(id)));
  handle(AGENT_IPC.removeRule, (id, kind) => service.removeRule(parseId(id), parseKind(kind)));
}
