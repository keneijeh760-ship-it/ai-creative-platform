import { App } from '@acp/ui';
import '@acp/ui/styles.css';
import { StrictMode, useMemo, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Icon } from '../../../packages/ui/src/components/icons';
import { Button } from '../../../packages/ui/src/components/primitives';
import { createWebPlatform } from './platform';
import { type Capabilities, checkCapabilities } from './platform/capabilities';
import './web.css';

/** The narrowest window the timeline, monitor and panels fit in. */
const EDITOR_WIDTH = 960;

// Browser dictation sends the recording to the browser maker's servers. This page promises nothing leaves the device,
// so the microphone button stays off here, with the reason in its tooltip.
for (const name of ['SpeechRecognition', 'webkitSpeechRecognition'])
  Object.defineProperty(window, name, { value: undefined, configurable: true });

function SmallScreen({ onOpen }: { onOpen: () => void }) {
  const [opening, setOpening] = useState(false);
  return (
    <main className="web-gate">
      <h1>Use a computer for this one</h1>
      <p>
        The timeline and preview need a window at least {EDITOR_WIDTH} pixels wide, and a mouse or trackpad makes
        trimming far easier. Open this page on a laptop or desktop.
      </p>
      <Button
        disabled={opening}
        onClick={() => {
          setOpening(true);
          onOpen();
        }}
      >
        {opening ? 'Opening the editor' : 'Open it anyway'}
      </Button>
    </main>
  );
}

function Shell({ capabilities }: { capabilities: Capabilities }) {
  const [notes, setNotes] = useState<string[]>(capabilities.noExport ? [capabilities.noExport] : []);
  const platform = useMemo(() => createWebPlatform((message) => setNotes((current) => [...current, message])), []);
  if (capabilities.blocked)
    return (
      <main className="web-gate">
        <h1>The editor cannot open here</h1>
        <p>{capabilities.blocked}</p>
      </main>
    );
  return (
    <>
      {notes.map((note, i) => (
        <div key={i} className="web-bar" role="status">
          <Icon name="warning" size={14} />
          <p>{note}</p>
          <Button variant="ghost" onClick={() => setNotes((current) => current.filter((_, at) => at !== i))}>
            Dismiss
          </Button>
        </div>
      ))}
      <App platform={platform} />
    </>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
const view = createRoot(root);

async function openEditor(target: Root) {
  // Can take a second or two the first time a browser starts its video encoder. index.html shows a message meanwhile.
  const capabilities = await checkCapabilities();
  target.render(
    <StrictMode>
      <Shell capabilities={capabilities} />
    </StrictMode>,
  );
}

if (window.innerWidth < EDITOR_WIDTH) view.render(<SmallScreen onOpen={() => void openEditor(view)} />);
else void openEditor(view);
