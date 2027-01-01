import { memo, type PointerEvent, useDeferredValue, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '../components/icons';
import { Button, Spinner } from '../components/primitives';
import type { SoundEffect } from '../../../media-local/src/sound-effects';
import type { Sticker } from '../../../media-local/src/stickers';
import type { LocalMediaAsset, LocalMediaKind } from '../platform';
import { useSession } from '../session';
import { fileSize, kindLabel, shortDuration } from './composition';
import { betaState, isHidden } from './beta';
import { IconButton, MenuButton, Tabs } from './controls';
import { CardShelf } from './CardShelf';
import { type EffectShelf, EffectShelves } from './EffectShelves';
import { MusicShelf } from './MusicShelf';
import { SoundShelf } from './SoundShelf';
import type { MusicTrack } from '../../../media-local/src/music';
import { useEditorView } from './simpleView';
import { StickerShelf } from './StickerShelf';
import type { Visuals } from './useVisuals';
import { StyleShelf } from '../project/StyleShelf';
import type { Voiceover } from '../voice/useVoiceover';
import { frameAt, useFilmFrames, useWaveform } from './mediaArtwork';
import { peakBetween } from './timelineArt';

/** In the simple view the other shelves are behind More. */
const MAIN: readonly string[] = ['files', 'music', 'text', 'filters'];
/** So few files need no search. */
const FEW_FILES = 8;

export const ASSET_DRAG_TYPE = 'application/x-acp-asset';

type Shelf = 'files' | 'music' | 'sounds' | 'stickers' | 'cards' | 'style' | EffectShelf;
const SHELVES: { id: Shelf; label: string; title: string; icon: IconName }[] = [
  { id: 'files', label: 'Files', title: 'Media', icon: 'film' },
  { id: 'music', label: 'Music', title: 'Music', icon: 'music' },
  { id: 'sounds', label: 'Sounds', title: 'Sound effects', icon: 'audio' },
  { id: 'text', label: 'Text', title: 'Text', icon: 'text' },
  { id: 'cards', label: 'Cards', title: 'Cards and marks', icon: 'card' },
  { id: 'stickers', label: 'Stickers', title: 'Stickers', icon: 'sticker' },
  { id: 'filters', label: 'Filters', title: 'Filters', icon: 'filter' },
  { id: 'transitions', label: 'Cuts', title: 'Transitions', icon: 'transition' },
  { id: 'effects', label: 'Effects', title: 'Effects', icon: 'effects' },
  { id: 'templates', label: 'Templates', title: 'Templates', icon: 'template' },
  { id: 'style', label: 'My style', title: 'My style', icon: 'sliders' },
];

type Filter = 'ALL' | LocalMediaKind;
type Sort = 'recent' | 'name' | 'duration' | 'size';

const SORTS: { id: Sort; label: string }[] = [
  { id: 'recent', label: 'Import order' },
  { id: 'name', label: 'Name' },
  { id: 'duration', label: 'Duration' },
  { id: 'size', label: 'File size' },
];

export function filterMedia(
  assets: LocalMediaAsset[],
  filter: Filter,
  search: string,
  sort: Sort,
): LocalMediaAsset[] {
  const needle = search.trim().toLowerCase();
  const shown = assets.filter(
    (asset) =>
      (filter === 'ALL' || asset.kind === filter) &&
      (!needle || asset.fileName.toLowerCase().includes(needle)),
  );
  if (sort === 'name')
    shown.sort((a, b) => a.fileName.localeCompare(b.fileName, undefined, { numeric: true }));
  if (sort === 'duration') shown.sort((a, b) => (b.durationSeconds ?? 0) - (a.durationSeconds ?? 0));
  if (sort === 'size') shown.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return shown;
}

export const MediaPool = memo(function MediaPool({
  assets,
  usedAssetIds,
  selectedId,
  importing,
  started,
  onSelect,
  onAdd,
  onRelink,
  onImport,
  onRecord,
  onDragAsset,
  onAddMusic,
  onAddSound,
  onAddSticker,
  visuals,
  voiceover,
}: {
  assets: LocalMediaAsset[];
  usedAssetIds: ReadonlySet<string>;
  selectedId: string | null;
  importing: boolean;
  /** Something was imported or made. */
  started: boolean;
  onSelect: (id: string) => void;
  onAdd: (asset: LocalMediaAsset) => void;
  onRelink: (assetId: string) => void;
  onImport: () => void;
  /** Missing where video cannot be recorded. */
  onRecord?: () => void;
  onDragAsset: (asset: LocalMediaAsset | null) => void;
  onAddMusic: (track: MusicTrack) => Promise<void>;
  onAddSound: (sound: SoundEffect) => Promise<void>;
  onAddSticker: (sticker: Sticker) => Promise<void>;
  visuals: Visuals;
  /** Null where a voice cannot be recorded. */
  voiceover: Voiceover | null;
}) {
  const { platform } = useSession();
  const [shelf, setShelf] = useState<Shelf>('files');
  const simple = useEditorView() === 'simple';
  const [more, setMore] = useState(false);
  const all = SHELVES.filter(({ id }) => id === 'files' || (!isHidden(`shelf:${id}`) && (id === 'music' ? platform.loadMusic : id === 'style' ? platform.projectTools : id === 'sounds' || id === 'stickers' ? platform.addLocalSound : platform.setLocalVisuals)));
  const less = simple && !more;
  /** A new project has one next step: a video. Everything else is still behind More. */
  const first = simple && !started;
  const shelves = less ? all.filter(({ id }) => id === shelf || (!first && MAIN.includes(id))) : all;
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const needle = useDeferredValue(search);
  const shown = useMemo(() => filterMedia(assets, filter, needle, sort), [assets, filter, needle, sort]);
  const count = (kind: LocalMediaKind) => assets.filter((asset) => asset.kind === kind).length;

  return (
    <section className="ed-panel ed-media" aria-label="Media">
      {all.length > 1 && !(first && less && shelf === 'files') ? (
        <div className="ed-shelves" role="group" aria-label="Show">
          {shelves.map((item) => (
            <button key={item.id} type="button" aria-pressed={shelf === item.id} onClick={() => setShelf(item.id)}>
              <Icon name={item.icon} size={16} />
              {item.label}
            </button>
          ))}
          {simple ? (
            <button type="button" aria-expanded={more} aria-label={more ? 'Fewer things to add' : 'More things to add'} onClick={() => setMore(!more)}>
              <Icon name="more" size={16} />
              {more ? 'Less' : 'More'}
            </button>
          ) : null}
        </div>
      ) : null}
      <header className="ed-panel-head">
        <h2>{SHELVES.find((item) => item.id === shelf)!.title}</h2>
        {betaState(`shelf:${shelf}`) ? <span className="ed-section-note">Experimental</span> : null}
        {shelf === 'files' && !(simple && assets.length === 0) ? (
          <>
            {onRecord && !less ? (
              <Button variant="secondary" onClick={onRecord}>
                <Icon name="camera" size={14} />
                Record
              </Button>
            ) : null}
            <Button variant="secondary" busy={importing} onClick={onImport}>
              {importing ? null : <Icon name="import" size={14} />}
              Import media
            </Button>
          </>
        ) : null}
      </header>
      {shelf === 'music' ? <MusicShelf onAdd={onAddMusic} /> : shelf === 'sounds' ? <SoundShelf onAdd={onAddSound} voiceover={voiceover} /> : shelf === 'stickers' ? <StickerShelf onAdd={onAddSticker} /> : shelf === 'cards' ? <CardShelf visuals={visuals} assets={assets} /> : shelf === 'style' ? <StyleShelf onApply={visuals.applyLook} onPlaceLogo={visuals.placeLogo} /> : shelf === 'files' ? null : <EffectShelves key={shelf} shelf={shelf} visuals={visuals} assets={assets} />}
      {assets.length > 0 && shelf === 'files' && !(less && assets.length <= FEW_FILES && filter === 'ALL' && !search) ? (
        <>
          <Tabs
            label="Media type"
            value={filter}
            onChange={setFilter}
            controls="media-items"
            tabs={[
              { id: 'ALL', label: 'All' },
              { id: 'VIDEO', label: 'Video', count: count('VIDEO') },
              { id: 'AUDIO', label: 'Audio', count: count('AUDIO') },
              { id: 'IMAGE', label: 'Images', count: count('IMAGE') },
            ]}
          />
          <div className="ed-media-tools">
            <label className="ed-search">
              <Icon name="search" size={14} />
              <input
                type="search"
                name="media-search"
                autoComplete="off"
                spellCheck={false}
                aria-label="Search media"
                placeholder="Search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <MenuButton
              label={`Sort: ${SORTS.find((item) => item.id === sort)!.label}`}
              align="end"
              items={SORTS.map((item) => ({
                label: item.label,
                checked: item.id === sort,
                onSelect: () => setSort(item.id),
              }))}
            >
              <Icon name="sort" />
            </MenuButton>
            <IconButton
              icon={view === 'grid' ? 'list' : 'grid'}
              label={view === 'grid' ? 'Show as list' : 'Show as grid'}
              onClick={() => setView((value) => (value === 'grid' ? 'list' : 'grid'))}
            />
          </div>
        </>
      ) : null}
      <div
        className="ed-media-scroll"
        hidden={shelf !== 'files'}
        id="media-items"
        role={assets.length > 0 ? 'tabpanel' : undefined}
        aria-label={assets.length > 0 ? 'Imported files' : undefined}
      >
        {assets.length === 0 ? (
          <div className="ed-empty">
            <Icon name="film" size={28} />
            <h3>{simple ? 'Start with a video' : 'No media yet'}</h3>
            <p>
              Import video, audio or images from this computer.{' '}
              {platform.kind === 'web'
                ? 'The browser keeps its own copy, so they are here when you come back. Nothing is uploaded.'
                : 'Files stay where they are; nothing is uploaded.'}
            </p>
            <Button variant="primary" busy={importing} onClick={onImport}>
              {simple ? 'Import a video' : 'Choose files'}
            </Button>
            {simple && onRecord ? (
              <Button variant="secondary" onClick={onRecord}>
                <Icon name="camera" size={14} />
                Record
              </Button>
            ) : null}
            {first && less ? (
              <button type="button" className="ed-select" aria-expanded={false} aria-label="More things to add" onClick={() => setMore(true)}>
                More
                <Icon name="chevronRight" size={12} />
              </button>
            ) : null}
          </div>
        ) : shown.length === 0 ? (
          <div className="ed-empty">
            <h3>No matching media</h3>
            <p>
              {needle
                ? `Nothing here is named “${needle}”.`
                : `This project has no ${filter === 'IMAGE' ? 'images' : kindLabel(filter as LocalMediaKind).toLowerCase()} files.`}
            </p>
            <Button
              variant="secondary"
              onClick={() => {
                setSearch('');
                setFilter('ALL');
              }}
            >
              Show all media
            </Button>
          </div>
        ) : (
          <ul className={view === 'grid' ? 'ed-media-grid' : 'ed-media-list'}>
            {shown.map((asset) => (
              <MediaItem
                key={asset.id}
                asset={asset}
                used={usedAssetIds.has(asset.id)}
                selected={asset.id === selectedId}
                onSelect={onSelect}
                onAdd={onAdd}
                onRelink={onRelink}
                onDragAsset={onDragAsset}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
});

const PROBLEM: Record<Exclude<LocalMediaAsset['bindingStatus'], 'available'>, string> = {
  missing: 'Missing',
  unreadable: 'Unreadable',
  unsupported: 'Unsupported',
};

const MediaItem = memo(function MediaItem({
  asset,
  used,
  selected,
  onSelect,
  onAdd,
  onRelink,
  onDragAsset,
}: {
  asset: LocalMediaAsset;
  used: boolean;
  selected: boolean;
  onSelect: (id: string) => void;
  onAdd: (asset: LocalMediaAsset) => void;
  onRelink: (assetId: string) => void;
  onDragAsset: (asset: LocalMediaAsset | null) => void;
}) {
  const online = asset.bindingStatus === 'available';
  return (
    <li
      className={`ed-media-item kind-${asset.kind.toLowerCase()}${selected ? ' is-selected' : ''}${online ? '' : ' is-offline'}`}
      draggable={online}
      onDragStart={(e) => {
        e.dataTransfer.setData(ASSET_DRAG_TYPE, asset.id);
        e.dataTransfer.effectAllowed = 'copy';
        onDragAsset(asset);
      }}
      onDragEnd={() => onDragAsset(null)}
    >
      <button
        type="button"
        className="ed-media-open"
        aria-pressed={selected}
        aria-label={`${asset.fileName}, ${kindLabel(asset.kind).toLowerCase()}${asset.durationSeconds ? `, ${shortDuration(asset.durationSeconds)}` : ''}${online ? '' : `, ${PROBLEM[asset.bindingStatus as 'missing'].toLowerCase()}`}`}
        title={asset.fileName}
        onClick={() => onSelect(asset.id)}
        onDoubleClick={() => online && onAdd(asset)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && selected && online) {
            e.preventDefault();
            onAdd(asset);
          }
        }}
      >
        <span className="ed-media-thumb">
          {online ? (
            <Artwork asset={asset} />
          ) : (
            <span className="media-fallback">{PROBLEM[asset.bindingStatus as 'missing']}</span>
          )}
          {asset.kind !== 'IMAGE' && asset.durationSeconds ? (
            <span className="ed-media-time">{shortDuration(asset.durationSeconds)}</span>
          ) : null}
          {used ? (
            <span className="ed-media-used" title="Used in the timeline">
              <Icon name="check" size={10} />
            </span>
          ) : null}
        </span>
        <span className="ed-media-name">{asset.fileName}</span>
        <span className="ed-media-detail">
          {[
            kindLabel(asset.kind),
            asset.width && asset.height ? `${asset.width} x ${asset.height}` : null,
            fileSize(asset.sizeBytes),
          ]
            .filter(Boolean)
            .join('  ')}
        </span>
      </button>
      {online ? (
        <button
          type="button"
          className="add-clip"
          aria-label={`Add ${asset.fileName} to timeline`}
          data-tip="Add to timeline"
          onClick={() => onAdd(asset)}
        >
          <Icon name="plus" size={14} />
        </button>
      ) : (
        <button
          type="button"
          className="ed-relink"
          aria-label={`Relink ${asset.fileName}`}
          onClick={() => onRelink(asset.id)}
        >
          Relink
        </button>
      )}
    </li>
  );
});

function Artwork({ asset }: { asset: LocalMediaAsset }) {
  if (asset.kind === 'IMAGE')
    return <img src={asset.previewUrl} alt="" width={160} height={90} loading="lazy" draggable={false} />;
  if (asset.kind === 'AUDIO') return <AudioArtwork asset={asset} />;
  return <VideoArtwork asset={asset} />;
}

/** Skims through sampled frames under the pointer; rests on a frame a little way in, past any fade from black. */
function VideoArtwork({ asset }: { asset: LocalMediaAsset }) {
  const { frames, loading } = useFilmFrames(asset);
  const picture = useRef<HTMLImageElement>(null);
  const duration = asset.durationSeconds ?? 0;
  const rest = frameAt(frames, Math.min(duration * 0.2, 3))?.url;
  if (!rest) {
    return (
      <span className="ed-media-pending">
        {loading ? <Spinner label="Reading frames" /> : <Icon name="film" size={20} />}
      </span>
    );
  }
  const skim = (e: PointerEvent<HTMLImageElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const frame = frameAt(frames, ((e.clientX - box.left) / box.width) * duration);
    if (frame && picture.current && picture.current.src !== frame.url) picture.current.src = frame.url;
  };
  return (
    <img
      ref={picture}
      src={rest}
      alt=""
      width={160}
      height={90}
      draggable={false}
      onPointerMove={skim}
      onPointerLeave={() => {
        if (picture.current) picture.current.src = rest;
      }}
    />
  );
}

const BARS = 32;

function AudioArtwork({ asset }: { asset: LocalMediaAsset }) {
  const waveform = useWaveform(asset);
  const bars = useMemo(() => {
    if (!waveform) return null;
    const step = waveform.durationSeconds / BARS;
    return Array.from({ length: BARS }, (_, i) =>
      peakBetween(waveform.peaks, waveform.durationSeconds, i * step, (i + 1) * step),
    );
  }, [waveform]);
  if (!bars)
    return (
      <span className="ed-media-pending">
        <Icon name="audio" size={20} />
      </span>
    );
  return (
    <svg
      className="ed-media-wave"
      viewBox={`0 0 ${BARS * 4} 60`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {bars.map((level, i) => {
        const height = Math.max(1.5, level * 48);
        return <rect key={i} x={i * 4 + 1} y={30 - height / 2} width={2} height={height} />;
      })}
    </svg>
  );
}
