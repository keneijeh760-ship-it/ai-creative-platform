import { type ReactNode, useCallback, useState } from 'react';
import { useSession } from '../session';
import { SpeechSetupDialog } from './SpeechSetupDialog';

/** Kept until the window closes, so the question comes once and not with every request. */
const SKIP_KEY = 'clipaide.edit-without-speech';
const skipped = () => {
  try {
    return sessionStorage.getItem(SKIP_KEY) === 'yes';
  } catch {
    return false;
  }
};

/**
 * Without speech recognition the assistant does not know what is said, and its edit has no captions. So before an edit
 * the user is asked to set it up. `ask` resolves to true when the edit can go on, and to false when the user closed the window.
 */
export function useSpeechFirst(): { ask: () => Promise<boolean>; dialog: ReactNode } {
  const { platform } = useSession();
  const [waiting, setWaiting] = useState<{ answer: (goOn: boolean) => void } | null>(null);
  const ask = useCallback(async () => {
    if (!platform.speech || skipped()) return true;
    // Also true when a developer named the files in the environment. A failed check must not stop an edit.
    const ready = await platform.captions?.speech?.status().then((status) => status.ready, () => true);
    if (ready !== false) return true;
    return new Promise<boolean>((answer) => setWaiting({ answer }));
  }, [platform]);
  const finish = (goOn: boolean) => {
    setWaiting(null);
    waiting?.answer(goOn);
  };
  const dialog = waiting ? (
    <SpeechSetupDialog
      onClose={() => finish(false)}
      onReady={() => finish(true)}
      before={{
        why: 'The assistant needs this to hear your video. Without it there are no captions, and it cannot cut by what is said. You do this once, and the edit starts by itself afterwards.',
        skip: () => {
          try {
            sessionStorage.setItem(SKIP_KEY, 'yes');
          } catch {
            // It is asked again next time.
          }
          finish(true);
        },
      }}
    />
  ) : null;
  return { ask, dialog };
}
