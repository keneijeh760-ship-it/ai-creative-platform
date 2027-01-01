import { memo, useState } from 'react';
import { Icon } from '../components/icons';
import { Badge, Button } from '../components/primitives';
import { storagePlace } from '../platform';
import { useSession } from '../session';
import { IconButton, MenuButton } from './controls';
import type { PanelLayout } from './layout';
import { setEditorView, setEverySectionOpen, useEditorView, useEverySectionOpen } from './simpleView';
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
  onVersions,
  onCopy,
  onShortcuts,
  onResetLayout,
  onToggle,
  onExport,
  captions,
  transcript,
  questions,
  started,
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
  onVersions?: (() => void) | undefined;
  onCopy?: (() => void) | undefined;
  onShortcuts: () => void;
  onResetLayout: () => void;
  onToggle: (panel: 'media' | 'inspector' | 'assistant') => void;
  onExport: () => void;
  captions?: { open: boolean; onToggle: () => void } | undefined;
  transcript?: { open: boolean; onToggle: () => void } | undefined;
  /** How many answers the assistant waits for. */
  questions: number;
  /** Something was imported or made. */
  started: boolean;
}) {
  const { platform } = useSession();
  const simple = useEditorView() === 'simple';
  const every = useEverySectionOpen();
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
            {simple ? null : <IconButton icon="edit" size={14} label="Rename project" onClick={() => setRenaming(true)} />}
          </>
        )}
        <span className="ed-saved" role="status">
          {saving ? 'Saving' : `Saved ${storagePlace(platform)}`}
        </span>
      </div>
      <div className="ed-topbar-group">
        {simple && !started && !canUndo && !canRedo ? null : <>
        <IconButton icon="undo" label="Undo" shortcut="Ctrl+Z" disabled={!canUndo} onClick={onUndo} />
        <IconButton icon="redo" label="Redo" shortcut="Ctrl+Y" disabled={!canRedo} onClick={onRedo} />
        </>}
      </div>
      <div className="ed-topbar-side is-end">
        <div className="ed-topbar-group" role="group" aria-label="Panels">
          {simple && layout.media ? null : <IconButton
            icon="bin"
            label="Media panel"
            pressed={layout.media}
            onClick={() => onToggle('media')}
          />}
          {simple && (layout.inspector || captions?.open || transcript?.open || !started) ? null : <IconButton
            icon="sliders"
            label="Inspector panel"
            pressed={layout.inspector}
            onClick={() => onToggle('inspector')}
          />}
          {captions && (!simple || started || captions.open) ? (
            <IconButton icon="captions" label="Captions" pressed={captions.open} onClick={captions.onToggle} />
          ) : null}
          {transcript && (!simple || transcript.open) ? (
            <IconButton icon="transcript" label="Transcript" tip="Edit the video by its words" pressed={transcript.open} onClick={transcript.onToggle} />
          ) : null}
          {/* The open panel has its own way to close. */}
          {simple && layout.assistant ? null : <IconButton
            icon="assistant"
            label="Assistant panel"
            pressed={layout.assistant}
            onClick={() => onToggle('assistant')}
          />}
        </div>
        {questions > 0 && !layout.assistant ? (
          <Button variant="ghost" onClick={() => onToggle('assistant')}>
            <Badge tone="warning">{questions === 1 ? '1 question' : `${questions} questions`}</Badge>
          </Button>
        ) : null}
        <Button variant="ghost" className="btn btn-ghost ed-view-switch" data-tip={simple ? 'Show every tool' : 'Show only the main tools'} onClick={() => setEditorView(simple ? 'full' : 'simple')}>
          {simple ? 'Full view' : 'Simple view'}
        </Button>
        <MenuButton
          label="Project menu"
          align="end"
          items={[
            ...(simple
              ? [
                  { label: 'Rename project', icon: 'edit' as const, onSelect: () => setRenaming(true) },
                  ...(transcript ? [{ label: 'Transcript', icon: 'transcript' as const, hint: 'Edit the video by its words', onSelect: transcript.onToggle }] : []),
                ]
              : []),
            { label: 'Save checkpoint', icon: 'check', onSelect: onCheckpoint },
            ...(onVersions ? [{ label: 'Saved versions', icon: 'clock' as const, onSelect: onVersions }] : []),
            ...(onCopy ? [{ label: 'Copy this project', icon: 'copy' as const, onSelect: onCopy }] : []),
            { label: 'Keyboard shortcuts', icon: 'keyboard', shortcut: '?', onSelect: onShortcuts },
            ...(simple
              ? (['media', 'inspector'] as const).map((panel, i) => ({ label: `${layout[panel] ? 'Hide' : 'Show'} the ${panel} panel`, separated: i === 0, onSelect: () => onToggle(panel) }))
              : []),
            { label: every ? 'Fold the settings' : 'Keep all settings open', separated: !simple, onSelect: () => setEverySectionOpen(!every) },
            { label: 'Reset panel layout', icon: 'reset', onSelect: onResetLayout },
          ]}
        >
          <Icon name="menu" />
        </MenuButton>
        {rendering ? (
          <Button variant="secondary" onClick={onExport}>
            Exporting <span className="ed-timecode">{Math.round(exportState.job?.progress ?? 0)}%</span>
          </Button>
        ) : simple && !started ? null : (
          <Button variant="primary" disabled={!canExport} onClick={onExport}>
            Export
          </Button>
        )}
      </div>
    </header>
  );
});
