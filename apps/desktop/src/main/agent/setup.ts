import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  BudgetedModel,
  BudgetLedger,
  DEFAULT_MODELS,
  differenceHash,
  gatewayKeyPresent,
  GatewayModelClient,
  localPrice,
  MemoryLedgerStore,
  MODEL_PRICES,
  type ModelClient,
  type ModelReply,
  type ModelRequest,
  OllamaModelClient,
  PriceTable,
  SCRIPTED_MODEL,
  SCRIPTED_PRICE,
  ScriptedModelClient,
  type ScriptedTurn,
  ServerModelClient,
} from '@acp/agent-runtime';
import type { PreparedFrame } from '@acp/media-local';
import { app, type BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent, nativeImage, shell } from 'electron';
import { AGENT_IPC, parseDecision, parseId, parseKind, parseLimits, parseOneOf, parseTaskInput } from '../../shared/agent-ipc';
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
  private readonly own = new GatewayModelClient();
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
  generate(request: ModelRequest): Promise<ModelReply> {
    return this.current.generate(request);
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
  /** Shared with the edit assistant, so there is one budget. */
  directorModel: BudgetedModel;
}

export async function createAgentService(options: {
  userData: string;
  media: LocalMediaStore;
  content: LocalProjectContentStore;
  window: () => BrowserWindow | null;
  licence: LicenceService;
  aiServerUrl: string | null;
}): Promise<AgentSetup> {
  const { userData, media, content, window, licence, aiServerUrl } = options;
  const files = new AgentFiles(join(userData, 'agents'));
  const settings = await files.loadSettings();
  const scripted = scriptedClient();
  const local = scripted ? null : localModel();
  const prices = new PriceTable([...MODEL_PRICES, ...(scripted ? [SCRIPTED_PRICE] : []), ...(local ? [localPrice(local)] : [])]);
  const ledger = await BudgetLedger.open(new FileLedgerStore(files.ledgerPath), settings.caps).catch(() => null);
  let service: AgentService | null = null;
  const budgeted = (client: ModelClient) => ledger && new BudgetedModel(client, prices, ledger, { onCall: (record) => service?.logCall(record) });
  const realClient = aiServerUrl ? new LicensedModelClient(licence, aiServerUrl) : new GatewayModelClient();
  const real = budgeted(realClient);

  const ask = <T>(show: (parent: BrowserWindow | null) => Promise<T>): Promise<T> => show(window());
  service = new AgentService({
    files,
    settings,
    access: new FolderAccess({ protectedRoots: protectedRoots(userData), trash: (path) => shell.trashItem(path), inUse: (path) => media.usesFile(path) }),
    model: scripted ? budgeted(scripted) : local ? budgeted(new OllamaModelClient({ baseURL: process.env.ACP_AGENT_OLLAMA_URL?.trim() || undefined, contextTokens: 4_096 })) : real,
    models: scripted ? { small: SCRIPTED_MODEL } : local ? { small: local } : DEFAULT_MODELS,
    onThisComputer: Boolean(local),
    aiProblem: scripted || local || !aiServerUrl ? undefined : () => (licence.keyForAi() || !gatewayKeyPresent() ? licence.view().problem : null),
    // A model on an ordinary computer needs minutes for a long answer, and its memory is small.
    limits: local ? { callTimeoutMs: 300_000, maxOutputTokens: 600, maxHistoryTokens: 2_200 } : undefined,
    media,
    content,
    dialogs: {
      pickFolder: () =>
        ask(async (parent) => {
          const settings = { title: 'Allow agents to look in a folder', buttonLabel: 'Allow this folder', properties: ['openDirectory' as const] };
          const result = parent ? await dialog.showOpenDialog(parent, settings) : await dialog.showOpenDialog(settings);
          return result.canceled ? null : (result.filePaths[0] ?? null);
        }),
      confirmChanges: (name) =>
        ask(async (parent) => {
          const settings = {
            type: 'warning' as const,
            title: 'Allow changes',
            message: `Let agents change files in ${name}?`,
            detail: 'Agents still ask before they create, replace, move or delete a file. Replaced and deleted files go to the recycle bin.',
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
  return { service, directorModel: real ?? new BudgetedModel(realClient, prices, closed) };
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
  handle(AGENT_IPC.removeRule, (id, kind) => service.removeRule(parseId(id), parseKind(kind)));
  handle(AGENT_IPC.setLimits, (limits) => service.setLimits(parseLimits(limits)));
}
