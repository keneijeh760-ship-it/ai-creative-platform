import { useState } from 'react';
import type { PendingConfirmation } from '../hooks/useProjectCommands';
import { Button, Modal } from './primitives';

const TITLES: Partial<Record<PendingConfirmation['type'], string>> = {
  GenerateImage: 'Confirm generation',
  DeleteAsset: 'Delete asset?',
  UpdateCreativeDirection: 'Edit the approved direction?',
  ApplyEditProposal: 'Apply AI edit proposal?',
  ExportComposition: 'Export composition?',
};

/** Shows exactly what the server says needs confirming (risk reasons and credit estimate). */
export function ConfirmCommandDialog({ pending }: { pending: PendingConfirmation }) {
  const [busy, setBusy] = useState(false);
  const { details } = pending;
  const destructive = pending.type === 'DeleteAsset';
  return (
    <Modal
      title={TITLES[pending.type] ?? 'Please confirm'}
      onClose={pending.dismiss}
      footer={
        <>
          <Button variant="ghost" onClick={pending.dismiss} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={destructive ? 'danger' : 'primary'}
            busy={busy}
            onClick={async () => {
              setBusy(true);
              await pending.confirm();
            }}
          >
            {destructive ? 'Delete' : 'Confirm'}
          </Button>
        </>
      }
    >
      <ul className="reasons">
        {details.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {details.estimatedCredits > 0 ? (
        <p className="estimate">
          Up to <strong>{details.estimatedCredits}</strong> credits will be reserved. You are only charged for images that are delivered; the rest is released.
        </p>
      ) : null}
    </Modal>
  );
}
