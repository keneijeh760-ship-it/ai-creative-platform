import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from '../src/api/client';
import type { PlatformAdapter } from '../src/platform';

function platform(initialRefresh: string | null) {
  let stored = initialRefresh;
  const p: PlatformAdapter = {
    kind: 'web',
    apiBaseUrl: 'http://api.test',
    appVersion: 'test',
    persistsSession: true,
    getRefreshToken: async () => stored,
    setRefreshToken: async (t) => void (stored = t),
    clearRefreshToken: async () => void (stored = null),
    saveFile: async () => ({ saved: false, path: null }),
  };
  return { p, stored: () => stored };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const tokens = (n: number) => ({
  accessToken: `access-${n}`,
  accessTokenExpiresAt: new Date().toISOString(),
  refreshToken: `refresh-token-number-${n}-xxxxxxxx`,
  refreshTokenExpiresAt: new Date().toISOString(),
  user: { id: 'u', email: 'a@b.test', displayName: 'A', emailVerified: true, workspaceMode: 'SIMPLE' as const, autoApproveCreditLimit: 0, createdAt: '' },
});

afterEach(() => vi.unstubAllGlobals());

describe('ApiClient', () => {
  it('refreshes once for concurrent 401s and retries each request with the new token', async () => {
    const { p, stored } = platform('refresh-token-number-0-xxxxxxxx');
    const client = new ApiClient(p);
    let refreshCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL, init: RequestInit) => {
        if (url.pathname === '/v1/auth/refresh') {
          refreshCalls++;
          return json(200, tokens(1));
        }
        const auth = (init.headers as Record<string, string>).Authorization;
        return auth === 'Bearer access-1' ? json(200, []) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'expired' } });
      }),
    );
    await client.adoptTokens({ ...tokens(0), refreshToken: 'refresh-token-number-0-xxxxxxxx' });
    const results = await Promise.all([client.listProjects(), client.listProjects(), client.organizations()]);
    expect(results).toEqual([[], [], []]);
    expect(refreshCalls).toBe(1);
    expect(stored()).toBe('refresh-token-number-1-xxxxxxxx');
  });

  it('ends the session when the refresh token is rejected', async () => {
    const { p, stored } = platform('refresh-token-number-0-xxxxxxxx');
    const client = new ApiClient(p);
    const ended = vi.fn();
    client.onSessionEnded(ended);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) =>
        url.pathname === '/v1/auth/refresh'
          ? json(401, { error: { code: 'TOKEN_REUSED', message: 'revoked' } })
          : json(401, { error: { code: 'UNAUTHENTICATED', message: 'expired' } }),
      ),
    );
    await client.adoptTokens(tokens(0));
    await expect(client.listProjects()).rejects.toBeInstanceOf(ApiError);
    expect(ended).toHaveBeenCalledOnce();
    expect(stored()).toBeNull();
  });

  it('surfaces structured API errors and network failures distinctly', async () => {
    const { p } = platform(null);
    const client = new ApiClient(p);
    await client.adoptTokens(tokens(0));
    vi.stubGlobal('fetch', vi.fn(async () => json(409, { error: { code: 'REVISION_CONFLICT', message: 'stale', requestId: 'r1' } })));
    await expect(client.operations('p')).rejects.toMatchObject({ status: 409, code: 'REVISION_CONFLICT', requestId: 'r1' });
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    await expect(client.operations('p')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
  });
});
