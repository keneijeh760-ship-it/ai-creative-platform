import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { textFont } from '@acp/media-local';
import { LocalStyleStore, MAX_LOGO_BYTES, type StyleFiles } from './local-style';

/** The kit in memory, as a host would keep it. */
function memory(first: string | null = null) {
  const kept = { kit: first, aside: [] as string[], logos: new Map<string, Uint8Array<ArrayBuffer>>() };
  const files: StyleFiles = {
    read: async () => kept.kit,
    write: async (data) => void (kept.kit = data),
    setAside: async () => {
      kept.aside.push(kept.kit!);
      kept.kit = null;
    },
    writeFile: async (key, data) => void kept.logos.set(key, data),
    readFile: async (key) => kept.logos.get(key)!,
    pathOf: (key) => key,
  };
  return { kept, store: new LocalStyleStore(files) };
}
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const clip = { kind: 'clip', effects: { look: { id: 'noir', strength: 0.5 }, motion: 'zoom_in' } };

describe('own looks', () => {
  it('are kept, renamed and deleted, and survive a restart', async () => {
    const { kept, store } = memory();
    await store.change({ type: 'addLook', name: ' Evening ', look: clip });
    const two = await store.change({ type: 'addLook', name: 'Loud', look: { kind: 'text', style: { font: 'anton', size: 2 } } });
    assert.deepEqual(two.looks.map(({ name, kind }) => [name, kind]), [['Evening', 'clip'], ['Loud', 'text']]);
    const again = memory(kept.kit).store;
    assert.deepEqual(await again.get(), two);
    await again.change({ type: 'renameLook', id: two.looks[0]!.id, name: 'Night' });
    const one = await again.change({ type: 'removeLook', id: two.looks[1]!.id });
    assert.deepEqual(one.looks.map((look) => look.name), ['Night']);
  });

  it('hold only the parts that fit every clip', async () => {
    const { store, kept } = memory();
    for (const look of [
      null,
      { kind: 'clip', effects: {} },
      { kind: 'clip', effects: { ...clip.effects, audio: { gainDb: 3 } } },
      { kind: 'clip', effects: { ...clip.effects, layout: { x: 0, y: 0, scale: 1 } } },
      { kind: 'text', style: { size: 900 } },
      { kind: 'other', effects: clip.effects },
    ])
      await assert.rejects(store.change({ type: 'addLook', name: 'x', look }), /no look here/);
    await assert.rejects(store.change({ type: 'addLook', name: '', look: clip }), /name/);
    await assert.rejects(store.change({ type: 'else' }), /out of range/);
    assert.equal(kept.kit, null);
  });

  it('are not lost when changes come at the same time, or when the file is damaged', async () => {
    const { store } = memory();
    await Promise.all([1, 2, 3, 4, 5].map((n) => store.change({ type: 'addLook', name: `Look ${n}`, look: clip })));
    assert.equal((await store.get()).looks.length, 5);
    const damaged = memory('{"looks":[');
    assert.deepEqual((await damaged.store.get()).looks, []);
    assert.deepEqual(damaged.kept.aside, ['{"looks":[']);
  });
});

