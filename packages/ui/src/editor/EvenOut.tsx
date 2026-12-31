import { useState } from 'react';
import { Button, Spinner } from '../components/primitives';
import { useSession } from '../session';
import { Section } from './Inspector';
import type { LocalEditorCommands } from './useLocalEditor';

export function EvenOut({ clipId, commands }: { clipId: string; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const [state, setState] = useState<'busy' | string | null>(null);
  if (!platform.measureLocalSound || !platform.cleanLocalSound) return null;
  const run = async (which: string[] | 'speech') => {
    setState('busy');
    const done = await commands.evenOut(which);
    if (!done) return setState(null);
    const { changed, quiet } = done;
    if (changed === 0) return setState(which === 'speech' ? 'No speech was found on the timeline.' : 'There is no sound in this clip to measure.');
    const clips = changed === 1 ? 'The clip is' : `${changed} clips are`;
    setState(`${clips} at the same normal volume now.${quiet > 0 ? ` ${quiet === 1 ? 'One is' : `${quiet} are`} still quieter, because more would distort the loudest moments.` : ''}`);
  };
  const busy = state === 'busy';
  return (
    <Section title="Even volume">
      <div className="ed-choice">
        <Button variant="secondary" disabled={busy} onClick={() => void run([clipId])}>
          This clip
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => void run('speech')}>
          All clips with speech
        </Button>
      </div>
      <p className="ed-hint" role="status">
        {busy ? (
          <>
            <Spinner label="Working" /> Measuring the sound. You can go on editing.
          </>
        ) : (
          (state ?? 'Sets the volume so that every clip sounds equally loud. Music and sound effects keep theirs.')
        )}
      </p>
    </Section>
  );
}
