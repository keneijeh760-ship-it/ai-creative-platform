import type { CommandPayloadInput, CommandResult, CommandType, ConfirmationDetails } from '@acp/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { ApiError, isApiError } from '../api/client';
import { queryKeys } from '../queryKeys';
import { useApi } from '../session';

export interface PendingConfirmation {
  type: CommandType;
  details: ConfirmationDetails;
  confirm(): Promise<void>;
  dismiss(): void;
}

export interface ProjectCommands {
  run<T extends CommandType, R = unknown>(type: T, payload: CommandPayloadInput<T>): Promise<CommandResult<R> | null>;
  busy: CommandType | null;
  error: ApiError | null;
  clearError(): void;
  pendingConfirmation: PendingConfirmation | null;
}

/**
 * Sends commands through the project command bus with the current revision and lease token.
 * Commands the server marks as needing confirmation are parked in `pendingConfirmation` and re-sent with
 * `confirmed: true` and the same idempotency key once the user agrees.
 */
export function useProjectCommands(projectId: string, revision: number, leaseToken: string | null): ProjectCommands {
  const api = useApi();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<CommandType | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [pendingConfirmation, setPending] = useState<PendingConfirmation | null>(null);
  const revisionRef = useRef(revision);
  revisionRef.current = revision;

  const send = useCallback(
    async <R>(type: CommandType, payload: unknown, idempotencyKey: string, confirmed: boolean): Promise<CommandResult<R> | null> => {
      setBusy(type);
      setError(null);
      try {
        const result = await api.command<R>(projectId, {
          type,
          version: 1,
          idempotencyKey,
          expectedRevision: revisionRef.current,
          leaseToken,
          confirmed,
          payload,
        });
        revisionRef.current = result.revision;
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.operations(projectId) }),
          queryClient.invalidateQueries({ queryKey: queryKeys.billing }),
          queryClient.invalidateQueries({ queryKey: queryKeys.projects }),
        ]);
        return result;
      } catch (err) {
        if (isApiError(err, 'CONFIRMATION_REQUIRED')) {
          // Settles once the user decides, so callers can await the confirmed outcome like any other result.
          return new Promise<CommandResult<R> | null>((resolve) => {
            setPending({
              type,
              details: err.details as ConfirmationDetails,
              confirm: async () => {
                setPending(null);
                resolve(await send<R>(type, payload, idempotencyKey, true));
              },
              dismiss: () => {
                setPending(null);
                resolve(null);
              },
            });
          });
        }
        if (isApiError(err, 'REVISION_CONFLICT')) {
          await queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
        }
        setError(err instanceof ApiError ? err : new ApiError(0, 'INTERNAL', 'Something went wrong'));
        return null;
      } finally {
        setBusy(null);
      }
    },
    [api, projectId, leaseToken, queryClient],
  );

  const run = useCallback(
    <T extends CommandType, R = unknown>(type: T, payload: CommandPayloadInput<T>) =>
      send<R>(type, payload, globalThis.crypto.randomUUID(), false),
    [send],
  );

  return { run, busy, error, clearError: () => setError(null), pendingConfirmation };
}
