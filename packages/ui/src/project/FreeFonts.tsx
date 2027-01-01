import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FreeFont, FreeFontKind } from '../../../media-local/src/free-fonts';
import { Button } from '../components/primitives';
import { useSession } from '../session';
import { useStyleChange, useStyleKit } from './useStyle';

const AT_ONCE = 60;
type Catalogue = typeof import('../../../media-local/src/free-fonts');

/** The usual weight, or the nearest one it has. */
const nearest = (weights: readonly number[], wanted: number) => [...weights].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))[0]!;
const familyOf = (id: string, weight: number) => `free ${id} ${weight}`;
const drawn = new Set<string>();

/** Thousands of free fonts. A font is downloaded when its row is seen, and kept when it is chosen. */
export function FreeFonts({ onPick }: { onPick: (fontId: string) => void }) {
  const { projectTools } = useSession().platform;
  const [list, setList] = useState<Catalogue | null>(null);
  const [open, setOpen] = useState(false);
  const read = useCallback((id: string, weight: number) => projectTools!.freeFont!(id, weight), [projectTools]);
  if (!projectTools?.freeFont) return null;
  if (open && list) return <FontList list={list} read={read} onPick={onPick} onClose={() => setOpen(false)} />;
  return (
    <Button
      variant="secondary"
      busy={open}
      onClick={() => {
        setOpen(true);
        void import('../../../media-local/src/free-fonts').then(setList, () => setOpen(false));
      }}
    >
      Find more free fonts
    </Button>
  );
}

function FontList({ list, read, onPick, onClose }: { list: Catalogue; read: (id: string, weight: number) => Promise<Uint8Array<ArrayBuffer>>; onPick: (fontId: string) => void; onClose: () => void }) {
  const id = useId();
  const change = useStyleChange();
  const { ownFonts } = useStyleKit();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<FreeFontKind | ''>('');
  const [weight, setWeight] = useState(400);
  const [count, setCount] = useState(AT_ONCE);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const rows = useRef<HTMLDivElement>(null);
  const found = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return list.freeFonts().filter((font) => (!kind || font.kind === kind) && font.family.toLowerCase().includes(wanted));
  }, [list, search, kind]);
  const shown = found.slice(0, count);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        const { font, weight: wanted } = (target as HTMLElement).dataset;
        const family = familyOf(font!, Number(wanted));
        if (!isIntersecting || drawn.has(family)) continue;
        drawn.add(family);
        read(font!, Number(wanted))
          .then((data) => new FontFace(family, data).load())
          .then((face) => document.fonts.add(face))
          // Its name stays readable in the usual letters.
          .catch(() => drawn.delete(family));
      }
    });
    for (const node of rows.current?.querySelectorAll('[data-font]') ?? []) observer.observe(node);
    return () => observer.disconnect();
  }, [shown.length, found, weight, read]);

  const choose = async (font: FreeFont, wanted: number) => {
    setBusy(font.id);
    setProblem(null);
    try {
      const before = new Set(ownFonts.map((item) => item.id));
      const kit = await change.mutateAsync({ type: 'addFont', data: await read(font.id, wanted) });
      const added = kit.ownFonts.find((item) => !before.has(item.id));
      if (added) onPick(added.id);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That font could not be added.');
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="free-fonts" aria-label="Free fonts">
      <div className="ed-row">
        <label htmlFor={`${id}-search`}>Find a font</label>
        <input id={`${id}-search`} type="search" value={search} placeholder="Name" onChange={(e) => (setSearch(e.target.value), setCount(AT_ONCE))} />
      </div>
      <div className="ed-chips" role="group" aria-label="Kind of font">
        {[{ id: '' as const, label: 'All' }, ...list.FREE_FONT_KINDS].map((item) => (
          <button key={item.id} type="button" aria-pressed={kind === item.id} onClick={() => (setKind(item.id), setCount(AT_ONCE))}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="ed-row">
        <label htmlFor={`${id}-weight`}>Thickness</label>
        <select id={`${id}-weight`} className="ed-select" value={weight} onChange={(e) => setWeight(Number(e.target.value))}>
          <option value={200}>Thin</option>
          <option value={400}>Usual</option>
          <option value={700}>Bold</option>
          <option value={900}>Heavy</option>
        </select>
      </div>
      {problem ? <p role="alert">{problem}</p> : null}
      <div ref={rows} className="ed-fonts free-fonts-list" role="group" aria-label={`${found.length} fonts`}>
        {shown.map((font) => {
          const own = nearest(font.weights, weight);
          return (
            <button key={font.id} type="button" data-font={font.id} data-weight={own} disabled={busy !== null} aria-busy={busy === font.id} title={font.family} style={{ fontFamily: `"${familyOf(font.id, own)}", sans-serif` }} onClick={() => void choose(font, own)}>
              {font.family}
            </button>
          );
        })}
      </div>
      {found.length === 0 ? <p className="ed-hint">No font has that name.</p> : null}
      {found.length > count ? (
        <Button variant="secondary" onClick={() => setCount(count + AT_ONCE)}>
          Show more of {found.length}
        </Button>
      ) : null}
      <p className="ed-hint">All of these may be used in your videos. They are downloaded from Fontsource when you see them here, and the ones you choose stay on this computer.</p>
      <Button variant="secondary" onClick={onClose}>
        Close the list
      </Button>
    </section>
  );
}
