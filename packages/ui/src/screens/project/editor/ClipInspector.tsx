import type { ClipEffects, ClipView, ProjectDetailView, WorkspaceMode } from '@acp/contracts';
import { rationalSeconds, rationalToSeconds } from '@acp/contracts';
import { useEffect, useState } from 'react';
import { Button, Field, Select } from '../../../components/primitives';
import type { ProjectCommands } from '../../../hooks/useProjectCommands';
import type { LocalMediaAsset } from '../../../platform';
import { findClip } from './editorTime';
import { PropertiesPanel } from './PropertiesPanel';

export function ClipInspector({
  project,
  selectedClipId,
  selectedAssetId,
  localAsset,
  mode,
  canEdit,
  canDelete,
  commands,
  onDeleted,
  onLocalRelink,
}: {
  project: ProjectDetailView;
  selectedClipId: string | null;
  selectedAssetId: string | null;
  localAsset: LocalMediaAsset | null;
  mode: WorkspaceMode;
  canEdit: boolean;
  canDelete: boolean;
  commands: ProjectCommands;
  onDeleted: () => void;
  onLocalRelink?: (asset: LocalMediaAsset) => void;
}) {
  const found = findClip(project.composition, selectedClipId);
  if (found) {
    return (
      <ClipFields
        project={project}
        clip={found.clip}
        canEdit={canEdit}
        commands={commands}
        localAsset={localAsset}
        onLocalRelink={onLocalRelink}
      />
    );
  }

  const asset = project.assets.find((a) => a.id === selectedAssetId) ?? null;
  return (
    <PropertiesPanel
      project={project}
      asset={asset}
      localAsset={localAsset}
      mode={mode}
      canDelete={canDelete}
      commands={commands}
      onDeleted={onDeleted}
      onLocalRelink={onLocalRelink}
    />
  );
}

