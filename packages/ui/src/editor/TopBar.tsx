import { memo, useState } from 'react';
import { Icon } from '../components/icons';
import { Badge, Button } from '../components/primitives';
import { storagePlace } from '../platform';
import { useSession } from '../session';
import { IconButton, MenuButton } from './controls';
import type { PanelLayout } from './layout';
import type { ExportState } from './useExport';

export const TopBar = memo(function TopBar({
  name,
  saving,
  canUndo,
  canRedo,
  canExport,
  exportState,
  layout,
  onClose,
  onRename,
  onUndo,
  onRedo,
  onCheckpoint,
  onShortcuts,
  onResetLayout,
  onToggle,
  onExport,
  captions,
  agents,
}: {
  name: string;
  saving: boolean;
  canUndo: boolean;
  canRedo: boolean;
  canExport: boolean;
  exportState: ExportState;
  layout: PanelLayout;
  onClose: () => void;
  onRename: (name: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onCheckpoint: () => void;
  onShortcuts: () => void;
  onResetLayout: () => void;
  onToggle: (panel: 'media' | 'inspector' | 'assistant') => void;
  onExport: () => void;
  captions?: { open: boolean; onToggle: () => void } | undefined;
  /** Absent on hosts that cannot run agents. */
  agents?: { open: boolean; questions: number; working: number; onToggle: () => void } | undefined;
}) {
  const { platform } = useSession();
  const [renaming, setRenaming] = useState(false);
  const rendering = exportState.phase === 'running' || exportState.phase === 'starting';
  return (
    <header className="ed-topbar">
      <div className="ed-topbar-side">
        <IconButton icon="chevronLeft" size={18} label="Back to local projects" onClick={onClose} />
        {renaming ? (
          <input
            className="ed-inline-input ed-project-input"
            aria-label="Project name"
            defaultValue={name}
            maxLength={120}
            autoFocus
            onFocus={(e) => e.target.select()}
            onBlur={(e) => {
              setRenaming(false);
              const next = e.target.value.trim();
              if (next && next !== name) onRename(next);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.value = name;
              if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
            }}
          />
        ) : (
          <>
            <h1 title={name} onDoubleClick={() => setRenaming(true)}>
              {name}
            </h1>
            <IconButton icon="edit" size={14} label="Rename project" onClick={() => setRenaming(true)} />
          </>
        )}
        <span className="ed-saved" role="status">
          {saving ? 'Saving' : `Saved ${storagePlace(platform)}`}
        </span>
      </div>
      <div className="ed-topbar-group">
        <IconButton icon="undo" label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={onUndo} />
        <IconButton icon="redo" label="Redo" shortcut="Ctrl+Y" disabled={!canRedo} onClick={onRedo} />
      </div>
      <div className="ed-topbar-side is-end">
        <div className="ed-topbar-group" role="group" aria-label="Panels">
          <IconButton
            icon="bin"
            label="Media panel"
            pressed={layout.media}
            onClick={() => onToggle('media')}
          />
          <IconButton
            icon="sliders"
            label="Inspector panel"
            pressed={layout.inspector}
            onClick={() => onToggle('inspector')}
          />
          {captions ? (
            <IconButton icon="captions" label="Captions" pressed={captions.open} onClick={captions.onToggle} />
          ) : null}
          <IconButton
            icon="assistant"
            label="Assistant panel"
            pressed={layout.assistant}
            onClick={() => onToggle('assistant')}
          />
        </div>
        {agents ? (
          <Button variant="ghost" aria-pressed={agents.open} onClick={agents.onToggle}>
            Agents
            {agents.questions > 0 ? (
              <Badge tone="warning">{agents.questions === 1 ? '1 question' : `${agents.questions} questions`}</Badge>
            ) : agents.working > 0 ? (
              <Badge>{agents.working} working</Badge>
            ) : null}
          </Button>
        ) : null}
        <MenuButton
          label="Project menu"
          align="end"
          items={[
            { label: 'Save checkpoint', icon: 'check', onSelect: onCheckpoint },
            { label: 'Keyboard shortcuts', icon: 'keyboard', shortcut: '?', onSelect: onShortcuts },
            { label: 'Reset panel layout', icon: 'reset', separated: true, onSelect: onResetLayout },
          ]}
        >
          <Icon name="menu" />
        </MenuButton>
        {rendering ? (
          <Button variant="secondary" onClick={onExport}>
            Exporting <span className="ed-timecode">{Math.round(exportState.job?.progress ?? 0)}%</span>
          </Button>
        ) : (
          <Button variant="primary" disabled={!canExport} onClick={onExport}>
            Export
          </Button>
        )}
      </div>
    </header>
  );
});
