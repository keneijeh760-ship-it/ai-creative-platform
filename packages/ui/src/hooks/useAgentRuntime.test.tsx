import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { AgentRuntimeActions, AgentRuntimeState } from './useAgentRuntime';
import { useAgentRuntime } from './useAgentRuntime';
import type { LocalEditProposalView, LocalProjectContentView, PlatformAdapter } from '../platform';
import type { CompositionView } from '@acp/contracts';
import { SessionProvider } from '../session';

// Minimal DOM shim so React 19 createRoot/act can run in Node without jsdom.
const g = globalThis as unknown as Record<string, unknown>;
g['IS_REACT_ACT_ENVIRONMENT'] = true;
g['window'] = g['window'] ?? {};
const win = g['window'] as Record<string, unknown>;
g['document'] = {
  documentElement: {},
  body: {},
  activeElement: null,
  createElement: () => ({ addEventListener: () => undefined, removeEventListener: () => undefined }),
};
win['document'] = g['document'];
Object.assign(win, {
  event: undefined,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  dispatchEvent: () => true,
});
win['HTMLIFrameElement'] = class {};
if (typeof g['MessageChannel'] === 'undefined') {
  g['MessageChannel'] = class {
    port1 = { postMessage: () => undefined, start: () => undefined, addEventListener: () => undefined };
    port2 = { postMessage: () => undefined, start: () => undefined, addEventListener: () => undefined };
  };
}

const composition: CompositionView = {
  id: 'comp-1',
  name: 'Main',
  frameRate: { numerator: 30, denominator: 1 },
  width: 1920,
  height: 1080,
  tracks: [],
};

const contentView: LocalProjectContentView = {
  schemaVersion: 1,
  projectId: 'p-1',
  revision: 1,
  composition,
  assets: [],
  linkGroups: [],
};

const mockProposal: LocalEditProposalView = {
  id: 'prop-1',
  agentRunId: 'run-1',
  isMock: true,
  provider: 'local-device',
  modelKey: 'local-deterministic-mock',
  directorMode: 'mock',
  fallbackReason: null,
  inspectCalls: 0,
  inspectedFrames: 0,
  egressBytes: 0,
  instruction: 'add a clip',
  rationaleSummary: 'Add a clip to the timeline',
  toolTrace: [{ tool: 'get_project_map', detail: '1 assets' }],
  actions: [
    { type: 'AddClip', assetId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', trackKind: 'VIDEO', start: { numerator: 0, denominator: 1 } },
  ],
  createdAt: new Date().toISOString(),
  previewUrl: null,
};

function makePlatform(overrides: Partial<PlatformAdapter> = {}): PlatformAdapter {
  return {
    kind: 'desktop',
    apiBaseUrl: 'http://localhost',
    appVersion: '0.0.0',
    persistsSession: false,
    getRefreshToken: vi.fn().mockResolvedValue(null),
    setRefreshToken: vi.fn().mockResolvedValue(undefined),
    clearRefreshToken: vi.fn().mockResolvedValue(undefined),
    saveFile: vi.fn().mockResolvedValue({ saved: false, path: null }),
    getLocalProjectContent: vi.fn().mockResolvedValue(contentView),
    applyLocalEditBatch: vi.fn().mockResolvedValue({ ...contentView, revision: 2 }),
    cancelLocalEditAgent: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as PlatformAdapter;
}

function renderHook(platform: PlatformAdapter, projectId = 'p-1') {
  let captured: { state: AgentRuntimeState; actions: AgentRuntimeActions } | null = null;
  const refresh = vi.fn().mockResolvedValue(undefined);
  const queryClient = new QueryClient();

  function Harness({ projectId }: { projectId: string }) {
    captured = useAgentRuntime({ projectId, refresh });
    return null;
  }

  const container = {
    nodeType: 1,
    tagName: 'DIV',
    ownerDocument: null,
    appendChild: () => undefined,
    removeChild: () => undefined,
    firstChild: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  } as unknown as Parameters<typeof createRoot>[0];
  const root = createRoot(container);
  const show = (id: string) =>
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <SessionProvider platform={platform}>
            <Harness projectId={id} />
          </SessionProvider>
        </QueryClientProvider>,
      );
    });
  show(projectId);

  return {
    refresh,
    show,
    unmount: () => act(() => root.unmount()),
    getRuntime: () => captured!,
  };
}

