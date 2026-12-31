import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PostPlatform } from '@acp/ui';

const PAGE = (text: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>ClipAide</title><body style="font:16px system-ui;margin:15vh auto;max-width:28rem;text-align:center"><p>${text}</p></body></html>`;

/** TikTok asks for the letters and digits of a hex number where the others follow the standard. */
export const challengeOf = (verifier: string, platform: PostPlatform) => createHash('sha256').update(verifier).digest(platform === 'tiktok' ? 'hex' : 'base64url');

/**
 * Opens the page of the platform in the user's own browser and waits for the answer at an address that only this computer
 * can reach. The answer counts only with the secret word that was made for this one sign-in.
 */
export async function signIn(
  platform: PostPlatform,
  open: (request: { port: number; state: string; challenge: string }) => Promise<void>,
  signal: AbortSignal,
): Promise<{ code: string; verifier: string; port: number }> {
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const server = createServer();
  try {
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const answer = new Promise<string>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('The sign-in was not finished.')), { once: true });
      server.on('request', (request, response) => {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        const reply = (status: number, text: string) => response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close' }).end(PAGE(text));
        const given = Buffer.from(url.searchParams.get('state') ?? '');
        if (request.method !== 'GET' || url.pathname !== '/callback/' || given.length !== state.length || !timingSafeEqual(given, Buffer.from(state))) return reply(404, 'This page does not exist.');
        const code = url.searchParams.get('code');
        reply(200, code ? 'You are signed in. Close this page and go back to ClipAide.' : 'The account was not connected. Close this page and go back to ClipAide.');
        if (code) resolve(code);
        else reject(new Error('The account was not connected, because the permission was not given.'));
      });
    });
    // It can fail while the page is still being opened.
    answer.catch(() => undefined);
    signal.throwIfAborted();
    await open({ port, state, challenge: challengeOf(verifier, platform) });
    return { code: await answer, verifier, port };
  } finally {
    server.close();
    server.closeIdleConnections();
  }
}
