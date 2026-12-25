import type { TimelineEditAction } from '@acp/contracts';
import type { LocalEditProposalView } from '../platform';
import { useCallback, useRef, useState } from 'react';
import { useSession } from '../session';

export type EditRange = {
  playheadSeconds: number;
  selectionStartSeconds?: number;
  selectionEndSeconds?: number;
  selectedClipId?: string | null;
} | null;

export interface AgentRuntimeState {
  status:
    | 'idle'
    | 'preparing'
    | 'waiting-for-model'
    | 'receiving-response'
    | 'proposing'
    | 'awaiting-approval'
    | 'executing'
    | 'validating'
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
  executeAction: (action: TimelineEditAction) => Promise<void>;
}

export interface UseAgentRuntimeOptions {
  projectId: string;
  refresh: () => Promise<void>;
}

const WORKING_STATUSES: AgentRuntimeState['status'][] = [
  'preparing',
  'waiting-for-model',
  'receiving-response',
  'executing',
  'validating',
];

export function useAgentRuntime({ projectId, refresh }: UseAgentRuntimeOptions) {
  const { platform } = useSession();

  const [state, setState] = useState<AgentRuntimeState>({
    status: 'idle',
    proposal: null,
    error: null,
    isMock: false,
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeProposalIdRef = useRef<string | null>(null);
  const contentRevisionRef = useRef<number | null>(null);

  const set = useCallback((partial: Partial<AgentRuntimeState>) => {
    setState((prev) => ({ ...prev, ...partial }));
  }, []);

  const abortInFlight = useCallback(() => {
    const controller = abortControllerRef.current;
    if (controller) controller.abort();
    abortControllerRef.current = null;
    activeProposalIdRef.current = null;
    contentRevisionRef.current = null;
  }, []);

  const cancel = useCallback(async () => {
    abortInFlight();
    set({ status: 'cancelled', proposal: null, error: null, isMock: false });
  }, [set, abortInFlight]);

  const propose = useCallback(
    async (instruction: string, range?: EditRange) => {
      if (!platform.runLocalEditAgent) {
        set({ status: 'failed', error: 'Local edit agent is not available in this environment.' });
        return;
      }

      // Abort any proposal already in flight before starting a new one.
      abortInFlight();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      set({ status: 'preparing', error: null });

      try {
        set({ status: 'waiting-for-model' });

        // Snapshot the project revision so we can reject stale proposals later.
        if (platform.getLocalProjectContent) {
          const content = await platform.getLocalProjectContent(projectId);
          if (controller.signal.aborted) {
            set({ status: 'cancelled' });
            return;
          }
          contentRevisionRef.current = content.revision;
        }

        set({ status: 'receiving-response' });

        const proposal = await platform.runLocalEditAgent(projectId, instruction, range);

        if (controller.signal.aborted) {
          set({ status: 'cancelled' });
          return;
        }

        activeProposalIdRef.current = proposal.id;
        set({ status: 'proposing', proposal, isMock: proposal.isMock, error: null });
      } catch (err) {
        if (controller.signal.aborted) {
          set({ status: 'cancelled' });
          return;
        }
        activeProposalIdRef.current = null;
        contentRevisionRef.current = null;
        set({
          status: 'failed',
          error: err instanceof Error ? err.message : 'Failed to generate edit proposal.',
        });
      }
    },
    [platform, projectId, set, abortInFlight],
  );

  const executeAction = useCallback(
    async (action: TimelineEditAction) => {
      switch (action.type) {
        case 'AddClip': {
          if (!platform.addLocalClip) throw new Error('addLocalClip is not available');
          await platform.addLocalClip(projectId, {
            assetId: action.assetId,
            trackKind: action.trackKind,
            start: action.start ?? { numerator: 0, denominator: 1 },
          });
          break;
        }
        case 'InsertClipSegment': {
          if (!platform.addLocalClip) throw new Error('addLocalClip is not available');
          await platform.addLocalClip(projectId, {
            assetId: action.assetId,
            trackKind: action.trackKind,
            start: action.start,
          });
          break;
        }
        case 'TrimClip': {
          if (!platform.trimLocalClip) throw new Error('trimLocalClip is not available');
          await platform.trimLocalClip(projectId, {
            clipId: action.clipId,
            duration: action.duration,
            inPoint: action.inPoint,
            outPoint: action.outPoint,
          });
          break;
        }
        case 'MoveClip': {
          if (!platform.moveLocalClip) throw new Error('moveLocalClip is not available');
          await platform.moveLocalClip(projectId, { clipId: action.clipId, start: action.start });
          break;
        }
        case 'SplitClip': {
          if (!platform.splitLocalClip) throw new Error('splitLocalClip is not available');
          await platform.splitLocalClip(projectId, { clipId: action.clipId, at: action.at });
          break;
        }
        case 'RemoveClip': {
          if (!platform.removeLocalClip) throw new Error('removeLocalClip is not available');
          await platform.removeLocalClip(projectId, { clipId: action.clipId });
          break;
        }
        case 'ReorderClips':
          // Not directly supported by the local platform; skip individual reorder proposals.
          break;
        default: {
          throw new Error(`Unsupported edit action: ${String((action as { type: string }).type)}`);
        }
      }
    },
    [platform, projectId],
  );

  const approve = useCallback(async () => {
    const proposal = state.proposal;
    if (!proposal) return;

    // Reject stale proposals: if the project changed while approval was pending, refuse to apply.
    if (platform.getLocalProjectContent && contentRevisionRef.current != null) {
      const current = await platform.getLocalProjectContent(projectId);
      if (current.revision !== contentRevisionRef.current) {
        set({
          status: 'failed',
          proposal: null,
          isMock: false,
          error: 'Project changed while the proposal was pending. Request a new proposal.',
        });
        activeProposalIdRef.current = null;
        contentRevisionRef.current = null;
        return;
      }
    }

    set({ status: 'awaiting-approval' });
    set({ status: 'executing' });

    try {
      for (const action of proposal.actions) {
        await executeAction(action);
        await refresh();
      }

      set({ status: 'validating' });
      if (platform.getLocalProjectContent) {
        await platform.getLocalProjectContent(projectId);
      }
      set({ status: 'completed', proposal: null, isMock: false });
      activeProposalIdRef.current = null;
      contentRevisionRef.current = null;
    } catch (err) {
      set({ status: 'failed', error: err instanceof Error ? err.message : 'Failed to apply edit proposal.' });
    }
  }, [state.proposal, platform, projectId, refresh, executeAction, set, contentRevisionRef]);

  const deny = useCallback(async () => {
    cancel();
    set({ status: 'idle', proposal: null, error: null, isMock: false });
  }, [set, cancel]);

  const actions: AgentRuntimeActions = { propose, approve, deny, cancel, executeAction };

  return { state, actions };
}

export { WORKING_STATUSES };
