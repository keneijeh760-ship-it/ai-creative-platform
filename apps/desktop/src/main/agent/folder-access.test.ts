import assert from 'node:assert/strict';
import { existsSync, promises as fs } from 'node:fs';
import { join } from 'node:path';
import { after, beforeEach, describe, it } from 'node:test';
import { FolderAccess, type FolderGrant } from './folder-access';
import { isProtectedName, parseRelativePath } from './path-rules';

const windows = process.platform === 'win32';
const base = join(process.cwd(), 'node_modules', 'agent-tests');
let root = '';
let allowed = '';
let outside = '';
let bin = '';
let used: string[] = [];
let access: FolderAccess;
let grant: FolderGrant;

const read = (path: string) => fs.readFile(path, 'utf8');
const refuses = (work: Promise<unknown>, pattern: RegExp) => assert.rejects(work, pattern);

beforeEach(async () => {
  await fs.mkdir(base, { recursive: true });
  root = await fs.mkdtemp(join(base, 'run-'));
  [allowed, outside, bin] = ['allowed', 'outside', 'bin'].map((name) => join(root, name)) as [string, string, string];
  for (const path of [join(allowed, 'scripts'), outside, bin, join(root, 'app-data', 'inner')]) await fs.mkdir(path, { recursive: true });
  await fs.writeFile(join(allowed, 'notes.txt'), 'hello');
  await fs.writeFile(join(allowed, 'scripts', 'intro.md'), 'intro');
  await fs.writeFile(join(allowed, '.env'), 'KEY=1');
  await fs.writeFile(join(outside, 'secret.txt'), 'secret');
  used = [];
  let trashed = 0;
  access = new FolderAccess({
    protectedRoots: [join(root, 'app-data')],
    trash: (path) => fs.rename(path, join(bin, `${trashed++}`)),
    inUse: async (path) => used.includes(path),
  });
  grant = { ...(await access.createGrant(allowed, [])), access: 'write' };
});
after(() => fs.rm(base, { recursive: true, force: true }));

describe('paths written by a model', () => {
  const bad = [
    '../outside/secret.txt', 'scripts/../../outside/secret.txt', 'scripts\\..\\..\\outside\\secret.txt', '..', './notes.txt', 'scripts/.../x.txt',
    'C:\\Windows\\win.ini', 'C:notes.txt', '/etc/passwd', '\\Windows\\win.ini', '\\\\server\\share\\x.txt', '//server/share/x.txt',
    '\\\\?\\C:\\x.txt', '\\\\.\\PhysicalDrive0', 'notes.txt:hidden', 'notes.txt::$DATA', 'notes.txt.', 'notes.txt ', 'scripts./intro.md',
    'NUL', 'con.txt', 'aux.md', 'COM1', 'lpt9.txt', 'COM\u00b9.txt', 'nul .txt', 'CONIN$', 'scripts/prn.txt', 'a\u0000b.txt', 'a\nb.txt', '*.txt', 'no?es.txt',
    'invoice\u202etxt.md', 'no\u200btes.txt', 'scripts//intro.md', 'scripts/', `${'a/'.repeat(300)}b.txt`,
    '.env', '.ENV', '.env.local', 'config/.env.production', '.ssh/id_rsa', 'id_ed25519.pub', '.git/config', 'keys/server.PEM', 'vault.kdbx', 'credentials.json', '.npmrc',
    'AppData/Local/x.txt', 'profile/Login Data', 'Cookies', 'wallet.dat',
  ];
  for (const path of bad) it(`refuses ${JSON.stringify(path).slice(0, 60)}`, () => refuses(access.readText(grant, path), /./).then(() => assert.throws(() => parseRelativePath(path))));

  it('accepts ordinary names, in any case and with either slash', async () => {
    assert.equal((await access.readText(grant, 'scripts\\intro.md')).text, 'intro');
    if (windows) assert.equal((await access.readText(grant, 'NOTES.TXT')).text, 'hello');
    for (const name of ['environment.txt', 'console.txt', 'nullable.md', 'credential notes.txt', 'com10.txt', 'My keys.txt']) {
      assert.equal(isProtectedName(name), false);
      assert.deepEqual(parseRelativePath(name), [name]);
    }
  });
});

