import type { ClipView } from '@acp/contracts';
import { useState } from 'react';
import { Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import { Section } from './Inspector';
import type { LocalEditorCommands } from './useLocalEditor';

/** Which clips are being worked on, so that the tick stays when somebody looks at another clip meanwhile. */
const working = new Set<string>();

export function CleanSound({ clip, asset, commands }: { clip: ClipView; asset: LocalMediaAsset | null; commands: LocalEditorCommands }) {
  const { platform } = useSession();
  const [, redraw] = useState(0);
  if (!platform.cleanLocalSound || !asset || asset.kind === 'IMAGE') return null;
  const busy = working.has(clip.id);
  const on = clip.effects?.audio?.cleanAssetId !== undefined;
  const change = async (next: boolean) => {
    working.add(clip.id);
    redraw((count) => count + 1);
    try {
      await commands.setCleanSound(clip.id, asset.id, next);
    } finally {
      working.delete(clip.id);
      redraw((count) => count + 1);
    }
  };
  return (
    <Section title="Voice">
      <label className="ed-check">
        <input type="checkbox" checked={busy ? !on : on} disabled={busy || asset.bindingStatus !== 'available'} onChange={(e) => void change(e.target.checked)} />
        Reduce background noise
      </label>
      {busy && !on ? (
        <p className="ed-hint" role="status">
          <Spinner label="Working" /> Cleaning the sound. You can go on editing.
        </p>
      ) : (
        <p className="ed-hint">Turns down steady noise such as a fan, hum or hiss behind a voice. Not meant for music.</p>
      )}
    </Section>
  );
}
