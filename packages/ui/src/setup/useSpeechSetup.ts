import { useCallback, useEffect, useState } from 'react';
import { describeError } from '../errors';
import { useSession } from '../session';
import type { SpeechSetupApi, SpeechStatus } from './types';

export interface SpeechSetupState {
  /** Null on hosts that cannot install the speech program, such as a browser. */
  api: SpeechSetupApi | null;
  /** Null until the first answer. */
  status: SpeechStatus | null;
  ready: boolean;
  error: string | null;
  run(work: (api: SpeechSetupApi) => Promise<void>): void;
}

/** Whether speech recognition can run on this computer, kept up to date during a download. */
export function useSpeechSetup(): SpeechSetupState {
  const { platform } = useSession();
  const api = platform.speech ?? null;
  const [status, setStatus] = useState<SpeechStatus | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!api) return;
    let live = true;
    let pushed = false;
    const stop = api.onChange((next) => {
      pushed = true;
      setStatus(next);
    });
    api.status().then(
      (next) => live && !pushed && setStatus(next),
      (reason: unknown) => live && setFailure(describeError(reason)),
    );
    return () => {
      live = false;
      stop();
    };
  }, [api]);

  const run = useCallback(
    (work: (api: SpeechSetupApi) => Promise<void>) => {
      if (!api) return;
      setFailure(null);
      work(api).catch((reason: unknown) => setFailure(describeError(reason)));
    },
    [api],
  );
  return { api, status, ready: status?.phase === 'ready', error: failure ?? status?.error ?? null, run };
}