function ClipFields({
  project,
  clip,
  canEdit,
  commands,
  localAsset,
  onLocalRelink,
}: {
  project: ProjectDetailView;
  clip: ClipView;
  canEdit: boolean;
  commands: ProjectCommands;
  localAsset: LocalMediaAsset | null;
  onLocalRelink?: (asset: LocalMediaAsset) => void;
}) {
  const effects = clip.effects ?? {};
  const [scale, setScale] = useState(effects.transform?.scale ?? 1);
  const [x, setX] = useState(effects.transform?.x ?? 0.5);
  const [y, setY] = useState(effects.transform?.y ?? 0.5);
  const [brightness, setBrightness] = useState(effects.color?.brightness ?? 0);
  const [contrast, setContrast] = useState(effects.color?.contrast ?? 1);
  const [saturation, setSaturation] = useState(effects.color?.saturation ?? 1);
  const [gainDb, setGainDb] = useState(effects.audio?.gainDb ?? 0);
  const asset = project.assets.find((a) => a.id === clip.assetId) ?? null;

  useEffect(() => {
    setScale(clip.effects?.transform?.scale ?? 1);
    setX(clip.effects?.transform?.x ?? 0.5);
    setY(clip.effects?.transform?.y ?? 0.5);
    setBrightness(clip.effects?.color?.brightness ?? 0);
    setContrast(clip.effects?.color?.contrast ?? 1);
    setSaturation(clip.effects?.color?.saturation ?? 1);
    setGainDb(clip.effects?.audio?.gainDb ?? 0);
  }, [clip]);

  const writeEffects = (next: ClipEffects) => commands.run('SetClipEffects', { clipId: clip.id, effects: next });

  return (
    <section className="editor-panel inspector-panel" aria-label="Inspector">
      <div className="nle-panel-title">
        <span>Inspector</span>
        <span className="inspector-tabs">
          <span className="active">Video</span>
          <span>Audio</span>
          <span>Effects</span>
        </span>
      </div>
      <dl>
        <dt>Clip</dt>
        <dd>{clip.label ?? asset?.kind ?? 'Clip'}</dd>
        <dt>Start</dt>
        <dd>{rationalToSeconds(clip.start).toFixed(2)}s</dd>
        <dt>Duration</dt>
        <dd>{rationalToSeconds(clip.duration).toFixed(2)}s</dd>
        <dt>Link</dt>
        <dd>{clip.linkedClipId ? 'Linked A/V' : 'Unlinked'}</dd>
      </dl>

      <h3>Transform</h3>
      <Field label="Scale">
        {(id) => (
          <input
            id={id}
            className="input"
            type="range"
            min={1}
            max={4}
            step={0.05}
            disabled={!canEdit}
            value={scale}
            onChange={(e) => setScale(Number(e.target.value))}
          />
        )}
      </Field>
      <Field label="X">
        {(id) => (
          <input id={id} className="input" type="range" min={0} max={1} step={0.01} disabled={!canEdit} value={x} onChange={(e) => setX(Number(e.target.value))} />
        )}
      </Field>
      <Field label="Y">
        {(id) => (
          <input id={id} className="input" type="range" min={0} max={1} step={0.01} disabled={!canEdit} value={y} onChange={(e) => setY(Number(e.target.value))} />
        )}
      </Field>
      {canEdit ? (
        <div className="inspector-actions">
          <Button
            variant="secondary"
            busy={commands.busy === 'SetClipEffects'}
            onClick={() =>
              void writeEffects({
                ...effects,
                transform: { scale: Math.max(1, scale), x, y },
              })
            }
          >
            Apply transform
          </Button>
          <Button
            variant="ghost"
            busy={commands.busy === 'ApplyPrimitive'}
            onClick={() => void commands.run('ApplyPrimitive', { name: 'punch_in', clipId: clip.id, params: { scale: 1.25 } })}
          >
            Punch in
          </Button>
          <Button variant="ghost" onClick={() => void commands.run('ApplyPrimitive', { name: 'reframe', clipId: clip.id, params: {} })}>
            Reframe
          </Button>
        </div>
      ) : null}

      <h3>Color</h3>
      <Field label="Brightness">
        {(id) => (
          <input
            id={id}
            className="input"
            type="range"
            min={-1}
            max={1}
            step={0.05}
            disabled={!canEdit}
            value={brightness}
            onChange={(e) => setBrightness(Number(e.target.value))}
          />
        )}
      </Field>
      <Field label="Contrast">
        {(id) => (
          <input
            id={id}
            className="input"
            type="range"
            min={0.5}
            max={2}
            step={0.05}
            disabled={!canEdit}
            value={contrast}
            onChange={(e) => setContrast(Number(e.target.value))}
          />
        )}
      </Field>
      <Field label="Saturation">
        {(id) => (
          <input
            id={id}
            className="input"
            type="range"
            min={0}
            max={3}
            step={0.05}
            disabled={!canEdit}
            value={saturation}
            onChange={(e) => setSaturation(Number(e.target.value))}
          />
        )}
      </Field>
      {canEdit ? (
        <Button
          variant="secondary"
          onClick={() => void writeEffects({ ...effects, color: { brightness, contrast, saturation } })}
        >
          Apply color
        </Button>
      ) : null}

      <h3>Captions</h3>
      <p className="field-hint">{effects.captions ? `${effects.captions.preset} · ${effects.captions.cues.length} cues` : 'No captions on this clip'}</p>
      {canEdit ? (
        <Field label="Caption preset">
          {(id) => (
            <Select
              id={id}
              defaultValue={effects.captions?.preset ?? 'hormozi_pop'}
              onChange={(e) =>
                void commands.run('ApplyPrimitive', {
                  name: 'captions',
                  clipId: clip.id,
                  params: { preset: e.target.value as 'hormozi_pop' | 'clean_lower' },
                })
              }
            >
              <option value="hormozi_pop">Hormozi pop</option>
              <option value="clean_lower">Clean lower</option>
            </Select>
          )}
        </Field>
      ) : null}

      <h3>Audio</h3>
      <Field label="Gain (dB)">
        {(id) => (
          <input
            id={id}
            className="input"
            type="range"
            min={-40}
            max={12}
            step={1}
            disabled={!canEdit}
            value={gainDb}
            onChange={(e) => setGainDb(Number(e.target.value))}
          />
        )}
      </Field>
      {canEdit ? (
        <div className="inspector-actions">
          <Button variant="secondary" onClick={() => void writeEffects({ ...effects, audio: { ...effects.audio, gainDb } })}>
            Apply gain
          </Button>
          <Button
            variant="ghost"
            onClick={() => void commands.run('ApplyPrimitive', { name: 'duck', clipId: clip.id, params: { gainDb: -18 } })}
          >
            Duck under B-roll
          </Button>
        </div>
      ) : null}

      <h3>J / L cut</h3>
      <p className="field-hint">{clip.linkedClipId ? 'Linked picture and sound can lead or lag the cut.' : 'Link picture and sound with a J or L cut.'}</p>
      {canEdit ? (
        <div className="inspector-actions">
          <Button variant="ghost" onClick={() => void commands.run('SetJCut', { clipId: clip.id, lead: rationalSeconds(0.4) })}>
            J-cut
          </Button>
          <Button variant="ghost" onClick={() => void commands.run('SetLCut', { clipId: clip.id, lag: rationalSeconds(0.4) })}>
            L-cut
          </Button>
        </div>
      ) : null}

      {localAsset?.bindingStatus === 'missing' ? (
        <PropertiesPanel
          project={project}
          asset={null}
          localAsset={localAsset}
          mode="SIMPLE"
          canDelete={false}
          commands={commands}
          onDeleted={() => undefined}
          onLocalRelink={onLocalRelink}
        />
      ) : null}
    </section>
  );
}
