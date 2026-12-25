const encoder = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;
const toBytes = (value: string | Bytes): Bytes => (typeof value === 'string' ? encoder.encode(value) : value);

export const hex = (bytes: ArrayBuffer | Bytes): string => Buffer.from(bytes as ArrayBuffer).toString('hex');

export async function sha256(value: string | Bytes): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', toBytes(value)));
}

const hmacKey = (secret: string, hash: string, use: 'sign' | 'verify') => crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash }, false, [use]);

export async function hmac(secret: string, value: string | Bytes, hash = 'SHA-256'): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret, hash, 'sign'), toBytes(value)));
}

/** The comparison takes the same time wherever the first difference is. */
export async function hmacMatches(secret: string, value: string | Bytes, signatureHex: string, hash: string): Promise<boolean> {
  if (!/^(?:[0-9a-f]{2})+$/i.test(signatureHex)) return false;
  return crypto.subtle.verify('HMAC', await hmacKey(secret, hash, 'verify'), Buffer.from(signatureHex, 'hex'), toBytes(value));
}

export async function sameSecret(expected: string, given: string): Promise<boolean> {
  return hmacMatches(expected, 'compare', hex(await hmac(given || ' ', 'compare')), 'SHA-256');
}

export const randomToken = (bytes = 24): string => Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');

/** No I, L, O or U, so a key can be read aloud and typed. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/**
 * The key is worked out from the server secret and the licence id. So the database holds only a hash, and a repeated
 * webhook or a lost email leads to the same key instead of a second one.
 */
export async function licenceKey(secret: string, licenceId: string, version: number): Promise<string> {
  const bytes = (await hmac(secret, `licence:${licenceId}:${version}`)).slice(0, 20);
  let bits = '';
  for (const byte of bytes) bits += byte.toString(2).padStart(8, '0');
  const letters = bits.match(/.{5}/g)!.map((group) => ALPHABET[parseInt(group, 2)]).join('');
  return `CS-${letters.match(/.{4}/g)!.join('-')}`;
}

/** Null when it cannot be a key. */
export function normaliseKey(value: string): string | null {
  const plain = value.toUpperCase().replace(/[\s-]/g, '').replace(/^CS/, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return plain.length === 32 && [...plain].every((letter) => ALPHABET.includes(letter)) ? plain : null;
}

/** A key has 160 random bits, so a plain hash cannot be guessed back. */
export const hashKey = (normalised: string): Promise<string> => sha256(`licence-key:${normalised}`);

async function sealingKey(licence: string, callId: string, use: 'encrypt' | 'decrypt') {
  return crypto.subtle.importKey('raw', await hmac(licence, `reply:${callId}`), 'AES-GCM', false, [use]);
}

export async function seal(licence: string, callId: string, value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sealingKey(licence, callId, 'encrypt'), encoder.encode(value));
  return `${Buffer.from(iv).toString('base64')}.${Buffer.from(data).toString('base64')}`;
}

export async function unseal(licence: string, callId: string, sealed: string): Promise<string> {
  const [iv, data] = sealed.split('.').map((part) => new Uint8Array(Buffer.from(part, 'base64')));
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv! }, await sealingKey(licence, callId, 'decrypt'), data!));
}
