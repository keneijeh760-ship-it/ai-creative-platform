// Asks a running website for one page per rule in `_headers` and compares the answer with the file.
// Usage: node scripts/check-site-headers.mjs https://example.com apps/site/dist
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseHeaders } from '../apps/site/docker/headers-to-caddy.mjs';

const [base, dist] = process.argv.slice(2);
if (!base || !dist) throw new Error('Usage: node scripts/check-site-headers.mjs <address> <dist folder>');
const rules = parseHeaders(readFileSync(join(dist, '_headers'), 'utf8'));

/** A real address for the rule: the page itself, or the first file in the folder. */
function example(path) {
  if (!path.endsWith('*') || path === '/*') return path.replace('*', '');
  const folder = path.slice(0, -1);
  const file = existsSync(join(dist, folder)) && readdirSync(join(dist, folder), { withFileTypes: true }).find((entry) => entry.isFile());
  return file ? folder + file.name : null;
}

let problems = 0;
const check = (ok, text) => {
  console.log(`${ok ? 'ok     ' : 'PROBLEM'} ${text}`);
  if (!ok) problems++;
};

for (const { path, headers } of rules) {
  const target = example(path);
  if (!target) {
    check(false, `${path} matches no file in ${dist}`);
    continue;
  }
  const response = await fetch(new URL(target, base), { signal: AbortSignal.timeout(15_000) });
  check(response.status === 200, `${target} answers ${response.status}`);
  for (const [name, value] of headers) check(response.headers.get(name) === value, `${target} ${name}: ${response.headers.get(name)}`);
}

const editor = await fetch(new URL('/app/', base), { signal: AbortSignal.timeout(15_000) });
check(editor.status === 200 && (await editor.text()).includes('Content-Security-Policy'), `/app/ answers ${editor.status} with the editor`);
const missing = await fetch(new URL('/no-such-page', base), { signal: AbortSignal.timeout(15_000) });
check(missing.status === 404, `/no-such-page answers ${missing.status}`);
if (problems) {
  console.error(`${problems} problem(s)`);
  process.exitCode = 1;
}
