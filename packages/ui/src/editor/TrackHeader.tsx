import type { TrackView } from '@acp/contracts';
import { memo, useState } from 'react';
import { Icon } from '../components/icons';
import { IconButton, MenuButton } from './controls';
import type { LocalEditorCommands } from './useLocalEditor';

export const TrackHeader = memo(function TrackHeader({
  track,
  canMoveUp,
  canMoveDown,
  canRemove,
  less,
  commands,
  onMove,
  onRemove,
}: {
  track: TrackView;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canRemove: boolean;
  /** Only the name, and what is switched on. */
  less: boolean;
  commands: LocalEditorCommands;
  onMove: (trackId: string, direction: -1 | 1) => void;
  onRemove: (trackId: string) => void;
}) {
  const [renaming, setRenaming] = useState(false);
  const finish = (value: string) => {
    setRenaming(false);
    const name = value.trim();
    if (name && name !== track.name) void commands.renameTrack(track.id, name);
  };
  const video = track.kind === 'VIDEO';
  return (
    <div className={`tl-head${video ? ' is-video' : ' is-audio'}`}>
      <div className="tl-head-name">
        <Icon name={video ? 'film' : 'audio'} size={12} />
        {renaming ? (
          <input
            className="ed-inline-input"
            aria-label={`Name for ${track.name}`}
            defaultValue={track.name}
            maxLength={80}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={(e) => finish(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.value = track.name;
              if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
            }}
          />
        ) : (
          <span title={track.name} onDoubleClick={() => setRenaming(true)}>
            {track.name}
          </span>
        )}
      </div>
      <div className="tl-head-tools">
        {less && !track.muted && track.role !== 'SFX' ? null : <IconButton
          icon={video ? (track.muted ? 'eyeOff' : 'eye') : track.muted ? 'mute' : 'volume'}
          size={14}
          label={`Mute ${track.name}`}
          tip={
            video ? (track.muted ? 'Show track' : 'Hide track') : track.muted ? 'Unmute track' : 'Mute track'
          }
          pressed={track.muted}
          onClick={() => void commands.setTrackState(track.id, { muted: !track.muted })}
        />}
        {less && !track.locked ? null : <IconButton
          icon={track.locked ? 'lock' : 'unlock'}
          size={14}
          label={`Lock ${track.name}`}
          tip={track.locked ? 'Unlock track' : 'Lock track'}
          pressed={track.locked}
          onClick={() => void commands.setTrackState(track.id, { locked: !track.locked })}
        />}
        {less ? null : <MenuButton
          label={`Track options for ${track.name}`}
          items={[
            { label: 'Rename', icon: 'edit', onSelect: () => setRenaming(true) },
            { label: 'Move up', icon: 'arrowUp', disabled: !canMoveUp, onSelect: () => onMove(track.id, -1) },
            { label: 'Move down', disabled: !canMoveDown, onSelect: () => onMove(track.id, 1) },
            {
              label: 'Delete track',
              icon: 'trash',
              danger: true,
              separated: true,
              disabled: !canRemove || track.locked,
              onSelect: () => onRemove(track.id),
            },
          ]}
        >
          <Icon name="more" size={14} />
        </MenuButton>}
      </div>
    </div>
  );
});
