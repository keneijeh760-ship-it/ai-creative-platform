// Turns a Cloudflare Pages `_headers` file into Caddy rules.
// Usage: node headers-to-caddy.mjs path/to/_headers > headers.caddy
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Reads `_headers` into [{ path, headers: [[name, value]] }]. */
export function parseHeaders(text) {
  const rules = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      rules.push({ path: line.trim(), headers: [] });
      continue;
    }
    const [, name, value] = line.match(/^\s+([A-Za-z0-9-]+)\s*:\s*(.+?)\s*$/) ?? [];
    if (!name || rules.length === 0) throw new Error(`_headers line ${index + 1} is not understood: ${line}`);
    rules.at(-1).headers.push([name, value]);
  }
  return rules;
}

/** Stops instead of guessing when a rule has no exact match in Caddy. */
export function toCaddy(rules) {
  const seen = new Map();
  const blocks = rules.map(({ path, headers }) => {
    if (!/^\/[^:{}"\s*]*\*?$/.test(path)) throw new Error(`This path pattern is not supported: ${path}`);
    const lines = headers.map(([name, value]) => {
      if (/[`{}]/.test(value)) throw new Error(`This value is not supported: ${name}: ${value}`);
      // Cloudflare joins the values when two matching rules set one header, and Caddy keeps only the last.
      for (const other of seen.get(name.toLowerCase()) ?? []) {
        const [a, b] = [path, other].map((p) => p.replace(/\*$/, ''));
        const overlap = (path.endsWith('*') && b.startsWith(a)) || (other.endsWith('*') && a.startsWith(b)) || a === b;
        if (overlap) throw new Error(`${name} is set twice for the same page, by ${other} and ${path}`);
      }
      seen.set(name.toLowerCase(), [...(seen.get(name.toLowerCase()) ?? []), path]);
      return `\t${name} \`${value}\``;
    });
    return `header ${path} {\n${lines.join('\n')}\n}\n`;
  });
  return blocks.join('');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(toCaddy(parseHeaders(readFileSync(process.argv[2], 'utf8'))));
}
