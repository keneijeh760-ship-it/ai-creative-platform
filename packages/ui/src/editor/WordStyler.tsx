import type { TextMark } from '@acp/contracts';
import { useEffect, useId, useRef, useState } from 'react';
import { wordsOf } from '../../../media-local/src/frame-layout';
import { Button } from '../components/primitives';
import { useBrandFonts } from '../project/useStyle';
import { ColorField } from './TextStyleFields';
import { looksOf, markWords, type WordLook } from './wordMarks';

const SIZES = [['Small', 0.7], ['Normal', 1], ['Large', 1.4], ['Huge', 2]] as const;

/** Select words, then change them. */
export function WordStyler({ text, marks, color, onChange }: { text: string; marks: TextMark[] | undefined; color: string; onChange: (marks: TextMark[] | undefined) => void }) {
  const id = useId();
  const fonts = useBrandFonts();
  const words = wordsOf(text);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(new Set());
  /** A color that is still being picked. */
  const [picking, setPicking] = useState<string | null>(null);
  const picked = useRef<string | null>(null);
  // Another number of words means that the numbers of the selected ones no longer fit.
  useEffect(() => setChosen(new Set()), [words.length]);
  const looks = looksOf(text, marks);
  const first = looks[[...chosen].sort((a, b) => a - b)[0] ?? -1] ?? {};
  const apply = (look: WordLook | null) => onChange(markWords(text, marks, chosen, look));
  return (
    <div className="ed-words">
      <p className="ed-hint">Select words, then change them.</p>
      <Button variant="secondary" onClick={() => setChosen(chosen.size === words.length ? new Set() : new Set(words.keys()))}>
        {chosen.size === words.length ? 'Select none' : 'Select all words'}
      </Button>
      <div role="group" aria-label="Words">
        {words.map((word, i) => (
          <button
            // The same word can be there twice, so its place is what tells it apart.
            key={i}
            type="button"
            aria-pressed={chosen.has(i)}
            style={{ color: looks[i]!.color, fontWeight: looks[i]!.font || looks[i]!.size ? 700 : undefined }}
            onClick={() =>
              setChosen((now) => {
                const next = new Set(now);
                if (!next.delete(i)) next.add(i);
                return next;
              })
            }
          >
            {word}
          </button>
        ))}
      </div>
      {chosen.size > 0 ? (
        <>
          <ColorField
            label="Color of these words"
            value={picking ?? first.color ?? color}
            onPreview={(next) => setPicking((picked.current = next))}
            onCommit={() => {
              if (picked.current) apply({ color: picked.current });
              picked.current = null;
              setPicking(null);
            }}
          />
          <div className="ed-row">
            <label htmlFor={`${id}-font`}>Font of these words</label>
            <select id={`${id}-font`} className="ed-select" value={first.font ?? ''} onChange={(e) => apply({ font: e.target.value || undefined })}>
              <option value="">Same as the text</option>
              {fonts.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.label}
                </option>
              ))}
            </select>
          </div>
          <div className="ed-row">
            <span>Size of these words</span>
            <span className="ed-choice" role="group" aria-label="Size of these words">
              {SIZES.map(([label, size]) => (
                <button key={label} type="button" aria-pressed={(first.size ?? 1) === size} onClick={() => apply({ size: size === 1 ? undefined : size })}>
                  {label}
                </button>
              ))}
            </span>
          </div>
          <Button variant="secondary" onClick={() => apply(null)}>
            Make these words plain
          </Button>
        </>
      ) : null}
    </div>
  );
}
