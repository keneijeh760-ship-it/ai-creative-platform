import { ToolRefusal } from '@acp/agent-runtime';

const MAX_PATH = 400;
/** Device names work in every folder and with any extension on Windows. */
const RESERVED = /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])\s*(?:\.|$)/i;
// eslint-disable-next-line no-control-regex
const FORBIDDEN_CHARACTERS = /[\u0000-\u001f\u007f<>:"|?*]/;
/** Characters that can make one name look like another in an approval. */
const DECEPTIVE = /[\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff\ufffc]/;

const PROTECTED_NAMES = new Set([
  '.ssh', '.gnupg', '.gpg', '.aws', '.azure', '.kube', '.docker', '.git', '.config', '.claude', '.password-store',
  'appdata', 'application data', 'local settings', '$recycle.bin', 'system volume information',
  '.npmrc', '.yarnrc', '.yarnrc.yml', '.pypirc', '.netrc', '_netrc', '.pgpass', '.git-credentials', '.htpasswd', '.vault-token',
  'login data', 'login data for account', 'web data', 'cookies', 'local state', 'key3.db', 'key4.db', 'cert9.db', 'logins.json', 'signons.sqlite',
  'wallet.dat', 'ntuser.dat', 'sam', 'security', 'secrets.json', 'service-account.json',
]);
const PROTECTED_PATTERNS = [
  /^\.env/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)/i,
  /^credentials?(?:\.|$)/i,
  /\.(?:pem|key|pfx|p12|p8|ppk|kdbx?|jks|keystore|asc|gpg|ovpn|rdp|env)$/i,
  /^\.acp-/i,
];

/** Names no agent may read, list, write or move, even inside a folder the user allowed. */
export function isProtectedName(name: string): boolean {
  const plain = name.toLowerCase().trim();
  return PROTECTED_NAMES.has(plain) || PROTECTED_PATTERNS.some((pattern) => pattern.test(plain));
}

/** Splits a path written by a model. Everything unusual is refused here, before the disk is touched. */
export function parseRelativePath(raw: string): string[] {
  const path = raw.normalize('NFC');
  if (path === '' || path === '.') return [];
  if (path.length > MAX_PATH) throw new ToolRefusal('That path is too long.');
  if (FORBIDDEN_CHARACTERS.test(path)) throw new ToolRefusal('Paths are written like "scripts/intro.txt", inside an allowed folder. Drive letters, streams and wildcards are not accepted.');
  if (DECEPTIVE.test(path)) throw new ToolRefusal('That name contains hidden characters.');
  const segments = path.replaceAll('\\', '/').split('/');
  for (const segment of segments) {
    if (segment === '') throw new ToolRefusal('Paths must not start or end with a slash or contain two in a row.');
    if (/^\.+$/.test(segment)) throw new ToolRefusal('Paths must not contain "." or "..".');
    if (/[. ]$/.test(segment)) throw new ToolRefusal('Names must not end with a dot or a space.');
    if (RESERVED.test(segment)) throw new ToolRefusal(`"${segment}" is a reserved name.`);
    if (isProtectedName(segment)) throw new ToolRefusal('That file or folder is protected. Agents never get access to it.');
  }
  return segments;
}

/** True when `path` is `root` or below it. Both must be real absolute paths. */
export function isInside(path: string, root: string, separator: string): boolean {
  const fold = (value: string) => value.normalize('NFC').toLowerCase();
  const inner = fold(path);
  const outer = fold(root).replace(/[\\/]+$/, '');
  return inner === outer || inner.startsWith(outer + separator);
}

export const TEXT_EXTENSIONS = ['.txt', '.md', '.srt', '.vtt', '.json', '.csv', '.tsv'] as const;