describe('links', () => {
  it('refuses a junction or folder link at any depth, for every operation', async () => {
    await fs.symlink(outside, join(allowed, 'link'), 'junction');
    await fs.symlink(outside, join(allowed, 'scripts', 'deep'), 'junction');
    for (const folder of ['link', 'scripts/deep']) {
      await refuses(access.readText(grant, `${folder}/secret.txt`), /link to another place/);
      await refuses(access.list(grant, folder), /link to another place/);
      await refuses(access.create(grant, `${folder}/new.txt`, 'x', ['.txt']), /link to another place/);
      await refuses(access.checkChange(grant, `${folder}/secret.txt`), /link to another place/);
      await refuses(access.mediaPath(grant, `${folder}/secret.txt`), /link to another place/);
    }
    assert.deepEqual((await access.search(grant, 'secret', new AbortController().signal)).found, []);
    const listing = await access.list(grant, '');
    // Folders first, then the newest file first.
    assert.deepEqual(listing.entries.map((entry) => entry.name), ['scripts', 'notes.txt']);
    await fs.writeFile(join(allowed, 'older.txt'), 'x');
    await fs.utimes(join(allowed, 'older.txt'), new Date('2020-01-01'), new Date('2020-01-01'));
    assert.deepEqual((await access.list(grant, '')).entries.map((entry) => entry.name), ['scripts', 'notes.txt', 'older.txt']);
    await fs.rm(join(allowed, 'older.txt'));
    assert.equal(listing.hidden, 2);
    assert.deepEqual(await fs.readdir(outside), ['secret.txt']);
  });

  it('refuses a file link', async (t) => {
    try {
      await fs.symlink(join(outside, 'secret.txt'), join(allowed, 'file-link.txt'), 'file');
    } catch {
      return t.skip('this account may not create file links');
    }
    await refuses(access.readText(grant, 'file-link.txt'), /link to another place/);
  });

  it('refuses a hard link to a file outside, for reading and changing', async () => {
    await fs.link(join(outside, 'secret.txt'), join(allowed, 'hard.txt'));
    await refuses(access.readText(grant, 'hard.txt'), /linked to another place/);
    await refuses(access.checkChange(grant, 'hard.txt'), /linked to another place/);
  });

  it('notices when the granted folder itself is replaced', async () => {
    await fs.rename(allowed, join(root, 'moved'));
    await fs.symlink(outside, allowed, 'junction');
    await refuses(access.readText(grant, 'secret.txt'), /moved or replaced/);
    await fs.unlink(allowed);
    await fs.mkdir(allowed);
    await refuses(access.list(grant, ''), /moved or replaced/);
  });

  it('refuses short names, which can stand for a protected folder', { skip: !windows || !existsSync('C:\\PROGRA~1') }, async () => {
    const stat = await fs.lstat('C:\\', { bigint: true });
    const drive: FolderGrant = { ...grant, path: 'C:\\', device: String(stat.dev), inode: String(stat.ino), access: 'read' };
    await refuses(access.list(drive, 'PROGRA~1'), /does not lead where it seems to/);
  });

  it('never writes outside while a folder is swapped for a junction again and again', async () => {
    const target = join(allowed, 'swap');
    await fs.mkdir(target);
    let stop = false;
    const attacker = (async () => {
      while (!stop) {
        await fs.rename(target, join(allowed, 'aside')).catch(() => undefined);
        await fs.symlink(outside, target, 'junction').catch(() => undefined);
        await new Promise((done) => setImmediate(done));
        await fs.unlink(target).catch(() => undefined);
        await fs.rename(join(allowed, 'aside'), target).catch(() => undefined);
        await new Promise((done) => setImmediate(done));
      }
    })();
    let leaked = 0;
    for (let i = 0; i < 150; i++) {
      await access.create(grant, `swap/${i}.txt`, 'x', ['.txt']).catch(() => undefined);
      await access.readText(grant, 'swap/secret.txt').then(() => (leaked += 1), () => undefined);
    }
    stop = true;
    await attacker;
    assert.equal(leaked, 0);
    assert.deepEqual((await fs.readdir(outside)).filter((name) => /^\d+\.txt$/.test(name)), []);
  });
});

describe('grants', () => {
  it('refuses drives, protected places, folders around them, links to them and duplicates', async () => {
    await refuses(access.createGrant(windows ? 'C:\\' : '/', []), /whole drive|protected/);
    await refuses(access.createGrant(join(root, 'app-data'), []), /belongs to/);
    await refuses(access.createGrant(join(root, 'app-data', 'inner'), []), /belongs to/);
    await refuses(access.createGrant(root, []), /contains protected/);
    await fs.symlink(join(root, 'app-data'), join(root, 'innocent'), 'junction');
    await refuses(access.createGrant(join(root, 'innocent'), []), /belongs to/);
    await fs.mkdir(join(root, '.ssh'));
    await refuses(access.createGrant(join(root, '.ssh'), []), /protected/);
    await refuses(access.createGrant(allowed, [grant]), /already allowed/);
    if (windows) await refuses(access.createGrant('\\\\localhost\\C$\\Windows', []), /on this computer/);
  });

  it('starts read only, and read only means no change of any kind', async () => {
    const fresh = await access.createGrant(join(allowed, 'scripts'), [grant]);
    assert.equal(fresh.access, 'read');
    const readOnly = { ...grant, access: 'read' as const };
    const { sha256 } = await access.checkChange(grant, 'notes.txt');
    await refuses(access.create(readOnly, 'new.txt', 'x', ['.txt']), /read only/);
    await refuses(access.create(readOnly, 'notes.txt', 'x', ['.txt'], { replaceSha256: sha256 }), /read only/);
    await refuses(access.recycle(readOnly, 'notes.txt', sha256), /read only/);
    await refuses(access.move({ grant: readOnly, path: 'notes.txt' }, { grant, path: 'n.txt' }, sha256), /read only/);
    await refuses(access.move({ grant, path: 'notes.txt' }, { grant: readOnly, path: 'n.txt' }, sha256), /read only/);
    assert.equal(await read(join(allowed, 'notes.txt')), 'hello');
  });
});

