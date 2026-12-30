import type { ClipView } from '@acp/contracts';
import { useState } from 'react';
import { type SoundSettings, settingsOf, soundSettings, VOICE_EFFECTS } from '../../../media-local/src/voice';
import { Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import { Section } from './Inspector';
import type { LocalEditorCommands } from './useLocalEditor';

/** What each clip is being changed to, so that it still shows when somebody looks at another clip meanwhile. */
const working = new Map<string, SoundSettings | null>();

const HINTS: Record<string, string> = {
  noise: 'Turns down steady noise such as a fan, hum or hiss behind a voice. Not meant for music.',
  clear: 'Less rumble, clearer words, softer "s" sounds and a steady, normal volume. Not meant for music.',
};

export function CleanSound({ clip, asset, commands }: { clip: ClipView; asset: LocalMediaAsset | null; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const [, redraw] = useState(0);
  if (!platform.cleanLocalSound || !asset || asset.kind === 'IMAGE') return null;
  const busy = working.has(clip.id);
  const settings = (busy ? working.get(clip.id) : settingsOf(clip.effects?.audio)) ?? {};
  const disabled = busy || asset.bindingStatus !== 'available';
  const change = async (part: { noise?: boolean; clear?: boolean; voice?: SoundSettings['voice'] }) => {
    const next = soundSettings({ ...settings, ...part });
    working.set(clip.id, next);
    redraw((count) => count + 1);
    try {
      await commands.setSound(clip.id, asset.id, next);
    } finally {
      working.delete(clip.id);
      redraw((count) => count + 1);
    }
  };
  return (
    <Section title="Voice">
      {(
        [
          ['noise', 'Reduce background noise'],
          ['clear', 'Make the voice clearer'],
        ] as const
      ).map(([key, label]) => (
        <div key={key}>
          <label className="ed-check">
            <input type="checkbox" checked={settings[key] === true} disabled={disabled} aria-describedby={`voice-${key}-hint`} onChange={(e) => void change({ [key]: e.target.checked })} />
            {label}
          </label>
          <p className="ed-hint" id={`voice-${key}-hint`}>
            {HINTS[key]}
          </p>
        </div>
      ))}
      <div className="ed-row">
        <span>Voice changer</span>
      </div>
      <span className="ed-choice ed-voices" role="group" aria-label="Voice changer">
        {[{ id: undefined, label: 'Off' }, ...VOICE_EFFECTS].map(({ id, label }) => (
          <button key={label} type="button" aria-pressed={settings.voice === id} disabled={disabled} onClick={() => settings.voice !== id && void change({ voice: id })}>
            {label}
          </button>
        ))}
      </span>
      {busy ? (
        <p className="ed-hint" role="status">
          <Spinner label="Working" /> Working on the sound. You can go on editing.
        </p>
      ) : null}
    </Section>
  );
}
