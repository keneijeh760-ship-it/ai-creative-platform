import type { CompositionView } from '@acp/contracts';
import { useCallback, useEffect, useRef } from 'react';
import { type EditRange, useAgentRuntime } from '../hooks/useAgentRuntime';
import type { LocalMediaAsset, LocalProjectContentView } from '../platform';
import { assistantThreads, useThread } from './assistantThread';
import { describeAction } from './describeAction';

export interface AssistantRequest {
  text: string;
  range: EditRange;
  context: string[];
}

/** Joins the agent runtime to the conversation: each run fills in the reply it belongs to. */
export function useAssistant({
  projectId,
  content,
  assets,
  refresh,
}: {
  projectId: string;
  content: LocalProjectContentView | undefined;
  assets: LocalMediaAsset[];
  refresh: () => Promise<void>;
}) {
  const { state, actions } = useAgentRuntime({ projectId, refresh });
  const thread = useThread(projectId);
  const active = useRef<string | null>(null);
  const latest = useRef<{
    composition: CompositionView | undefined;
    revision: number;
    assets: LocalMediaAsset[];
  }>({
    composition: undefined,
    revision: 0,
    assets: [],
  });
  latest.current = { composition: content?.composition, revision: content?.revision ?? 0, assets };

  // A proposal from an earlier visit to this project cannot be applied any more.
  useEffect(() => assistantThreads.expire(projectId), [projectId]);

  useEffect(() => {
    const id = active.current;
    const { composition, revision, assets: files } = latest.current;
    if (!id) return;
    const update = (change: Parameters<typeof assistantThreads.update>[2]) =>
      assistantThreads.update(projectId, id, change);
    if (state.status === 'proposing' && state.proposal && composition) {
      const proposal = state.proposal;
      update({
        status: 'proposed',
        endedAt: Date.now(),
        proposal: {
          rationale: proposal.rationaleSummary,
          lines: proposal.actions.map((action) => describeAction(action, composition, files)),
          isMock: proposal.isMock,
          modelKey: proposal.modelKey,
          fallbackReason: proposal.fallbackReason,
          inspectedFrames: proposal.inspectedFrames,
          egressBytes: proposal.egressBytes,
          baseRevision: revision,
        },
      });
    } else if (state.status === 'executing') {
      update({ status: 'applying' });
    } else if (state.status === 'completed') {
      update({ status: 'applied', appliedRevision: revision });
      active.current = null;
    } else if (state.status === 'failed') {
      update({ status: 'failed', endedAt: Date.now(), error: state.error });
      active.current = null;
    } else if (state.status === 'cancelled') {
      update({ status: 'cancelled', endedAt: Date.now() });
      active.current = null;
    }
  }, [projectId, state]);

  const send = useCallback(
    ({ text, range, context }: AssistantRequest) => {
      active.current = assistantThreads.begin(projectId, text, context);
      void actions.propose(text, range);
    },
    [actions, projectId],
  );
  /** Words back instead of an edit. */
  const answer = useCallback(({ text, context }: AssistantRequest, words: string) => assistantThreads.answer(projectId, text, context, words), [projectId]);
  const reject = useCallback(() => {
    if (active.current) assistantThreads.update(projectId, active.current, { status: 'rejected' });
    active.current = null;
    void actions.deny();
  }, [actions, projectId]);
  const clear = useCallback(() => {
    if (active.current) void actions.cancel();
    active.current = null;
    assistantThreads.clear(projectId);
  }, [actions, projectId]);

  return {
    thread,
    working: thread.some(
      (entry) => entry.kind === 'reply' && (entry.status === 'working' || entry.status === 'applying'),
    ),
    send,
    answer,
    stop: actions.cancel,
    apply: actions.approve,
    reject,
    clear,
  };
}
