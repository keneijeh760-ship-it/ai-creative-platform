import { useCallback, useEffect, useState } from 'react';
import { describeError } from '../errors';
import { useSession } from '../session';
import type { AgentApi, AgentOverview } from './types';

export interface AgentsState {
  api: AgentApi | null;
  overview: AgentOverview | null;
  error: string | null;
  clearError(): void;
  /** Runs one call and shows its error in the panel. Resolves to false when it failed. */
  run(work: (api: AgentApi) => Promise<void>): Promise<boolean>;
}

/** Null `api` on hosts without agents, such as a browser. */
export function useAgents(): AgentsState {
  const { platform } = useSession();
  const api = platform.agents ?? null;
  const [overview, setOverview] = useState<AgentOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!api) return;
    let live = true;
    let pushed = false;
    const stop = api.onChange((next) => {
      pushed = true;
      setOverview(next);
    });
    api.get().then(
      (next) => live && !pushed && setOverview(next),
      (failure: unknown) => live && setError(describeError(failure)),
    );
    return () => {
      live = false;
      stop();
    };
  }, [api]);

  const run = useCallback(
    async (work: (api: AgentApi) => Promise<void>) => {
      if (!api) return false;
      setError(null);
      try {
        await work(api);
        setOverview(await api.get());
        return true;
      } catch (failure) {
        setError(describeError(failure));
        return false;
      }
    },
    [api],
  );
  const clearError = useCallback(() => setError(null), []);
  return { api, overview, error, clearError, run };
}