describe('the brand', () => {
  it('has up to 6 colors and 2 fonts of the app', async () => {
    const { store } = memory();
    const kit = await store.change({ type: 'setBrand', colors: ['#AABBCC', '#aabbcc', '#111111'], fonts: ['anton', 'fira'] });
    assert.deepEqual([kit.colors, kit.fonts], [['#aabbcc', '#111111'], ['anton', 'fira']]);
    const colors = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007'];
    await assert.rejects(store.change({ type: 'setBrand', colors, fonts: [] }), /up to 6/);
    await assert.rejects(store.change({ type: 'setBrand', colors: ['red'], fonts: [] }), /colors/);
    await assert.rejects(store.change({ type: 'setBrand', colors: [], fonts: ['anton', 'fira', 'bebas'] }), /up to 2/);
    await assert.rejects(store.change({ type: 'setBrand', colors: [], fonts: ['unknown'] }), /fonts/);
    assert.deepEqual((await store.get()).colors, kit.colors);
  });

  it('takes a real picture as the logo, by what is in the file', async () => {
    const { store, kept } = memory();
    const { logo } = await store.change({ type: 'setLogo', fileName: 'shop.gif', data: png });
    assert.match(logo!.key, /\.png$/);
    assert.deepEqual((await store.logo())!.data, png);
    await store.change({ type: 'setLogo', fileName: 'new.png', data: png });
    assert.equal(kept.logos.size, 2, 'projects may still use the one before');
    for (const data of [new Uint8Array([1, 2, 3]), new Uint8Array(MAX_LOGO_BYTES + 1), 'C:/secret.png'])
      await assert.rejects(store.change({ type: 'setLogo', fileName: 'x.png', data }), /picture/);
    assert.equal((await store.change({ type: 'removeLogo' })).logo, null);
    assert.equal(await store.logo(), null);
    const path = memory(JSON.stringify({ looks: [], colors: [], fonts: [], logo: { fileName: 'x', key: '../../secret.png' } }));
    assert.equal(await path.store.logo(), null, 'a file cannot name another place');
  });

  it('keeps the file on disk of the Windows app', async () => {
    const folder = join(await mkdtemp(join(tmpdir(), 'acp-style-')), 'style');
    const { styleFiles } = await import('./style-files');
    const store = new LocalStyleStore(styleFiles(folder));
    assert.deepEqual((await store.get()).looks, []);
    await store.change({ type: 'setLogo', fileName: 'shop.png', data: png });
    assert.deepEqual((await store.logo())!.data, png);
    assert.equal((await readdir(folder)).length, 2);
    await writeFile(join(folder, 'my-style.json'), 'broken');
    assert.equal((await store.get()).logo, null);
    const aside = (await readdir(folder)).find((name) => name.includes('damaged'))!;
    assert.equal(await readFile(join(folder, aside), 'utf8'), 'broken');
  });
});

describe('own fonts', () => {
  const anton = async () => new Uint8Array(await readFile(new URL('../../../../packages/media-local/fonts/Anton-Regular.ttf', import.meta.url)));

  it('are checked, kept, used and still there for projects after they are removed', async () => {
    const { kept, store } = memory();
    const { ownFonts } = await store.change({ type: 'addFont', data: await anton() });
    const id = ownFonts[0]!.id;
    assert.match(ownFonts[0]!.label, /Anton/);
    assert.equal(textFont(id).family, id);
    assert.ok((await store.font(id)).length > 10_000);
    assert.deepEqual((await store.change({ type: 'setBrand', colors: [], fonts: [id] })).fonts, [id]);

    const again = memory(kept.kit).store;
    assert.equal((await again.get()).ownFonts[0]!.id, id);
    const after = await store.change({ type: 'removeFont', id });
    assert.deepEqual([after.fonts, after.ownFonts[0]!.removed], [[], true]);
    assert.equal(textFont(id).family, id);
    await assert.rejects(store.change({ type: 'setBrand', colors: [], fonts: [id] }), /from the list/);
  });

  it('are refused in plain words, and a wrong id reads no file', async () => {
    const { store } = memory();
    await assert.rejects(store.change({ type: 'addFont', data: png }), /TTF or OTF/);
    await assert.rejects(store.change({ type: 'addFont', data: 'C:/font.ttf' }), /TTF or OTF/);
    await assert.rejects(store.font('../my-style.json'), /not here/);
    const odd = memory(JSON.stringify({ looks: [], colors: [], fonts: [], logo: null, ownFonts: [{ id: '../../x', label: 'x', characters: '' }] }));
    assert.deepEqual((await odd.store.get()).ownFonts, []);
  });
});
