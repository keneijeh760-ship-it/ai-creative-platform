import { type CSSProperties, useEffect, useRef } from 'react';
import { Button, Modal, Notice, Spinner } from '../components/primitives';
import type { SpeechPhase, SpeechStatus } from './types';
import { useSpeechSetup } from './useSpeechSetup';

/** Decimal megabytes, as download pages and data plans count them. */
export const megabytes = (bytes: number): string => `${Math.round(bytes / 1_000_000)} MB`;

export const START_LABEL: Partial<Record<SpeechPhase, string>> = {
  missing: 'Download',
  paused: 'Continue download',
  'needs-runtime': 'Check again',
};

export function describePhase(status: SpeechStatus): string {
  const amount = `${megabytes(status.receivedBytes)} of ${megabytes(status.totalBytes)}`;
  switch (status.phase) {
    case 'missing':
      return `Not on this computer yet. The download is ${megabytes(status.totalBytes)}.`;
    case 'paused':
      return `${amount} is here. The download can go on from there.`;
    case 'downloading':
      return `Downloading, ${amount}`;
    case 'checking':
      return 'Checking the files';
    case 'needs-runtime':
      return 'The files are here, but one part of Windows is missing.';
    case 'ready':
      return 'Ready to use.';
  }
}

/**
 * Asks before it downloads anything, then shows the progress. Closing the window does not stop the download.
 * Any screen that needs a transcript can open this. `before` is for work that waits for it: it says why, offers to go on
 * without it, and goes on by itself when the files are ready.
 */
export function SpeechSetupDialog({ onClose, onReady, before }: { onClose: () => void; onReady?: () => void; before?: { why: string; skip: () => void } }) {
  const { api, status, error, run } = useSpeechSetup();
  const phase = status?.phase;
  const busy = phase === 'downloading' || phase === 'checking';
  const startLabel = phase && START_LABEL[phase];
  const goOn = useRef(onReady);
  useEffect(() => {
    goOn.current = onReady;
  });
  const waits = before !== undefined && phase === 'ready';
  useEffect(() => {
    if (waits) goOn.current?.();
  }, [waits]);
  return (
    <Modal
      title="Set up speech recognition"
      onClose={onClose}
      footer={
        <>
          {before ? (
            busy || phase === 'ready' ? null : (
              <Button variant="ghost" onClick={before.skip}>
                Edit without it
              </Button>
            )
          ) : (
            <Button variant="ghost" onClick={onClose}>
              {busy ? 'Keep working' : phase === 'ready' ? 'Close' : 'Not now'}
            </Button>
          )}
          {phase === 'paused' ? <Button onClick={() => run((speech) => speech.discard())}>Delete partial download</Button> : null}
          {busy ? <Button onClick={() => run((speech) => speech.cancel())}>Cancel</Button> : null}
          {phase === 'needs-runtime' ? (
            <Button onClick={() => run((speech) => speech.openRuntimePage())}>Open Microsoft page</Button>
          ) : null}
          {startLabel ? (
            <Button variant="primary" onClick={() => run((speech) => speech.start())}>
              {startLabel}
            </Button>
          ) : null}
          {phase === 'ready' && onReady ? (
            <Button variant="primary" onClick={onReady}>
              Continue
            </Button>
          ) : null}
        </>
      }
    >
      {before ? <p>{before.why}</p> : null}
      {!api ? <Notice tone="info">Speech recognition is not part of this version.</Notice> : null}
      {api && !status && !error ? <Spinner label="Checking this computer" /> : null}
      {status ? (
        <>
          <p>
            This writes down what is said in your clips. It runs on this computer and your media is not uploaded. The model
            understands English only.
          </p>
          {phase === 'ready' ? null : (
            <dl className="ed-facts">
              {status.sources.map((source) => (
                <div key={source.name}>
                  <dt>{source.purpose}</dt>
                  <dd>
                    {megabytes(source.sizeBytes)} from {source.host}, {source.license} licence
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {api?.licences ? (
            <p>
              <a href={api.licences} target="_blank" rel="noopener">
                Licences
              </a>
            </p>
          ) : null}
          {busy ? (
            <div className="ex-progress">
              <div
                role="progressbar"
                aria-label="Download progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.floor((status.receivedBytes / status.totalBytes) * 100)}
                style={{ '--progress': status.receivedBytes / status.totalBytes } as CSSProperties}
              />
              <span>{describePhase(status)}</span>
            </div>
          ) : (
            <p role="status">{describePhase(status)}</p>
          )}
          {phase === 'needs-runtime' ? (
            <p>
              Install the free Microsoft Visual C++ Redistributable, version X64, from Microsoft. Windows asks for an
              administrator. Then choose Check again.
            </p>
          ) : null}
        </>
      ) : null}
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Modal>
  );
}
