import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { LicenceStatus } from '@acp/agent-runtime';
import { parseLicenceKey } from '../../shared/licence-ipc';
import { type Cipher, LicenceFile } from './licence-file';
import { LicenceService } from './licence-service';

const KEY = 'CS-ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789';
const DAY = 86_400_000;
const START = Date.UTC(2026, 11, 25, 10);
const base = join(process.cwd(), 'node_modules', 'licence-tests');

const status = (over: Partial<LicenceStatus> = {}): LicenceStatus => ({
  state: 'active', paidUntil: START + 30 * DAY, renews: false, canManage: false, ai: { on: true, problem: null },
  usage: { month: { used: 250_000_000, limit: 1_000_000_000, resetsAt: START + 30 * DAY }, day: { used: 0, limit: 250_000_000 } }, ...over,
});
/** Not real encryption: it only shows whether the text went through the operating system's cipher. */
const cipher = (available = true): Cipher => ({
  isAsyncEncryptionAvailable: () => Promise.resolve(available),
  encryptStringAsync: (text) => Promise.resolve(Buffer.from(Buffer.from(text).toString('hex'))),
  decryptStringAsync: (data) => Promise.resolve({ result: Buffer.from(data.toString(), 'hex').toString(), shouldReEncrypt: false }),
});

describe('licence in the app', () => {
  let answer: () => Response;
  let asked: Request[];
  let clock: number;
  const opened: string[] = [];
  const path = join(base, 'licence.bin');
  const open = async (options: { server?: string | null; safe?: boolean } = {}) => {
    const service = new LicenceService({
      file: new LicenceFile(path, cipher(options.safe ?? true)),
      serverUrl: options.server === undefined ? 'https://ai.example.test' : options.server,
      now: () => clock,
      openExternal: (url) => Promise.resolve(void opened.push(url)),
      fetch: ((url: URL, init: RequestInit) => {
        asked.push(new Request(url, init));
        return Promise.resolve().then(answer);
      }) as typeof fetch,
    });
    await service.load();
    return service;
  };
  const offline = () => {
    throw new TypeError('no connection');
  };

  beforeEach(async () => {
    await rm(base, { recursive: true, force: true });
    await mkdir(base, { recursive: true });
    answer = () => Response.json(status());
    asked = [];
    clock = START;
  });
  afterEach(() => rm(base, { recursive: true, force: true }));

  it('keeps a key the server knows, encrypted, and never shows it to the window', async () => {
    const service = await open();
    assert.equal(service.view().state, 'none');
    assert.equal(service.keyForAi(), null);
    const view = await service.setKey(KEY);
    assert.deepEqual([view.state, view.aiReady, view.keyEnding, view.limit], ['active', true, '6789', null]);
    assert.equal(JSON.stringify(view).includes('ABCD'), false);
    assert.equal(asked[0]!.headers.get('authorization'), `Bearer ${KEY}`);
    assert.equal((await readFile(path, 'utf8')).includes('ABCD'), false);
    assert.equal((await open()).keyForAi(), KEY);
    await service.removeKey();
    assert.equal((await open()).keyForAi(), null);
  });

  it('keeps nothing when the key is unknown or could not be checked', async () => {
    const service = await open();
    answer = () => Response.json({ error: { code: 'licence_unknown', message: 'This licence key is not known.' } }, { status: 401 });
    await assert.rejects(service.setKey(KEY), /not known/);
    answer = offline;
    await assert.rejects(service.setKey(KEY), /Check the internet connection/);
    assert.equal(service.view().state, 'none');
    assert.deepEqual(await readdir(base), []);
  });

  it('writes nothing to disk without the system encryption, and says so', async () => {
    const service = await open({ safe: false });
    const view = await service.setKey(KEY);
    assert.deepEqual([view.onlyUntilClosed, service.keyForAi()], [true, KEY]);
    assert.deepEqual(await readdir(base), []);
  });

  it('trusts the last answer for 14 days offline, and then only says it could not check', async () => {
    const service = await open();
    await service.setKey(KEY);
    answer = offline;
    clock += 13 * DAY;
    assert.equal((await service.refresh()).state, 'active');
    clock += 2 * DAY;
    assert.deepEqual([(await service.refresh()).state, service.view().aiReady, service.view().problem], ['unchecked', true, null]);
    clock = START + 31 * DAY;
    assert.equal(service.view().state, 'grace');
    clock = START + 40 * DAY;
    assert.equal(service.view().state, 'ended');
    assert.match(service.view().problem!, /projects, editing and export still work/);
  });

  it('does not call a plan that renews ended before the server was asked', async () => {
    const service = await open();
    answer = () => Response.json(status({ renews: true }));
    await service.setKey(KEY);
    clock = START + 40 * DAY;
    assert.equal(service.view().state, 'unchecked');
  });

  it('says when AI is used up, and opens again at the reset or after credits were bought', async () => {
    const service = await open();
    await service.setKey(KEY);
    service.noteRefusal('licence_ended');
    assert.equal(service.view().limit, null);
    service.noteRefusal('day_used');
    const midnight = Date.UTC(2026, 11, 26);
    assert.deepEqual([service.view().limit, service.view().aiReady], [{ kind: 'day', resetsAt: midnight }, false]);
    // The server still counts a small rest, which is too little for a request.
    assert.equal((await service.refresh()).limit?.kind, 'day');
    answer = () => Response.json(status({ limit: null, credits: { left: 1_000, pack: { price: 'N2,500', months: 1 } } }));
    const view = await service.refresh();
    assert.deepEqual([view.limit, view.aiReady, view.credits], [null, true, { price: 'N2,500', months: 1 }]);
    service.noteRefusal('month_used');
    assert.equal(service.view().limit?.resetsAt, START + 30 * DAY);
    clock = START + 30 * DAY;
    assert.equal(service.view().limit, null);
    service.noteRefusal('service_used');
    assert.equal(service.view().credits, null);
    assert.equal(JSON.stringify(view).includes('Usd'), false);
  });

  it('passes on why AI is used up, and forgets it when it may be out of date', async () => {
    const service = await open();
    answer = () => Response.json(status({ ai: { on: false, problem: 'Your AI allowance for today is used up.' } }));
    const view = await service.setKey(KEY);
    assert.deepEqual([view.aiReady, view.problem], [false, 'Your AI allowance for today is used up.']);
    clock += 2 * 3_600_000;
    assert.deepEqual([service.view().aiReady, service.view().limit], [true, null]);
  });

  it('sends nothing when the user switched AI off', async () => {
    const service = await open();
    await service.setKey(KEY);
    const view = await service.setAiWanted(false);
    assert.deepEqual([service.keyForAi(), view.aiReady], [null, false]);
    assert.match(view.problem!, /switched AI off/);
  });

  it('notices a key that was replaced', async () => {
    const service = await open();
    await service.setKey(KEY);
    answer = () => Response.json({ error: { code: 'licence_unknown', message: 'This licence key is not known.' } }, { status: 401 });
    const view = await service.refresh();
    assert.deepEqual([view.state, view.aiReady], ['off', false]);
  });

  it('opens only safe pages', async () => {
    const service = await open();
    await service.open('buy');
    assert.equal(opened.at(-1), 'https://ai.example.test/buy');
    await service.setKey(KEY);
    answer = () => Response.json({ url: 'file:///c:/windows' });
    await assert.rejects(service.open('manage'), /could not be opened/);
    await assert.rejects(service.open('credits'), /could not be opened/);
    answer = () => Response.json({ url: 'https://checkout.paystack.com/x' });
    await service.open('credits');
    assert.equal(opened.at(-1), 'https://checkout.paystack.com/x');
  });

  it('has nothing to offer without a server address', async () => {
    const service = await open({ server: null });
    assert.deepEqual([service.view().offered, service.view().aiReady], [false, false]);
    await assert.rejects(service.setKey(KEY), /no AI service/);
  });

  it('checks the shape of a key', () => {
    assert.equal(parseLicenceKey(` ${KEY.toLowerCase()} `), KEY);
    for (const wrong of ['', 'CS-ABCD', `${KEY}-ABCD`, 7]) assert.throws(() => parseLicenceKey(wrong), /not a full licence key/);
  });

  it('is not known to projects, media or export, so it can never lock them', async () => {
    const main = join(process.cwd(), 'src', 'main');
    for (const file of ['local-projects.ts', 'local-project-content.ts', 'local-edit-batch.ts', 'media-protocol.ts', 'local-media.ts']) {
      assert.equal(/from '.*licence/.test(await readFile(join(main, file), 'utf8')), false, file);
    }
  });
});
