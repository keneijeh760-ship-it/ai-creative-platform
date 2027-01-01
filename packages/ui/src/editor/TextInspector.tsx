import type { CompositionView, TextStyle, TextTitle } from '@acp/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../components/primitives';
import { cutoutOf } from '../../../media-local/src/cutout';
import { framesPerSecond } from './composition';
import { IconButton } from './controls';
import { SaveLook } from '../project/SaveLook';
import { Section, TimeField } from './Inspector';
import type { LiveValue } from './playback';
import type { LiveEffects } from './ProgramMonitor';
import { PositionFields, TextStyleFields } from './TextStyleFields';
import type { Visuals } from './useVisuals';
import { moveMarks } from './wordMarks';
import { WordStyler } from './WordStyler';

/** Everything about one text on the video. Takes the place of the inspector while the text is selected. */
export function TextInspector({
  title,
  composition,
  duration,
  live,
  visuals,
}: {
  title: TextTitle;
  composition: CompositionView;
  duration: number;
  live: LiveValue<LiveEffects>;
  visuals: Visuals;
}) {
  const fps = framesPerSecond(composition);
  const { updateTitle, titles } = visuals;
  const [draft, setDraft] = useState<TextTitle | null>(null);
  const latest = useRef<TextTitle | null>(null);
  const now = draft ?? title;
  useEffect(() => () => live.set(null), [live]);

  const preview = useCallback(
    (part: Partial<TextTitle>) => {
      const next = { ...(latest.current ?? title), ...part };
      if (part.text !== undefined) next.marks = moveMarks(title.text, part.text, title.marks);
      latest.current = next;
      setDraft(next);
      if (next.text.trim()) live.set({ titles: titles.map((item) => (item.id === next.id ? next : item)) });
    },
    [live, title, titles],
  );
  const commit = useCallback(async () => {
    const next = latest.current;
    if (!next) return;
    const text = next.text.trim() || title.text;
    await updateTitle(title.id, { text, marks: moveMarks(title.text, text, title.marks), style: next.style, startSeconds: next.startSeconds, durationSeconds: next.durationSeconds });
    // Something else may have been changed while this was saved.
    if (latest.current !== next) return;
    latest.current = null;
    setDraft(null);
    live.set(null);
  }, [live, title, updateTitle]);
  const style = (next: TextStyle) => preview({ style: next });
  const person = composition.tracks.some((track) => track.kind === 'VIDEO' && !track.muted && track.clips.some((clip) => cutoutOf(clip.effects)));

  return (
    <section className="ed-panel ed-inspector" aria-label="Text">
      <header className="ed-panel-head">
        <h2>Text</h2>
        <IconButton icon="close" label="Close text" onClick={() => visuals.selectTitle(null)} />
      </header>
      <div className="ed-inspector-body">
        <textarea
          className="ed-title-text"
          rows={3}
          maxLength={300}
          aria-label="Text on the video"
          value={now.text}
          onChange={(e) => preview({ text: e.target.value })}
          onBlur={() => void commit()}
        />
        <Section title="Style">
          <TextStyleFields style={now.style ?? {}} preset="hormozi_pop" onPreview={style} onCommit={() => void commit()} />
        </Section>
        <Section title="Single words" used={Boolean(title.marks?.length)}>
          <WordStyler text={title.text} marks={title.marks} color={title.style?.color ?? '#ffffff'} onChange={(marks) => void updateTitle(title.id, { marks })} />
        </Section>
        <Section title="Position">
          <PositionFields style={now.style ?? {}} onPreview={style} onCommit={() => void commit()} />
          {person || title.behind ? (
            <label className="ed-check">
              <input type="checkbox" checked={title.behind ?? false} onChange={(e) => void updateTitle(title.id, { behind: e.target.checked || undefined })} />
              Behind the person
            </label>
          ) : null}
        </Section>
        <Section title="Timing">
          <TimeField
            label="Start"
            value={title.startSeconds}
            fps={fps}
            onCommit={(seconds) => {
              if (seconds >= duration) return 'The video ends before that.';
              void updateTitle(title.id, { startSeconds: seconds });
              return null;
            }}
          />
          <TimeField
            label="Duration"
            value={title.durationSeconds}
            fps={fps}
            onCommit={(seconds) => {
              if (seconds < 0.1) return 'Text needs at least a tenth of a second.';
              if (seconds > 3600) return 'Text can stay for an hour at most.';
              void updateTitle(title.id, { durationSeconds: seconds });
              return null;
            }}
          />
        </Section>
        <div className="cp-actions">
          <Button variant="secondary" onClick={() => void visuals.copyTitle(title.id)}>
            Duplicate
          </Button>
          <Button variant="secondary" onClick={() => void visuals.removeTitle(title.id)}>
            Delete text
          </Button>
        </div>
        <SaveLook label="Save this text style" look={{ kind: 'text', style: title.style ?? {} }} />
      </div>
    </section>
  );
}
