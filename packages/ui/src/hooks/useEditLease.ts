import { useCallback, useEffect, useRef, useState } from 'react';
import { isApiError } from '../api/client';
import { useApi } from '../session';

/** One id per app session, so two windows of the same user are distinct lease holders. */
const SESSION_ID = globalThis.crypto.randomUUID();

// Lease calls for a project run strictly in order, so a release from an unmounted view can never land after a
// newer acquire (re-acquiring with the same session rotates the token).
const queues = new Map<string, Promise<unknown>>();
function serial<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
  const next = (queues.get(projectId) ?? Promise.resolve()).then(fn, fn);
  queues.set(projectId, next.catch(() => undefined));
  return next;
}

export type LeaseState =
  | { status: 'acquiring' }
  | { status: 'held'; token: string; expiresAt: string }
  | { status: 'readOnly'; holderDisplayName: string; expiresAt: string | null }
  | { status: 'unavailable'; message: string }
  | { status: 'viewOnly' };

/**
 * Holds the project edit lease while the project is open: acquires on mount, heartbeats, and releases on close.
 * When another session holds it, the project is shown read-only and acquisition is retried after expiry.
 */
export function useEditLease(projectId: string, enabled: boolean): { lease: LeaseState; retry: () => void } {
  const api = useApi();
  const [lease, setLease] = useState<LeaseState>({ status: 'acquiring' });
  const [attempt, setAttempt] = useState(0);
  const tokenRef = useRef<string | null>(null);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLease({ status: 'viewOnly' });
      return;
    }
    let cancelled = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    setLease({ status: 'acquiring' });
    serial(projectId, () => api.acquireLease(projectId, SESSION_ID))
      .then((acquired) => {
        if (cancelled) {
          void serial(projectId, () => api.releaseLease(projectId, acquired.leaseToken)).catch(() => undefined);
          return;
        }
        tokenRef.current = acquired.leaseToken;
        setLease({ status: 'held', token: acquired.leaseToken, expiresAt: acquired.expiresAt });
        heartbeat = setInterval(() => {
          api
            .heartbeatLease(projectId, acquired.leaseToken)
            .then((r) => !cancelled && setLease({ status: 'held', token: acquired.leaseToken, expiresAt: r.expiresAt }))
            .catch((err: unknown) => {
              if (cancelled) return;
              if (isApiError(err, 'NETWORK_ERROR')) return;
              clearInterval(heartbeat);
              tokenRef.current = null;
              setLease({ status: 'unavailable', message: 'Your edit session ended. Reopen editing to continue.' });
            });
        }, acquired.heartbeatIntervalMs);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (isApiError(err, 'LEASE_HELD_BY_OTHER')) {
          const d = (err.details ?? {}) as { holderDisplayName?: string; expiresAt?: string };
          setLease({ status: 'readOnly', holderDisplayName: d.holderDisplayName ?? 'Another session', expiresAt: d.expiresAt ?? null });
          const wait = d.expiresAt ? Math.max(5_000, new Date(d.expiresAt).getTime() - Date.now() + 1_000) : 30_000;
          retryTimer = setTimeout(() => setAttempt((n) => n + 1), Math.min(wait, 120_000));
        } else {
          setLease({ status: 'unavailable', message: err instanceof Error ? err.message : 'Could not start editing.' });
        }
      });

    return () => {
      cancelled = true;
      clearInterval(heartbeat);
      clearTimeout(retryTimer);
      const token = tokenRef.current;
      tokenRef.current = null;
      if (token) void serial(projectId, () => api.releaseLease(projectId, token)).catch(() => undefined);
    };
  }, [api, projectId, enabled, attempt]);

  return { lease, retry };
}
