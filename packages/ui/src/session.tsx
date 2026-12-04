import type { AuthTokensResponse, MeResponse } from '@acp/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiClient } from './api/client';
import type { PlatformAdapter } from './platform';

type SessionState = { status: 'restoring' } | { status: 'signedOut'; notice: string | null } | { status: 'signedIn'; me: MeResponse };

interface SessionContextValue {
  api: ApiClient;
  platform: PlatformAdapter;
  state: SessionState;
  signIn(tokens: AuthTokensResponse): Promise<void>;
  signOut(): Promise<void>;
  setMe(me: MeResponse): void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ platform, children }: { platform: PlatformAdapter; children: ReactNode }) {
  const api = useMemo(() => new ApiClient(platform), [platform]);
  const queryClient = useQueryClient();
  const [state, setState] = useState<SessionState>({ status: 'restoring' });

  useEffect(() => {
    let active = true;
    api.onSessionEnded(() => {
      queryClient.clear();
      setState({ status: 'signedOut', notice: 'Your session ended. Sign in again to continue.' });
    });
    api
      .restoreSession()
      .then((me) => active && setState(me ? { status: 'signedIn', me } : { status: 'signedOut', notice: null }))
      .catch(() => active && setState({ status: 'signedOut', notice: 'Could not restore your session. Sign in to continue.' }));
    return () => {
      active = false;
    };
  }, [api, queryClient]);

  const signIn = useCallback(
    async (tokens: AuthTokensResponse) => {
      const me = await api.adoptTokens(tokens);
      setState({ status: 'signedIn', me });
    },
    [api],
  );

  const signOut = useCallback(async () => {
    await api.endSession();
    queryClient.clear();
    setState({ status: 'signedOut', notice: null });
  }, [api, queryClient]);

  const setMe = useCallback((me: MeResponse) => setState({ status: 'signedIn', me }), []);

  const value = useMemo(() => ({ api, platform, state, signIn, signOut, setMe }), [api, platform, state, signIn, signOut, setMe]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}

/** The signed-in user. Only call from screens rendered after sign-in. */
export function useMe(): MeResponse {
  const { state } = useSession();
  if (state.status !== 'signedIn') throw new Error('useMe called without a signed-in user');
  return state.me;
}

export function useApi(): ApiClient {
  return useSession().api;
}
