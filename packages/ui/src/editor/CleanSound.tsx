import type { ClipView } from '@acp/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type SoundSettings, settingsOf, soundSettings, VOICE_EFFECTS } from '../../../media-local/src/voice';
import { Button, Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import { isHidden } from './beta';
import { Section } from './Inspector';
import type { LocalEditorCommands } from './useLocalEditor';

/** What each clip is being changed to, so that it still shows when somebody looks at another clip meanwhile. */
const working = new Map<string, SoundSettings | null>();

const SPLIT = ['split-status'];
const KEEP = [
  { id: undefined, label: 'Everything' },
  { id: 'voice', label: 'Only voice' },
  { id: 'music', label: 'Only music' },
] as const;

const HINTS: Record<string, string> = {
  noise: 'Turns down steady noise such as a fan, hum or hiss behind a voice. Not meant for music.',
  clear: 'Less rumble, clearer words, softer "s" sounds and a steady, normal volume. Not meant for music.',
};

export function CleanSound({ clip, asset, commands }: { clip: ClipView; asset: LocalMediaAsset | null; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const [, redraw] = useState(0);
  const busy = working.has(clip.id);
  const settings = (busy ? working.get(clip.id) : settingsOf(clip.effects?.audio)) ?? {};
  const disabled = busy || asset?.bindingStatus !== 'available';
  const queryClient = useQueryClient();
  const split = useQuery({ queryKey: SPLIT, queryFn: () => platform.splitting!.status(), enabled: Boolean(platform.splitting), refetchInterval: ({ state }) => (state.data?.phase === 'downloading' ? 500 : false) });
  const [wanted, setWanted] = useState(false);
  if (!platform.cleanLocalSound || !asset || asset.kind === 'IMAGE') return null;
  const canSplit = !platform.splitting || split.data?.phase === 'ready';
  const splits = Boolean(settings.keep) || !isHidden('part:split-voice');
  const fetching = split.data?.phase === 'downloading';
  const fetchSplit = async (work: 'start' | 'cancel') => {
    await platform.splitting![work]().catch(() => undefined);
    await queryClient.invalidateQueries({ queryKey: SPLIT });
  };
  const change = async (part: { keep?: SoundSettings['keep']; noise?: boolean; clear?: boolean; voice?: SoundSettings['voice'] }) => {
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
    <Section title="Voice" used={Object.values(settings).some(Boolean)}>
      {splits ? <>
      <div className="ed-row">
        <span>Keep</span>
      </div>
      <span className="ed-choice" role="group" aria-label="Keep">
        {KEEP.map(({ id, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={settings.keep === id}
            disabled={disabled}
            onClick={() => {
              if (settings.keep === id) return;
              if (id && !canSplit) return setWanted(true);
              void change({ keep: id });
            }}
          >
            {label}
          </button>
        ))}
      </span>
      {(wanted || fetching) && !canSplit ? (
        <div role="status">
          <p className="ed-hint">
            {split.data?.error ?? (fetching ? `Downloading, ${Math.floor((split.data?.share ?? 0) * 100)}%` : `Separating voice and music needs a download of ${split.data?.megabytes ?? 40} MB, once. After that it works without internet, and your sound stays on this computer.`)}
          </p>
          <Button variant="secondary" onClick={() => void fetchSplit(fetching ? 'cancel' : 'start')}>
            {fetching ? 'Stop the download' : 'Download'}
          </Button>
        </div>
      ) : (
        <p className="ed-hint">{settings.keep ? 'Separating a song does not give you the right to use it.' : wanted ? 'Ready. Choose what to keep.' : 'Take the music away from a voice, or the voice out of music.'}</p>
      )}
      </> : null}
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
          <Spinner label="Working" /> {settings.keep ? 'Separating voice and music. A long file takes some minutes. You can go on editing.' : 'Working on the sound. You can go on editing.'}
        </p>
      ) : null}
    </Section>
  );
}
