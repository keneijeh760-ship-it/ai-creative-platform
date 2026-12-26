import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSpeechInput } from './useSpeechInput';

// The same minimal DOM shim as useAgentRuntime.test.tsx: enough for createRoot without jsdom.
const noop = () => undefined;
const node = { addEventListener: noop, removeEventListener: noop, appendChild: noop, removeChild: noop };
const documentShim = { documentElement: {}, body: {}, activeElement: null, createElement: () => node };

class FakeRecognition {
  static last: FakeRecognition;
  static count = 0;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    FakeRecognition.last = this;
    FakeRecognition.count += 1;
  }
  say(resultIndex: number, ...results: [text: string, isFinal: boolean][]) {
    const items = results.map(([text, isFinal]) => ({
      isFinal,
      length: 2,
      0: { transcript: text },
      1: { transcript: 'other guess' },
    }));
    this.onresult?.({ resultIndex, results: items });
  }
}

function render(onFinalTranscript = vi.fn()) {
  let speech!: ReturnType<typeof useSpeechInput>;
  function Harness() {
    speech = useSpeechInput({ onFinalTranscript });
    return null;
  }
  const root = createRoot({
    ...node,
    nodeType: 1,
    tagName: 'DIV',
    ownerDocument: null,
    firstChild: null,
  } as unknown as Element);
  act(() => root.render(<Harness />));
  return { get: () => speech, onFinalTranscript, unmount: () => act(() => root.unmount()) };
}

describe('useSpeechInput', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', documentShim);
    vi.stubGlobal('window', {
      document: documentShim,
      addEventListener: noop,
      removeEventListener: noop,
      HTMLIFrameElement: class {},
      webkitSpeechRecognition: FakeRecognition,
    });
    FakeRecognition.count = 0;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts once, without a permission probe, and hands over each phrase exactly once', async () => {
    const { get, onFinalTranscript } = render();
    await act(async () => {
      await get().toggle();
      await get().start();
    });
    expect(FakeRecognition.count).toBe(1);
    expect(FakeRecognition.last.stop).not.toHaveBeenCalled();
    act(() => FakeRecognition.last.say(0, ['cut the', false]));
    expect(get().interimTranscript).toBe('cut the');
    act(() => FakeRecognition.last.say(0, ['cut the intro', true]));
    act(() => FakeRecognition.last.say(0, ['cut the intro', true], [' and fade', true]));
    expect(onFinalTranscript.mock.calls).toEqual([['cut the intro'], ['and fade']]);
    expect(get().transcript).toBe('cut the intro and fade');
    act(() => FakeRecognition.last.onend?.());
    expect(get().micState).toBe('idle');
  });

  it('explains a missing speech service and can be started again', async () => {
    const { get } = render();
    await act(() => get().start());
    act(() => FakeRecognition.last.onerror!({ error: 'network' }));
    expect(get().micState).toBe('error');
    expect(get().error).toMatch(/speech service is not available.*Type/);
    await act(() => get().start());
    expect(FakeRecognition.count).toBe(2);
    expect(get()).toMatchObject({ micState: 'listening', error: null });
    act(() => FakeRecognition.last.onerror!({ error: 'not-allowed' }));
    expect(get()).toMatchObject({ permissionState: 'denied', micState: 'error' });
  });

  it('keeps the last phrase after stop, and does not hang when the recogniser never ends', async () => {
    vi.useFakeTimers();
    const { get, onFinalTranscript } = render();
    await act(() => get().start());
    act(() => get().stop());
    expect(get().micState).toBe('processing');
    act(() => FakeRecognition.last.say(0, ['done', true]));
    expect(onFinalTranscript).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(5000));
    expect(get().micState).toBe('idle');
    expect(FakeRecognition.last.abort).toHaveBeenCalled();
  });

  it('lets go of the recogniser on abort and on unmount', async () => {
    const { get, onFinalTranscript, unmount } = render();
    await act(() => get().start());
    const first = FakeRecognition.last;
    act(() => get().abort());
    act(() => first.say(0, ['too late', true]));
    expect(get().micState).toBe('idle');
    await act(() => get().start());
    unmount();
    expect(FakeRecognition.last).not.toBe(first);
    expect(FakeRecognition.last.abort).toHaveBeenCalled();
    expect(onFinalTranscript).not.toHaveBeenCalled();
  });

  it('says so when the browser has no speech recognition', async () => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = undefined;
    const { get } = render();
    await act(() => get().start());
    expect(get()).toMatchObject({
      isSupported: false,
      micState: 'unsupported',
      permissionState: 'unsupported',
    });
  });
});
