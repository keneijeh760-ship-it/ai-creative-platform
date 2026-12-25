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
};

const addClipResult = { content: contentView, clipId: 'c-1', revision: 1 };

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
    addLocalClip: vi.fn().mockResolvedValue(addClipResult),
    trimLocalClip: vi.fn().mockResolvedValue(contentView),
    moveLocalClip: vi.fn().mockResolvedValue(contentView),
    splitLocalClip: vi.fn().mockResolvedValue(contentView),
    removeLocalClip: vi.fn().mockResolvedValue(contentView),
    ...overrides,
  } as unknown as PlatformAdapter;
}

function renderHook(platform: PlatformAdapter, projectId = 'p-1') {
  let captured: { state: AgentRuntimeState; actions: AgentRuntimeActions } | null = null;
  const refresh = vi.fn().mockResolvedValue(undefined);
  const queryClient = new QueryClient();

  function Harness() {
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
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <SessionProvider platform={platform}>
          <Harness />
        </SessionProvider>
      </QueryClientProvider>
    );
  });

  return {
    refresh,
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

  it('approve applies each action and calls refresh', async () => {
    const addLocalClip = vi.fn().mockResolvedValue(addClipResult);
    const platform = makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal), addLocalClip });
    const { getRuntime, refresh } = renderHook(platform);

    await act(async () => {
      await getRuntime().actions.propose('add a clip');
    });
    await act(async () => {
      await getRuntime().actions.approve();
    });

    expect(addLocalClip).toHaveBeenCalledWith('p-1', {
      assetId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      trackKind: 'VIDEO',
      start: { numerator: 0, denominator: 1 },
    });
    expect(refresh).toHaveBeenCalled();
    expect(getRuntime().state.status).toBe('completed');
    expect(getRuntime().state.proposal).toBeNull();
    expect(getRuntime().state.isMock).toBe(false);
  });

  it('deny clears the proposal without executing actions', async () => {
    const addLocalClip = vi.fn();
    const platform = makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal), addLocalClip });
    const { getRuntime } = renderHook(platform);

    await act(async () => {
      await getRuntime().actions.propose('add a clip');
    });
    expect(getRuntime().state.proposal).not.toBeNull();

    await act(async () => {
      await getRuntime().actions.deny();
    });

    expect(addLocalClip).not.toHaveBeenCalled();
    expect(getRuntime().state.proposal).toBeNull();
    expect(getRuntime().state.status).toBe('idle');
    expect(getRuntime().state.error).toBeNull();
  });

  it('cancel aborts an in-flight proposal', async () => {
    let resolvePropose: (v: LocalEditProposalView) => void = () => {};
    const runLocalEditAgent = vi.fn().mockImplementation(() => new Promise((resolve) => { resolvePropose = resolve; }));
    const platform = makePlatform({ runLocalEditAgent });
    const { getRuntime } = renderHook(platform);

    void getRuntime().actions.propose('add a clip');
    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      await getRuntime().actions.cancel();
    });

    expect(getRuntime().state.status).toBe('cancelled');
    expect(getRuntime().state.proposal).toBeNull();
    expect(runLocalEditAgent).toHaveBeenCalled();

    // Resolving the in-flight proposal after cancel must not revive state.
    await act(async () => {
      resolvePropose(mockProposal);
    });
    expect(getRuntime().state.status).toBe('cancelled');
    expect(getRuntime().state.proposal).toBeNull();
  });

  it('rejects stale proposals when the project changed while approval was pending', async () => {
    const getLocalProjectContent = vi.fn()
      .mockResolvedValueOnce({ ...contentView, revision: 1 })
      .mockResolvedValueOnce({ ...contentView, revision: 2 });
    const platform = makePlatform({ runLocalEditAgent: vi.fn().mockResolvedValue(mockProposal), getLocalProjectContent });
    const { getRuntime } = renderHook(platform);

    await act(async () => {
      await getRuntime().actions.propose('add a clip');
    });
    expect(getRuntime().state.status).toBe('proposing');

    await act(async () => {
      await getRuntime().actions.approve();
    });

    expect(getRuntime().state.status).toBe('failed');
    expect(getRuntime().state.error).toContain('changed while the proposal was pending');
    expect(getRuntime().state.proposal).toBeNull();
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
