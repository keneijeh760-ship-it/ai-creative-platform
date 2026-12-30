import type { ClipView, TrackView } from '@acp/contracts';
import { clipSpeed, rationalToSeconds } from '@acp/contracts';
import { useState } from 'react';
import { Icon } from '../components/icons';
import { Button, Field, Modal, TextInput } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { shortDuration } from './composition';

/** Files that can take the place of the one a clip shows. */
export function ReplaceDialog({ clip, track, assets, onClose, onReplace }: { clip: ClipView; track: TrackView; assets: LocalMediaAsset[]; onClose: () => void; onReplace: (asset: LocalMediaAsset) => void }) {
  const fits = assets.filter((asset) => asset.id !== clip.assetId && (asset.kind === 'AUDIO') === (track.kind === 'AUDIO'));
  const needed = rationalToSeconds(clip.duration) * clipSpeed(clip);
  return (
    <Modal title="Replace with another file" onClose={onClose} footer={<Button onClick={onClose}>Cancel</Button>}>
      <p>The clip keeps its look, its place and its length.</p>
      {fits.length === 0 ? (
        <p>There is no other {track.kind === 'AUDIO' ? 'sound' : 'video or picture'} in this project. Import one first.</p>
      ) : (
        <ul className="ed-replace">
          {fits.map((asset) => {
            const shorter = asset.kind !== 'IMAGE' && (asset.durationSeconds ?? 0) < needed - 0.02;
            return (
              <li key={asset.id}>
                <button type="button" disabled={asset.bindingStatus !== 'available'} onClick={() => onReplace(asset)}>
                  <Icon name={asset.kind === 'AUDIO' ? 'audio' : asset.kind === 'IMAGE' ? 'image' : 'film'} />
                  <span>{asset.fileName}</span>
                  <small>
                    {asset.bindingStatus !== 'available' ? 'Offline' : asset.kind === 'IMAGE' ? 'Picture' : shortDuration(asset.durationSeconds)}
                    {shorter ? '. Shorter, so the clip will end earlier' : ''}
                  </small>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

export function GroupDialog({ suggestion, onClose, onGroup }: { suggestion: string; onClose: () => void; onGroup: (name: string) => void }) {
  const [name, setName] = useState(suggestion);
  const done = () => onGroup(name.trim() || suggestion);
  return (
    <Modal
      title="Group clips"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={done}>
            Group
          </Button>
        </>
      }
    >
      <Field label="Name" hint="Clips in a group are selected and moved together.">
        {(id) => <TextInput id={id} value={name} maxLength={60} autoFocus onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && done()} />}
      </Field>
    </Modal>
  );
}
