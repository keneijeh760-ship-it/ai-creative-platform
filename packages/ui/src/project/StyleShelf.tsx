import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { textFont } from '../../../media-local/src/frame-layout';
import { Button } from '../components/primitives';
import { IconButton } from '../editor/controls';
import { useFontsInView } from '../editor/TextStyleFields';
import { describeError } from '../errors';
import { useSession } from '../session';
import { CORNERS } from './savedLooks';
import type { LogoCorner, SavedLook, StyleKit } from './types';
import { useBrandFonts, useStyleChange, useStyleKit } from './useStyle';

const MOST_COLORS = 6;

/** What the user keeps for all projects: looks, and the logo, colors and fonts of the brand. */
export function StyleShelf({ onApply, onPlaceLogo }: { onApply: (look: SavedLook) => void; onPlaceLogo: (corner: LogoCorner) => void }) {
  const kit = useStyleKit();
  const change = useStyleChange();
  return (
    <div className="ed-media-scroll ed-shelf">
      {change.isError ? (
        <p className="ed-hint" role="alert">
          {describeError(change.error)}
        </p>
      ) : null}
      <LogoSection logo={kit.logo} change={change} onPlace={onPlaceLogo} />
      <BrandSection kit={kit} change={change} />
      <OwnFontSection kit={kit} change={change} />
      <LookSection kind="clip" title="My looks" empty="Select a clip, open Effects on the right, then choose Save this look." kit={kit} change={change} onApply={onApply} />
      <LookSection kind="text" title="My text styles" empty="Select a text, then choose Save this text style." kit={kit} change={change} onApply={onApply} />
      <p className="ed-hint">All of this is here in every project.</p>
    </div>
  );
}

type Change = ReturnType<typeof useStyleChange>;

function LogoSection({ logo, change, onPlace }: { logo: StyleKit['logo']; change: Change; onPlace: (corner: LogoCorner) => void }) {
  const { projectTools } = useSession().platform;
  const input = useRef<HTMLInputElement>(null);
  const picture = useQuery({ queryKey: ['style-logo', logo?.key], queryFn: () => projectTools!.logo(), enabled: Boolean(logo && projectTools) });
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) return setUrl(null);
    const next = URL.createObjectURL(new Blob([picture.data]));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [picture.data]);
  const choose = async (file: File | undefined) => {
    if (file) change.mutate({ type: 'setLogo', fileName: file.name, data: new Uint8Array(await file.arrayBuffer()) });
  };
  return (
    <section aria-label="Logo">
      <h3>Logo</h3>
      {logo ? (
        <>
          <div className="style-logo">
            {url ? <img src={url} alt={`Your logo, ${logo.fileName}`} /> : null}
            <Button variant="ghost" onClick={() => change.mutate({ type: 'removeLogo' })}>
              Remove
            </Button>
          </div>
          <p className="ed-hint">Put it on the whole video:</p>
          <div className="style-corners" role="group" aria-label="Put the logo in a corner">
            {CORNERS.map((corner) => (
              <Button key={corner.id} onClick={() => onPlace(corner.id)}>
                {corner.label}
              </Button>
            ))}
          </div>
        </>
      ) : null}
      <input
        ref={input}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        aria-label="Logo picture"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Button variant="secondary" busy={change.isPending && change.variables.type === 'setLogo'} onClick={() => input.current?.click()}>
        {logo ? 'Choose another logo' : 'Choose a logo'}
      </Button>
    </section>
  );
}

