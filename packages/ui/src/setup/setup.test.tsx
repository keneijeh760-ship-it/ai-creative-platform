import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SpeechPhase, SpeechStatus } from './types';

const speech = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('./useSpeechSetup', () => ({ useSpeechSetup: () => speech.value }));
const { SpeechSetupDialog } = await import('./SpeechSetupDialog');

const status = (phase: SpeechPhase, receivedBytes = 0): SpeechStatus => ({
  phase,
  receivedBytes,
  totalBytes: 156_537_481,
  error: null,
  sources: [
    { name: 'a.zip', purpose: 'The program', host: 'github.com', license: 'MIT', sizeBytes: 8_573_270 },
    { name: 'b.bin', purpose: 'The model', host: 'huggingface.co', license: 'MIT', sizeBytes: 147_964_211 },
  ],
});
function show(next: SpeechStatus | null, onReady?: () => void): string {
  speech.value = { api: {}, status: next, ready: next?.phase === 'ready', error: next?.error ?? null, run: vi.fn() };
  return renderToStaticMarkup(<SpeechSetupDialog onClose={() => undefined} onReady={onReady} />);
}

describe('speech set-up window', () => {
  it('says why an edit waits for it, and lets the user go on without it', () => {
    speech.value = { api: {}, status: status('missing'), ready: false, error: null, run: vi.fn() };
    const html = renderToStaticMarkup(<SpeechSetupDialog onClose={() => undefined} before={{ why: 'To hear your video.', skip: () => undefined }} />);
    for (const text of ['To hear your video.', 'Edit without it</button>', 'Download</button>']) expect(html).toContain(text);
    expect(html).not.toContain('Not now');
    speech.value = { ...speech.value, status: status('downloading', 1_000_000) };
    const busy = renderToStaticMarkup(<SpeechSetupDialog onClose={() => undefined} before={{ why: 'To hear your video.', skip: () => undefined }} />);
    expect(busy).toContain('Cancel</button>');
    expect(busy).not.toContain('Keep working');
  });

  it('names the size and the source of each file before anything is downloaded', () => {
    const html = show(status('missing'));
    for (const text of ['The download is 157 MB', '9 MB from github.com', '148 MB from huggingface.co', 'Download</button>', 'Not now']) expect(html).toContain(text);
    expect(html).not.toContain('progressbar');
  });

  it('shows progress and a way to stop', () => {
    const html = show(status('downloading', 78_268_741));
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('Downloading, 78 MB of 157 MB');
    expect(html).toContain('Cancel</button>');
  });

  it('offers to go on or to delete the part after a stop', () => {
    const html = show({ ...status('paused', 40_000_000), error: 'The download stopped.' });
    for (const text of ['Continue download', 'Delete partial download', 'The download stopped.']) expect(html).toContain(text);
  });

  it('explains a missing Visual C++ runtime, and lets the caller go on when ready', () => {
    expect(show(status('needs-runtime', 156_537_481))).toContain('Microsoft Visual C++ Redistributable');
    expect(show(status('ready', 156_537_481), () => undefined)).toContain('Continue</button>');
  });
});
