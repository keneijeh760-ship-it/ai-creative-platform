import { useEffect, useState } from 'react';
import { Button, Modal, Notice } from '../components/primitives';
import { describeError } from '../errors';
import type { RecordingApi, SavedPart, UnfinishedTake } from './types';

/** Offers recordings that were cut off because the app closed, or that could not be saved. */
export function UnfinishedTakes({ projectId, api, hidden, onSaved }: { projectId: string; api: RecordingApi; hidden: boolean; onSaved: (parts: SavedPart[]) => Promise<void> }) {
  const [takes, setTakes] = useState<UnfinishedTake[]>([]);
  const [later, setLater] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    api.unfinished(projectId).then((found) => here && setTakes(found), () => undefined);
    return () => {
      here = false;
    };
  }, [api, projectId]);
  const take = takes[0];
  if (!take || later || hidden) return null;
  const settle = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setTakes((all) => all.filter((item) => item.id !== take.id));
    } catch (reason) {
      setError(describeError(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="A recording was not finished"
      onClose={() => !busy && setLater(true)}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={() => setLater(true)}>
            Decide later
          </Button>
          <Button variant="danger" disabled={busy} onClick={() => void settle(() => api.discard(projectId, take.id))}>
            Throw it away
          </Button>
          <Button variant="primary" busy={busy} onClick={() => void settle(async () => onSaved(await api.finish(projectId, take.id)))}>
            Keep it
          </Button>
        </>
      }
    >
      <p>
        The {take.roles.join(' and ')} recording from {new Date(take.startedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} is still here. You can add what was recorded to the timeline.
      </p>
      {error ? <Notice tone="error">{error}</Notice> : null}
    </Modal>
  );
}
