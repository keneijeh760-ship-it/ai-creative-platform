import type { ClipView, CompositionView } from '@acp/contracts';
import { useState } from 'react';
import { Button, Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import { Section } from './Inspector';
import { type LineUpResult, videosFor } from './lineUp';
import type { LocalEditorCommands } from './useLocalEditor';

const MESSAGES = {
  none: 'No good match was found, so nothing was moved. This works when the camera and the recorder heard the same sound for a few seconds.',
  busy: 'It matches, but another clip is in the way on this track. Move the recording to an empty track and try again.',
  outside: 'It matches, but this part of the recording belongs to a moment that is not on the timeline. Use a longer part of it.',
};

export function LineUpSound({ composition, assets, clip, linked, commands }: { composition: CompositionView; assets: LocalMediaAsset[]; clip: ClipView; linked: boolean; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const [state, setState] = useState<'busy' | LineUpResult | null>(null);
  if (!platform.matchLocalSound || videosFor(composition, assets, clip).length === 0) return null;
  const busy = state === 'busy';
  const done = state !== null && state !== 'busy' && state.status === 'done' ? state : null;
  const run = async () => {
    setState('busy');
    setState(await commands.lineUp(clip.id));
  };
  return (
    <Section title="Line up with the video">
      <Button variant="secondary" disabled={busy || linked} onClick={() => void run()}>
        Line up by sound
      </Button>
      {done && done.cover.length > 0 ? (
        <Button
          variant="secondary"
          onClick={() => {
            void commands.turnDown(done.cover);
            setState({ ...done, cover: [] });
          }}
        >
          Turn down the sound of the video
        </Button>
      ) : null}
      <p className="ed-hint" role="status">
        {busy ? (
          <>
            <Spinner label="Working" /> Listening to both. You can go on editing.
          </>
        ) : done ? (
          `The recording fits the video now. ${done.moved < 0.001 ? 'It was already in place.' : `It moved by ${done.moved.toFixed(2)} seconds.`}`
        ) : state && state !== 'busy' && state.status !== 'done' ? (
          MESSAGES[state.status]
        ) : linked ? (
          'Unlink this clip first, so that it can move on its own.'
        ) : (
          'For sound recorded with another device while you filmed. It is moved to where it fits the sound of the video.'
        )}
      </p>
    </Section>
  );
}
