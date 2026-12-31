import type { CompositionView, TextGraphic, TextStyle, TextTitle } from '@acp/contracts';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { textFont } from '../../../media-local/src/frame-layout';
import { BULLETS, cardOfGraphic, inkOn, itemTimes, markOfGraphic, MOST_LIST_ITEMS } from '../../../media-local/src/graphics';
import { Button } from '../components/primitives';
import { framesPerSecond } from './composition';
import { IconButton } from './controls';
import { Section, SliderField, TimeField } from './Inspector';
import type { LiveValue } from './playback';
import type { LiveEffects } from './ProgramMonitor';
import { useBrandFonts } from '../project/useStyle';
import { ColorField, PositionFields } from './TextStyleFields';
import type { Visuals } from './useVisuals';

const MOST_LETTERS = 300;
const percent = (share: number) => Math.round(share * 100);
const tenth = (seconds: number) => Math.round(seconds * 10) / 10;

/** What each card starts out with where nothing is stored. */
const COLORS: Record<string, { color: string; accent: string; opacity: number; panel: string; second: string }> = {
  list: { color: '#111111', accent: '#ffe14d', opacity: 0.72, panel: 'Panel color', second: 'Number color' },
  quote: { color: '#ffffff', accent: '#ffe14d', opacity: 1, panel: 'Bubble color', second: 'Line color' },
  counter: { color: '#111111', accent: '#ffe14d', opacity: 0.8, panel: 'Panel color', second: 'Number color' },
  compare: { color: '#3a3a42', accent: '#ffe14d', opacity: 1, panel: 'First color', second: 'Second color' },
  step: { color: '#ffffff', accent: '#ffe14d', opacity: 1, panel: 'Panel color', second: 'Circle color' },
  name: { color: '#111111', accent: '#ffe14d', opacity: 0.85, panel: 'Panel color', second: 'Line color' },
};

