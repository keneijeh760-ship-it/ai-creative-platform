import { type KeyboardEvent, useState } from 'react';
import { Button } from '../components/primitives';
import { describeError } from '../errors';
import { useSession } from '../session';
import type { LookContent } from './types';
import { useStyleChange } from './useStyle';

/** Keeps the look of a clip or the style of a text under a name. `look` is null when there is nothing to keep. */
export function SaveLook({ label, look }: { label: string; look: LookContent | null }) {
  const { platform } = useSession();
  const change = useStyleChange();
  const [name, setName] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  if (!platform.projectTools) return null;
  const save = () => {
    if (!look || !name?.trim() || change.isPending) return;
    change.mutate(
      { type: 'addLook', name, look },
      {
        onSuccess() {
          setSaved(name.trim());
          setName(null);
        },
      },
    );
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') setName(null);
  };
  return (
    <div className="save-look">
      {name === null ? (
        <Button
          variant="secondary"
          disabled={!look}
          onClick={() => {
            setSaved(null);
            setName('');
          }}
        >
          {label}
        </Button>
      ) : (
        <>
          <input className="input" autoFocus maxLength={60} aria-label="Name of this look" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={onKeyDown} />
          <Button variant="secondary" busy={change.isPending} disabled={!name.trim()} onClick={save}>
            Save
          </Button>
          <Button variant="ghost" onClick={() => setName(null)}>
            Cancel
          </Button>
        </>
      )}
      {saved ? (
        <p className="ed-hint" role="status">
          Saved as {saved}. You find it under My style, in every project.
        </p>
      ) : null}
      {change.isError ? (
        <p className="ed-hint" role="alert">
          {describeError(change.error)}
        </p>
      ) : null}
    </div>
  );
}