describe('changes', () => {
  it('creates a file only when the name is free and the type is allowed', async () => {
    await access.create(grant, 'scripts/new.txt', 'text', ['.txt']);
    assert.equal(await read(join(allowed, 'scripts', 'new.txt')), 'text');
    await refuses(access.create(grant, 'notes.txt', 'x', ['.txt']), /already exists/);
    for (const name of ['run.bat', 'run.ps1', 'run.txt.exe', 'link.lnk', 'page.url', 'noextension']) await refuses(access.create(grant, name, 'x', ['.txt', '.md']), /Only these types/);
    assert.deepEqual((await fs.readdir(allowed)).sort(), ['.env', 'notes.txt', 'scripts']);
  });

  it('lets only one of two writers have a new name', async () => {
    const results = await Promise.allSettled(['a', 'b', 'c'].map((text) => access.create(grant, 'race.txt', text, ['.txt'])));
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  });

  it('replaces only the version the user saw, and keeps the old one in the recycle bin', async () => {
    const { sha256 } = await access.checkChange(grant, 'notes.txt');
    await fs.writeFile(join(allowed, 'notes.txt'), 'edited by the user');
    await refuses(access.create(grant, 'notes.txt', 'agent', ['.txt'], { replaceSha256: sha256 }), /changed after the user was asked/);
    await refuses(access.recycle(grant, 'notes.txt', sha256), /changed after the user was asked/);
    assert.equal(await read(join(allowed, 'notes.txt')), 'edited by the user');
    const next = await access.checkChange(grant, 'notes.txt');
    await access.create(grant, 'notes.txt', 'agent', ['.txt'], { replaceSha256: next.sha256 });
    assert.equal(await read(join(allowed, 'notes.txt')), 'agent');
    assert.equal(await read(join(bin, '0')), 'edited by the user');
  });

  it('changes nothing when the recycle bin does not work', async () => {
    const stuck = new FolderAccess({ protectedRoots: [], trash: () => Promise.reject(new Error('no bin')), inUse: async () => false });
    const { sha256 } = await access.checkChange(grant, 'notes.txt');
    await refuses(stuck.create(grant, 'notes.txt', 'agent', ['.txt'], { replaceSha256: sha256 }), /no bin/);
    await refuses(stuck.recycle(grant, 'notes.txt', sha256), /no bin/);
    assert.equal(await read(join(allowed, 'notes.txt')), 'hello');
    assert.deepEqual((await fs.readdir(allowed)).sort(), ['.env', 'notes.txt', 'scripts']);
  });

  it('moves without overwriting or changing the type', async () => {
    const { sha256 } = await access.checkChange(grant, 'notes.txt');
    await fs.writeFile(join(allowed, 'taken.txt'), 'mine');
    await refuses(access.move({ grant, path: 'notes.txt' }, { grant, path: 'taken.txt' }, sha256), /already exists/);
    await refuses(access.move({ grant, path: 'notes.txt' }, { grant, path: 'notes.bat' }, sha256), /keep the file type/);
    await access.move({ grant, path: 'notes.txt' }, { grant, path: 'scripts/notes.txt' }, sha256);
    assert.equal(await read(join(allowed, 'scripts', 'notes.txt')), 'hello');
    assert.equal(existsSync(join(allowed, 'notes.txt')), false);
  });

  it('leaves media that a project uses alone', async () => {
    used = [join(allowed, 'notes.txt')];
    await refuses(access.checkChange(grant, 'notes.txt'), /media used by a project/);
  });
});

describe('reading', () => {
  it('reads only small plain text', async () => {
    await fs.writeFile(join(allowed, 'big.txt'), Buffer.alloc(300 * 1024, 97));
    await fs.writeFile(join(allowed, 'binary.txt'), Buffer.from([0xff, 0xfe, 0x00, 0x41]));
    await fs.writeFile(join(allowed, 'clip.mp4'), 'x');
    await refuses(access.readText(grant, 'big.txt'), /larger than/);
    await refuses(access.readText(grant, 'binary.txt'), /not plain/);
    await refuses(access.readText(grant, 'clip.mp4'), /Only text files/);
    await refuses(access.readText(grant, 'scripts'), /Only text files|not a file/);
    await refuses(access.readText(grant, 'missing.txt'), /does not exist/);
  });
});