describe('useAgentRuntime', () => {
  it('calls runLocalEditAgent and progresses through statuses to proposing', async () => {
    const runLocalEditAgent = vi.fn().mockResolvedValue(mockProposal);
    const platform = makePlatform({ runLocalEditAgent });
    const { getRuntime } = renderHook(platform);

    expect(getRuntime().state.status).toBe('idle');
    expect(getRuntime().state.proposal).toBeNull();

    await act(async () => {
      await getRuntime().actions.propose('add a clip');
    });

    expect(runLocalEditAgent).toHaveBeenCalledWith('p-1', 'add a clip', undefined);
    expect(getRuntime().state.status).toBe('proposing');
    expect(getRuntime().state.proposal).toBe(mockProposal);
    expect(getRuntime().state.isMock).toBe(true);
    expect(getRuntime().state.error).toBeNull();
  });

  it('applies the whole proposal in one batch against the revision it was planned for', async () => {
    const platform = makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal) });
    const { getRuntime, refresh } = renderHook(platform);
    await act(() => getRuntime().actions.propose('add a clip'));
    await act(async () => {
      // A double click must not apply the edit twice.
      await Promise.all([getRuntime().actions.approve(), getRuntime().actions.approve()]);
    });
    expect(platform.applyLocalEditBatch).toHaveBeenCalledTimes(1);
    expect(platform.applyLocalEditBatch).toHaveBeenCalledWith('p-1', { baseRevision: 1, actions: mockProposal.actions });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(getRuntime().state).toEqual({ status: 'completed', proposal: null, error: null, isMock: false });
    await act(() => getRuntime().actions.approve());
    expect(platform.applyLocalEditBatch).toHaveBeenCalledTimes(1);
  });

  it('reports a saved edit as completed even when reloading fails', async () => {
    const { getRuntime, refresh } = renderHook(makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal) }));
    refresh.mockRejectedValue(new Error('reload failed'));
    await act(() => getRuntime().actions.propose('add a clip'));
    await act(() => getRuntime().actions.approve());
    expect(getRuntime().state.status).toBe('completed');
  });

  it('deny clears the proposal without applying it', async () => {
    const platform = makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal) });
    const { getRuntime } = renderHook(platform);
    await act(() => getRuntime().actions.propose('add a clip'));
    await act(() => getRuntime().actions.deny());
    await act(() => getRuntime().actions.approve());
    expect(platform.applyLocalEditBatch).not.toHaveBeenCalled();
    expect(getRuntime().state).toEqual({ status: 'idle', proposal: null, error: null, isMock: false });
  });

  it('drops the request of a project that was left, and stops it on unmount', async () => {
    const answers: ((proposal: LocalEditProposalView) => void)[] = [];
    const runLocalEditAgent = vi.fn(() => new Promise<LocalEditProposalView>((resolve) => answers.push(resolve)));
    const platform = makePlatform({ runLocalEditAgent });
    const { getRuntime, show, unmount } = renderHook(platform);
    await act(async () => void getRuntime().actions.propose('add a clip'));
    show('p-2');
    expect(platform.cancelLocalEditAgent).toHaveBeenCalledWith('p-1');
    await act(async () => answers[0]!(mockProposal));
    expect(getRuntime().state.status).toBe('idle');
    await act(async () => void getRuntime().actions.propose('again'));
    expect(getRuntime().state.status).toBe('waiting-for-model');
    unmount();
    expect(platform.cancelLocalEditAgent).toHaveBeenLastCalledWith('p-2');
  });

  it('cancel aborts an in-flight proposal', async () => {
    let resolvePropose: (v: LocalEditProposalView) => void = () => {};
    const runLocalEditAgent = vi.fn().mockImplementation(() => new Promise((resolve) => { resolvePropose = resolve; }));
    const platform = makePlatform({ runLocalEditAgent });
    const { getRuntime } = renderHook(platform);

    await act(async () => void getRuntime().actions.propose('add a clip'));
    expect(runLocalEditAgent).toHaveBeenCalled();

    await act(async () => {
      await getRuntime().actions.cancel();
    });

    expect(getRuntime().state.status).toBe('cancelled');
    expect(getRuntime().state.proposal).toBeNull();
    expect(platform.cancelLocalEditAgent).toHaveBeenCalledWith('p-1');

    // Resolving the in-flight proposal after cancel must not revive state.
    await act(async () => {
      resolvePropose(mockProposal);
    });
    expect(getRuntime().state.status).toBe('cancelled');
    expect(getRuntime().state.proposal).toBeNull();
  });

  it('drops a stale proposal, says why, and loads the current timeline', async () => {
    const applyLocalEditBatch = vi.fn().mockRejectedValue(new Error('The timeline changed after this edit was prepared.'));
    const platform = makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal), applyLocalEditBatch });
    const { getRuntime, refresh } = renderHook(platform);
    await act(() => getRuntime().actions.propose('add a clip'));
    await act(() => getRuntime().actions.approve());
    expect(getRuntime().state).toEqual({
      status: 'failed',
      proposal: null,
      error: 'The timeline changed after this edit was prepared.',
      isMock: false,
    });
    expect(refresh).toHaveBeenCalled();
  });

  it('sets failed status when runLocalEditAgent throws', async () => {
    const runLocalEditAgent = vi.fn().mockRejectedValue(new Error('model gateway down'));
    const platform = makePlatform({ runLocalEditAgent });
    const { getRuntime } = renderHook(platform);

    await act(async () => {
      await getRuntime().actions.propose('add a clip');
    });

    expect(getRuntime().state.status).toBe('failed');
    expect(getRuntime().state.error).toBe('model gateway down');
    expect(getRuntime().state.proposal).toBeNull();
  });
});
