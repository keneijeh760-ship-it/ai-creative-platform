import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * Gets the speech model of the browser version and puts it in apps/web/.cache/speech, from where the build takes it.
 * It is not in git because it is 78 MB. Run it once before a build that goes live: node apps/web/scripts/speech-files.mjs
 *
 * The weights are whisper-base.en of OpenAI (https://github.com/openai/whisper, MIT licence), in a form that a browser
 * can run and that also tells when each word is said. A folder with the three files can be given instead of a download.
 */
const FROM = 'https://huggingface.co/onnx-community/whisper-base.en_timestamped/resolve/fa239a41836c3305f6beec180e5940f3823ff5b8';
const FILES = [
  { name: 'encoder', path: 'onnx/encoder_model_quantized.onnx', sha256: '9b4d25507aef3d3a8d718695b8adcb0488e66aad8e884333c3fa73a1c3baa906' },
  { name: 'decoder', path: 'onnx/decoder_model_merged_quantized.onnx', sha256: 'afa8065a5f023f6e524417f9459cc09969023dd38149cd4dce16628b2c3a1773' },
  { name: 'words', path: 'tokenizer.json', sha256: '5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0' },
];
/** The web host takes files of up to 25 MiB. The same number is in src/speech/files.ts. */
const PART_BYTES = 20_000_000;

const target = resolve(import.meta.dirname, '../.cache/speech');
const local = process.argv[2];
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function get({ path, sha256: wanted }) {
  const near = local && join(local, path);
  let data;
  if (near && existsSync(near)) data = readFileSync(near);
  else {
    const response = await fetch(`${FROM}/${path}`);
    if (!response.ok) throw new Error(`${path}: the server answered ${response.status}`);
    data = Buffer.from(await response.arrayBuffer());
  }
  if (sha256(data) !== wanted) throw new Error(`${path} is not the file that was checked.`);
  return data;
}

mkdirSync(target, { recursive: true });
const made = [];
for (const file of FILES) {
  let data = await get(file);
  if (file.name === 'words') {
    const { model, added_tokens: added } = JSON.parse(data.toString('utf8'));
    const words = [];
    for (const [text, id] of Object.entries(model.vocab)) words[id] = text;
    for (const { id } of added) words[id] = '';
    data = Buffer.from(JSON.stringify(words));
  }
  const parts = [];
  for (let at = 0; at < data.length; at += PART_BYTES) {
    const part = data.subarray(at, at + PART_BYTES);
    writeFileSync(join(target, `${file.name}.${parts.length}`), part);
    parts.push(sha256(part));
  }
  made.push({ name: file.name, bytes: data.length, parts });
}
console.log(JSON.stringify(made));