function BrandSection({ kit, change }: { kit: StyleKit; change: Change }) {
  const [color, setColor] = useState('#e0218a');
  const { colors, fonts } = kit;
  const choices = useBrandFonts();
  const save = (part: { colors?: string[]; fonts?: string[] }) => change.mutate({ type: 'setBrand', colors, fonts, ...part });
  const full = colors.length >= MOST_COLORS;
  return (
    <section aria-label="Brand">
      <h3>Colors</h3>
      <p className="ed-hint">Up to {MOST_COLORS}. They come first wherever you choose a color.</p>
      {colors.length > 0 ? (
        <ul className="style-colors">
          {colors.map((item) => (
            <li key={item} style={{ '--swatch': item } as CSSProperties}>
              <span>{item}</span>
              <IconButton icon="close" size={12} label={`Remove ${item}`} onClick={() => save({ colors: colors.filter((other) => other !== item) })} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="style-add">
        <input type="color" aria-label="New brand color" value={color} disabled={full} onChange={(e) => setColor(e.target.value)} />
        <Button variant="secondary" disabled={full || colors.includes(color) || change.isPending} onClick={() => save({ colors: [...colors, color] })}>
          Add color
        </Button>
      </div>
      <h3>Fonts</h3>
      {[0, 1].map((place) => (
        <div key={place} className="ed-row">
          <label htmlFor={`brand-font-${place}`}>{place === 0 ? 'First font' : 'Second font'}</label>
          <select
            id={`brand-font-${place}`}
            className="ed-select"
            value={fonts[place] ?? ''}
            disabled={place > fonts.length}
            onChange={(e) => save({ fonts: [0, 1].map((at) => (at === place ? e.target.value : (fonts[at] ?? ''))).filter(Boolean) })}
          >
            <option value="">None</option>
            {choices.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
        </div>
      ))}
    </section>
  );
}

function OwnFontSection({ kit, change }: { kit: StyleKit; change: Change }) {
  const input = useRef<HTMLInputElement>(null);
  const fonts = kit.ownFonts.filter((font) => !font.removed);
  const list = useFontsInView<HTMLUListElement>(fonts.length);
  const choose = async (file: File | undefined) => {
    if (file) change.mutate({ type: 'addFont', data: new Uint8Array(await file.arrayBuffer()) });
  };
  return (
    <section aria-label="Your fonts">
      <h3>Your fonts</h3>
      {fonts.length > 0 ? (
        <ul ref={list} className="style-fonts">
          {fonts.map((font) => (
            <li key={font.id}>
              <span data-family={font.id} style={{ fontFamily: `"${font.id}"` }}>
                {font.label}
              </span>
              <IconButton icon="close" size={12} label={`Remove ${font.label}`} onClick={() => change.mutate({ type: 'removeFont', id: font.id })} />
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={input}
        type="file"
        hidden
        accept=".ttf,.otf"
        aria-label="Font file"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Button variant="secondary" busy={change.isPending && change.variables.type === 'addFont'} onClick={() => input.current?.click()}>
        Add a font file
      </Button>
      <p className="ed-hint">TTF or OTF. Only add a font you may use in your videos: many free fonts are for personal use only. Projects keep a font you remove here.</p>
    </section>
  );
}

function LookSection({ kind, title, empty, kit, change, onApply }: { kind: SavedLook['kind']; title: string; empty: string; kit: StyleKit; change: Change; onApply: (look: SavedLook) => void }) {
  const looks = useMemo(() => kit.looks.filter((look) => look.kind === kind), [kind, kit.looks]);
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {looks.length === 0 ? <p className="ed-hint">{empty}</p> : <LookList key={looks.map((look) => look.id).join()} looks={looks} change={change} onApply={onApply} />}
    </section>
  );
}

function LookList({ looks, change, onApply }: { looks: SavedLook[]; change: Change; onApply: (look: SavedLook) => void }) {
  const list = useFontsInView<HTMLUListElement>();
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
    <ul ref={list} className="style-looks">
      {looks.map((look) => {
        const font = look.kind === 'text' ? textFont(look.style.font) : null;
        return (
          <li key={look.id}>
            {renaming === look.id ? (
              <input
                className="ed-inline-input"
                aria-label={`New name for ${look.name}`}
                defaultValue={look.name}
                maxLength={60}
                autoFocus
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  setRenaming(null);
                  const name = e.target.value.trim();
                  if (name && name !== look.name) change.mutate({ type: 'renameLook', id: look.id, name });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.currentTarget.value = look.name;
                  if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
                }}
              />
            ) : (
              <button type="button" className="style-look" aria-label={`Use ${look.name}`} data-family={font?.family} style={font ? { fontFamily: `"${font.family}"`, fontWeight: font.weight } : undefined} onClick={() => onApply(look)}>
                {look.name}
              </button>
            )}
            <IconButton icon="edit" size={14} label={`Rename ${look.name}`} onClick={() => setRenaming(look.id)} />
            <IconButton icon="trash" size={14} label={`Delete ${look.name}`} onClick={() => change.mutate({ type: 'removeLook', id: look.id })} />
          </li>
        );
      })}
    </ul>
  );
}
