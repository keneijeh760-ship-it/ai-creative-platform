import { clipSpeed, type ClipView } from '@acp/contracts';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../components/primitives';
import { Rest, Section, SliderField } from './Inspector';
import { SpeedCurve } from './SpeedCurve';
import type { LocalEditorCommands } from './useLocalEditor';
import type { Visuals } from './useVisuals';

const PRESETS = [0.5, 1, 1.5, 2];

export function SpeedSection({ clip, picture, locked, visuals, commands }: { clip: ClipView; picture: boolean; locked: boolean; visuals: Visuals; commands: LocalEditorCommands }) {
  const speed = clipSpeed(clip);
  const [shown, setShown] = useState(speed);
  const latest = useRef(speed);
  useEffect(() => {
    latest.current = speed;
    setShown(speed);
  }, [speed]);
  const show = (next: number) => {
    latest.current = next;
    setShown(next);
  };
  const save = () => {
    const next = latest.current;
    if (next !== speed) void Promise.resolve(visuals.setSpeed(clip.id, next)).then((done) => done || show(speed));
  };
  const choose = (next: number) => {
    show(next);
    save();
  };
  if (speed === 0)
    return (
      <Section title="Speed" used>
        <p className="ed-hint">This is a held frame. Drag its edges on the timeline to make it longer or shorter.</p>
      </Section>
    );
  return (
    <Section title="Speed" used={speed !== 1 || Boolean(clip.effects?.retimed)} onReset={speed === 1 ? null : () => choose(1)}>
      <fieldset disabled={locked} className="ed-fieldset">
        <Rest>
        <div className="ed-row">
          <span>Speed</span>
          <span className="ed-choice" role="group" aria-label="Speed">
            {PRESETS.map((value) => (
              <button key={value} type="button" aria-pressed={shown === value} onClick={() => choose(value)}>
                {value}x
              </button>
            ))}
          </span>
        </div>
        </Rest>
        <SliderField label="Exact speed" unit="%" min={25} max={400} step={5} value={Math.round(shown * 100)} origin={100} onPreview={(value) => show(value / 100)} onCommit={save} />
        <p className="ed-hint">Voices keep their pitch. Clips after this one on the same track move along.</p>
        <Rest>
        {picture ? (
          <Button variant="secondary" onClick={() => void visuals.holdFrame(clip)}>
            Hold this frame
          </Button>
        ) : null}
        </Rest>
        <Rest used={Boolean(clip.effects?.retimed)}>
          <SpeedCurve clip={clip} locked={locked} commands={commands} />
        </Rest>
      </fieldset>
    </Section>
  );
}
