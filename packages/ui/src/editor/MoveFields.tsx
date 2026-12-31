import type { ClipEffects } from '@acp/contracts';
import { DEFAULT_MOVE_SECONDS, LOOPS, MOVES } from '../../../media-local/src/moves';
import { Section, SliderField } from './Inspector';
import { withMove } from './keyframes';

export function MoveFields({ effects, longest, onPreview, onCommit }: { effects: ClipEffects; longest: number; onPreview: (change: (now: ClipEffects) => ClipEffects) => void; onCommit: () => void }) {
  const { moves } = effects;
  const choose = (part: 'in' | 'out' | 'loop', id: string | null) => {
    onPreview((now) => withMove(now, part, id));
    onCommit();
  };
  const reset = () => {
    onPreview(({ moves: _moves, ...now }) => now);
    onCommit();
  };
  return (
    <Section title="Come in and go out" onReset={moves ? reset : null}>
      {(
        [
          ['in', 'Comes in', 'Coming in takes', MOVES],
          ['out', 'Goes out', 'Going out takes', MOVES],
          ['loop', 'In between', '', LOOPS],
        ] as const
      ).map(([part, label, length, items]) => {
        const chosen = part === 'loop' ? undefined : moves?.[part];
        const id = part === 'loop' ? moves?.loop : chosen?.id;
        return (
          <div key={part}>
            <div className="ed-row">
              <span>{label}</span>
              <select className="ed-select" aria-label={label} value={id ?? ''} onChange={(e) => choose(part, e.target.value || null)}>
                <option value="">{part === 'loop' ? 'Stays still' : 'Just there'}</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            {part !== 'loop' && chosen ? (
              <SliderField
                label={length}
                unit="s"
                min={0.1}
                max={Math.max(0.2, longest)}
                step={0.1}
                value={Number(chosen.seconds.toFixed(1))}
                origin={DEFAULT_MOVE_SECONDS}
                onPreview={(value) => onPreview((now) => ({ ...now, moves: { ...now.moves, [part]: { id: now.moves?.[part]?.id ?? chosen.id, seconds: value } } }))}
                onCommit={onCommit}
              />
            ) : null}
          </div>
        );
      })}
      {effects.layout ? null : <p className="ed-hint">The clip becomes a picture on top when you choose one, without its transition, movement, blur or dark edges.</p>}
    </Section>
  );
}