/** Everything about one card or mark. Takes the place of the inspector while it is selected. */
export function GraphicInspector({
  title,
  composition,
  duration,
  live,
  visuals,
}: {
  title: TextTitle & { graphic: TextGraphic };
  composition: CompositionView;
  duration: number;
  live: LiveValue<LiveEffects>;
  visuals: Visuals;
}) {
  const id = useId();
  const fonts = useBrandFonts();
  const fps = framesPerSecond(composition);
  const { updateTitle, titles } = visuals;
  const [draft, setDraft] = useState<typeof title | null>(null);
  const latest = useRef<typeof title | null>(null);
  const now = draft ?? title;
  const { graphic } = now;
  const style = now.style ?? {};
  useEffect(() => () => live.set(null), [live]);

  const preview = useCallback(
    (part: { text?: string; style?: TextStyle; graphic?: TextGraphic }) => {
      const next = { ...(latest.current ?? title), ...part };
      latest.current = next;
      setDraft(next);
      if (next.text.trim()) live.set({ titles: titles.map((item) => (item.id === next.id ? next : item)) });
    },
    [live, title, titles],
  );
  const commit = useCallback(async () => {
    const next = latest.current;
    if (!next) return;
    // The first line has to stay, or the others would move up into its place.
    const text = next.text.split('\n')[0]!.trim() ? next.text : [title.text.split('\n')[0], ...next.text.split('\n').slice(1)].join('\n');
    await updateTitle(title.id, { text, style: next.style, graphic: next.graphic });
    // Something else may have been changed while this was saved.
    if (latest.current !== next) return;
    latest.current = null;
    setDraft(null);
    live.set(null);
  }, [live, title, updateTitle]);
  const save = () => void commit();
  const change = (part: Partial<TextGraphic>) => preview({ graphic: { ...(latest.current ?? title).graphic, ...part } });
  const restyle = (part: Partial<TextStyle>) => preview({ style: { ...(latest.current ?? title).style, ...part } });

  const mark = markOfGraphic(graphic);
  const card = cardOfGraphic(graphic);
  const lines = now.text.split('\n');
  const setLine = (index: number, words: string) => {
    const next = Array.from({ length: Math.max(lines.length, index + 1) }, (_, i) => (i === index ? words : (lines[i] ?? '')));
    if (next.join('\n').length <= MOST_LETTERS) preview({ text: next.join('\n') });
  };
  const times = itemTimes(lines.length, title.durationSeconds, graphic.times);
  const setList = (items: { words: string; at: number }[]) => {
    preview({ text: items.map(({ words }) => words).join('\n'), graphic: { ...graphic, times: items.map(({ at }) => tenth(at)) } });
    save();
  };
  const items = lines.map((words, i) => ({ words, at: times[i]! }));
  /** An item without words is taken out, together with its time. */
  const saveList = () => (items.some(({ words }) => !words.trim()) && items.some(({ words }) => words.trim()) ? setList(items.filter(({ words }) => words.trim())) : save());
  const after = (label: string, index: number) => (
    <SliderField
      label={label}
      unit="s"
      min={0}
      max={Math.max(1, Math.floor(title.durationSeconds * 10) / 10)}
      step={0.1}
      value={tenth(graphic.id === 'compare' ? (graphic.times?.[index] ?? [0, 0.7][index]!) : times[index]!)}
      origin={0}
      onPreview={(value) => {
        const all = graphic.id === 'compare' ? [graphic.times?.[0] ?? 0, graphic.times?.[1] ?? 0.7] : times.map(tenth);
        change({ times: all.map((time, i) => (i === index ? value : time)) });
      }}
      onCommit={save}
    />
  );
  const colors = COLORS[graphic.id];
  const name = mark?.label ?? card?.label ?? 'Graphic';

  return (
    <section className="ed-panel ed-inspector" aria-label={name}>
      <header className="ed-panel-head">
        <h2>{name}</h2>
        <IconButton icon="close" label={`Close ${name.toLowerCase()}`} onClick={() => visuals.selectTitle(null)} />
      </header>
      <div className="ed-inspector-body">
        {!mark && !card ? <p className="ed-hint">This was made in a newer version of the app, so it is not drawn here.</p> : null}
        {card?.fields ? (
          <Section title="Words">
            {card.fields.map((label, i) => (
              <div key={label} className="ed-card-words">
                <label htmlFor={`${id}-${i}`}>{label}</label>
                <input id={`${id}-${i}`} type="text" value={lines[i] ?? ''} onChange={(e) => setLine(i, e.target.value)} onBlur={save} />
              </div>
            ))}
            {graphic.id === 'compare' ? after('Second side comes after', 1) : null}
          </Section>
        ) : null}
        {card?.id === 'list' ? (
          <Section title="Items">
            {items.map((_, i) => (
              <div key={i} className="ed-card-words">
                <label htmlFor={`${id}-${i}`}>Item {i + 1}</label>
                <span>
                  <input id={`${id}-${i}`} type="text" value={lines[i]} onChange={(e) => setLine(i, e.target.value)} onBlur={saveList} />
                  <IconButton icon="close" label={`Remove item ${i + 1}`} disabled={items.length < 2} onClick={() => setList(items.filter((_item, k) => k !== i))} />
                </span>
                {after(`Item ${i + 1} comes after`, i)}
              </div>
            ))}
            <Button
              variant="secondary"
              disabled={items.length >= MOST_LIST_ITEMS || now.text.length > MOST_LETTERS - 10}
              onClick={() => setList([...items, { words: 'Next item', at: Math.min(items.at(-1)!.at + 1, Math.max(0, title.durationSeconds - 0.5)) }])}
            >
              Add an item
            </Button>
            <div className="ed-row">
              <label htmlFor={`${id}-bullets`}>In front of each item</label>
              <select
                id={`${id}-bullets`}
                className="ed-select"
                value={graphic.bullets ?? 'number'}
                onChange={(e) => {
                  change({ bullets: e.target.value });
                  save();
                }}
              >
                {BULLETS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </Section>
        ) : null}
        <Section title="Look">
          <SliderField label="Size" unit="%" min={40} max={400} step={5} value={percent(style.size ?? 1)} origin={100} onPreview={(value) => restyle({ size: value / 100 })} onCommit={save} />
          {mark ? (
            <>
              <ColorField label="Color" value={graphic.color ?? '#ffe14d'} onPreview={(color) => change({ color })} onCommit={save} />
              <SliderField label="Thickness" unit="%" min={25} max={400} step={5} value={percent(graphic.thickness ?? 1)} origin={100} onPreview={(value) => change({ thickness: value / 100 })} onCommit={save} />
              <SliderField label="Width" unit="%" min={20} max={300} step={5} value={percent(graphic.width ?? 1)} origin={100} onPreview={(value) => change({ width: value / 100 })} onCommit={save} />
              <SliderField label="Height" unit="%" min={20} max={300} step={5} value={percent(graphic.height ?? 1)} origin={100} onPreview={(value) => change({ height: value / 100 })} onCommit={save} />
              <SliderField label="Turn" unit="°" min={-180} max={180} step={1} value={Math.round(graphic.angle ?? 0)} origin={0} onPreview={(angle) => change({ angle })} onCommit={save} />
            </>
          ) : null}
          {colors ? (
            <>
              <div className="ed-row">
                <label htmlFor={`${id}-font`}>Font</label>
                <select
                  id={`${id}-font`}
                  className="ed-select"
                  value={textFont(style.font).id}
                  onChange={(e) => {
                    restyle({ font: e.target.value });
                    save();
                  }}
                >
                  {fonts.map((font) => (
                    <option key={font.id} value={font.id}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </div>
              <ColorField label="Word color" value={style.color ?? inkOn(graphic.color ?? colors.color)} onPreview={(color) => restyle({ color })} onCommit={save} />
              <ColorField label={colors.panel} value={graphic.color ?? colors.color} onPreview={(color) => change({ color })} onCommit={save} />
              <SliderField label="Panel strength" unit="%" min={0} max={100} step={5} value={percent(graphic.opacity ?? colors.opacity)} origin={0} onPreview={(value) => change({ opacity: value / 100 })} onCommit={save} />
              <ColorField label={colors.second} value={graphic.accent ?? colors.accent} onPreview={(accent) => change({ accent })} onCommit={save} />
            </>
          ) : null}
          {graphic.id === 'list' || graphic.id === 'quote' || graphic.id === 'compare' ? (
            <SliderField label="Width" unit="%" min={20} max={300} step={5} value={percent(graphic.width ?? 1)} origin={100} onPreview={(value) => change({ width: value / 100 })} onCommit={save} />
          ) : null}
        </Section>
        <Section title="Position">
          <PositionFields style={style} onPreview={(next) => preview({ style: next })} onCommit={save} />
        </Section>
        <Section title="Timing">
          {mark || graphic.id === 'counter' ? (
            <SliderField
              label={mark ? 'Drawing time' : 'Counting time'}
              unit="s"
              min={0}
              max={10}
              step={0.1}
              value={tenth(graphic.drawSeconds ?? (mark ? 0.6 : 1.2))}
              origin={0}
              onPreview={(drawSeconds) => change({ drawSeconds })}
              onCommit={save}
            />
          ) : null}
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
              if (seconds < 0.1) return 'It needs at least a tenth of a second.';
              if (seconds > 3600) return 'It can stay for an hour at most.';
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
            Delete
          </Button>
        </div>
      </div>
    </section>
  );
}
