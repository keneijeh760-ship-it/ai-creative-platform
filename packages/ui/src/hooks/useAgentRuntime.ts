import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { describeError } from '../errors';
import type { LocalEditProposalView } from '../platform';
import { useSession } from '../session';

export type EditRange = {
  playheadSeconds: number;
  selectionStartSeconds?: number;
  selectionEndSeconds?: number;
  selectedClipId?: string | null;
} | null;

export interface AgentRuntimeState {
  /** `proposing` means a proposal is waiting for approval; `executing` means it is being applied. */
  status:
    | 'idle'
    | 'preparing'
    | 'waiting-for-model'
    | 'proposing'
    | 'executing'
    | 'completed'
    | 'failed'
    | 'cancelled';
  proposal: LocalEditProposalView | null;
  error: string | null;
  isMock: boolean;
}

export interface AgentRuntimeActions {
  propose: (instruction: string, range?: EditRange) => Promise<void>;
  approve: () => Promise<void>;
  deny: () => Promise<void>;
  cancel: () => Promise<void>;
}

export interface UseAgentRuntimeOptions {
  projectId: string;
  refresh: () => Promise<void>;
}

export const WORKING_STATUSES: AgentRuntimeState['status'][] = [
  'preparing',
  'waiting-for-model',
  'executing',
];

const IDLE: AgentRuntimeState = { status: 'idle', proposal: null, error: null, isMock: false };

export function useAgentRuntime({ projectId, refresh }: UseAgentRuntimeOptions) {
  const { platform } = useSession();
  const [state, setState] = useState<AgentRuntimeState>(IDLE);

  // Each request gets a number. A result is used only while its number is current, so late answers are dropped.
  const run = useRef(0);
  const requesting = useRef(false);
  const applying = useRef(false);
  const pending = useRef<{ proposal: LocalEditProposalView; baseRevision: number } | null>(null);
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;

  const stopRequest = useCallback(() => {
    run.current += 1;
    pending.current = null;
    if (!requesting.current) return;
    requesting.current = false;
    platform.cancelLocalEditAgent?.(projectId).catch(() => undefined);
  }, [platform, projectId]);

  // Leaving the project, or the editor, ends its request.
  useEffect(
    () => () => {
      stopRequest();
      applying.current = false;
      setState(IDLE);
    },
    [stopRequest],
  );

  const propose = useCallback(
    async (instruction: string, range?: EditRange) => {
      if (applying.current) return;
      if (!platform.runLocalEditAgent || !platform.getLocalProjectContent) {
        setState({
          ...IDLE,
          status: 'failed',
          error: 'Local edit agent is not available in this environment.',
        });
        return;
      }
      stopRequest();
      const id = run.current;
      requesting.current = true;
      setState({ ...IDLE, status: 'preparing' });
      try {
        // Taken before planning starts: any edit made from here on makes the proposal stale.
        const { revision } = await platform.getLocalProjectContent(projectId);
        if (run.current !== id) return;
        setState({ ...IDLE, status: 'waiting-for-model' });
        const proposal = await platform.runLocalEditAgent(projectId, instruction, range);
        if (run.current !== id) return;
        requesting.current = false;
        pending.current = { proposal, baseRevision: revision };
        setState({ status: 'proposing', proposal, isMock: proposal.isMock, error: null });
      } catch (err) {
        if (run.current !== id) return;
        requesting.current = false;
        setState({ ...IDLE, status: 'failed', error: describeError(err) });
      }
    },
    [platform, projectId, stopRequest],
  );

  const approve = useCallback(async () => {
    const current = pending.current;
    if (!current || applying.current) return;
    const id = run.current;
    pending.current = null;
    if (!platform.applyLocalEditBatch) {
      setState({ ...IDLE, status: 'failed', error: 'Applying edits is not available in this environment.' });
      return;
    }
    applying.current = true;
    setState((before) => ({ ...before, status: 'executing' }));
    let error: string | null = null;
    try {
      await platform.applyLocalEditBatch(projectId, {
        baseRevision: current.baseRevision,
        actions: current.proposal.actions,
      });
    } catch (err) {
      error = describeError(err);
    }
    // The outcome is already decided on disk, so a failed reload must not be reported as a failed edit.
    await latestRefresh.current().catch(() => undefined);
    if (run.current !== id) return;
    applying.current = false;
    setState(error ? { ...IDLE, status: 'failed', error } : { ...IDLE, status: 'completed' });
  }, [platform, projectId]);

  const stopWith = useCallback(
    (status: 'cancelled' | 'idle') => {
      // An edit that is being saved can no longer be stopped; undo takes it back.
      if (applying.current) return;
      const active = requesting.current || pending.current !== null;
      stopRequest();
      if (active || status === 'idle') setState({ ...IDLE, status });
    },
    [stopRequest],
  );
  const cancel = useCallback(async () => stopWith('cancelled'), [stopWith]);
  const deny = useCallback(async () => stopWith('idle'), [stopWith]);

  const actions = useMemo<AgentRuntimeActions>(
    () => ({ propose, approve, deny, cancel }),
    [propose, approve, deny, cancel],
  );
  return { state, actions };
}
