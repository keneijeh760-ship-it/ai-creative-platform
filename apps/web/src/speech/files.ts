/** The speech model of the browser version. It is kept in this browser after one download from the site itself. */

export interface ModelFile {
  name: 'encoder' | 'decoder' | 'words';
  bytes: number;
  /** Checksum of each part. A host may limit the size of one file, so large ones come in parts. */
  parts: string[];
}

export const PART_BYTES = 20_000_000;

/** Made by apps/web/scripts/speech-files.mjs, which also checks where the files come from. */
export const MODEL_FILES: ModelFile[] = [
  { name: 'encoder', bytes: 23_159_173, parts: ['9adc4d118cd8d01bc40cae11aa19dc7535a9fe50ee66e73600de070ca53473da', '530597688ac0e3ab3f9764e9494f8fafb0417179960c9d2e75a8f36dbaadf489'] },
  { name: 'decoder', bytes: 53_712_196, parts: ['2aceec382515e13211960e3d3da96d5201e1a26ada73cd57437ad99e6df9ef91', 'e456fcb9f82a42cad7770114ce9d87ba040878c0436ecfe7c855594ec6dd91b9', 'b4c27b7a1fa2f62b67a0f8a04195c326a8683e43bf44a8fa4550807cfc4ea7dd'] },
  { name: 'words', bytes: 512_532, parts: ['690a1540f41a40841866e3a778d1368900c1d15d4e84b90d1b9aa1bf4df8485c'] },
];

const STORE = 'speech-model-1';
const place = (name: string, part: number) => `./speech/${name}.${part}`;

export const modelParts = MODEL_FILES.flatMap(({ name, bytes, parts }) =>
  parts.map((sha256, i) => ({ address: place(name, i), sha256, bytes: Math.min(PART_BYTES, bytes - i * PART_BYTES) })),
);

export const openStore = () => caches.open(STORE);

/** Where the words of a file are kept. The number goes up when words or times get better, so that older ones are not used again. */
export const wordsKey = (sha256: string) => `words.1:${sha256}`;

/** Null when a part is missing. */
export async function readModelFile(name: ModelFile['name']): Promise<Uint8Array<ArrayBuffer> | null> {
  const file = MODEL_FILES.find((item) => item.name === name)!;
  const store = await openStore();
  const all = new Uint8Array(file.bytes);
  let at = 0;
  for (const [i] of file.parts.entries()) {
    const part = await (await store.match(place(name, i)))?.arrayBuffer();
    if (!part) return null;
    all.set(new Uint8Array(part), at);
    at += part.byteLength;
  }
  return all;
}
