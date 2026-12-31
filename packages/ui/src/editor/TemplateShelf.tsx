import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useId, useMemo, useState } from 'react';
import { textFont } from '../../../media-local/src/frame-layout';
import { Icon } from '../components/icons';
import { Button } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { useSession } from '../session';
import { PictureChoice } from './CardShelf';
import { IconButton } from './controls';
import { FILL_TEMPLATES, type FillMusic, type FillTemplate, fillTemplate, MOST_PLACES, MOST_SAVED, savedTemplates, saveTemplates, templateFrom } from './fillTemplates';
import { TEMPLATES } from './templates';
import { useFontsInView } from './TextStyleFields';
import type { Visuals } from './useVisuals';

const secondsText = (seconds: number) => `${Number(seconds.toFixed(1))} seconds`;

/** Templates with places to fill in, those of this person, and styles for clips that are on the timeline already. */
export function TemplateShelf({ visuals, assets }: { visuals: Visuals; assets: LocalMediaAsset[] }) {
  const [open, setOpen] = useState<FillTemplate | null>(null);
  const [saved, setSaved] = useState(() => savedTemplates());
  const [name, setName] = useState('');
  const [problem, setProblem] = useState('');
  const samples = useFontsInView<HTMLUListElement>();
  const { composition } = visuals;
  const hasClips = composition?.tracks.some((track) => track.kind === 'VIDEO' && track.clips.length > 0);

  if (open) return <FillIn template={open} visuals={visuals} assets={assets} onClose={() => setOpen(null)} />;

  const store = (next: FillTemplate[]): boolean => {
    if (!saveTemplates(next)) {
      setProblem('There is no room to save that on this computer.');
      return false;
    }
    setProblem('');
    setSaved(next);
    return true;
  };
  const save = () => {
    const made = composition && templateFrom(composition, name.trim(), crypto.randomUUID());
    if (!made) return setProblem(`A template needs 1 to ${MOST_PLACES} clips on the main track.`);
    if (store([...saved, made])) setName('');
  };

  return (
    <div className="ed-media-scroll ed-shelf">
      <section aria-label="Fill in">
        <h3>Fill in</h3>
        <p className="ed-hint">Choose a template, then your clips. You get a finished timeline, and every part of it can be changed.</p>
        <ul className="ed-template-list">
          {FILL_TEMPLATES.map((template) => (
            <li key={template.id}>
              <Choice template={template} onOpen={setOpen} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Your templates">
        <h3>Your templates</h3>
        {saved.length > 0 ? (
          <ul className="ed-template-list">
            {saved.map((template) => (
              <li key={template.id} className="ed-template-own">
                <Choice template={template} onOpen={setOpen} />
                <IconButton icon="trash" label={`Delete the template ${template.label}`} onClick={() => store(saved.filter((item) => item.id !== template.id))} />
              </li>
            ))}
          </ul>
        ) : null}
        <p className="ed-hint">Save the lengths, looks and words of this timeline to use them again on this computer. Clips, captions, sound and pictures on top are not saved.</p>
        <form
          className="ed-template-save"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input type="text" aria-label="Name of the template" placeholder="Name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={!hasClips || !name.trim() || saved.length >= MOST_SAVED}>
            Save as template
          </Button>
        </form>
        <p className="ed-hint" role="status">
          {problem || (saved.length >= MOST_SAVED ? `You can keep ${MOST_SAVED} templates. Delete one to save another.` : '')}
        </p>
      </section>
      <section aria-label="Change the style">
        <h3>Change the style</h3>
        <p className="ed-hint">Gives your whole video one style: colors, movement, cuts and words. Your clips, sound and own text stay. Change any part afterwards.</p>
        <ul ref={samples} className="ed-template-list">
          {TEMPLATES.map((template) => {
            const { text, style } = template.texts[0]!;
            const font = textFont(style.font);
            return (
              <li key={template.id}>
                <button type="button" data-family={font.family} aria-label={`Use ${template.label}`} onClick={() => void visuals.applyTemplate(template)}>
                  <span
                    className="ed-text-sample"
                    style={
                      {
                        fontFamily: `"${font.family}"`,
                        fontWeight: font.weight,
                        color: style.color ?? '#fff',
                        textTransform: style.upperCase ? 'uppercase' : undefined,
                        '--edge': style.box ? 'transparent' : (style.outline?.color ?? '#000'),
                        '--box': style.box?.color ?? 'transparent',
                      } as CSSProperties
                    }
                  >
                    <span>{text}</span>
                  </span>
                  <strong>{template.label}</strong>
                  <span>{template.about}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** The places as blocks, as long as they are on the timeline. */
function Choice({ template, onOpen }: { template: FillTemplate; onOpen: (template: FillTemplate) => void }) {
  return (
    <button type="button" aria-label={`Fill in ${template.label}`} onClick={() => onOpen(template)}>
      <span className="ed-places" aria-hidden="true">
        {template.places.map((place, i) => (
          <span key={i} style={{ flexGrow: place.seconds }} />
        ))}
      </span>
      <strong>{template.label}</strong>
      <span>{template.about}</span>
      <span>
        {template.places.length} {template.places.length === 1 ? 'place' : 'places'}, {secondsText(template.places.reduce((sum, place) => sum + place.seconds, 0))}
      </span>
    </button>
  );
}

type Follow = 'no' | 'beat' | 'second';

function FillIn({ template, visuals, assets, onClose }: { template: FillTemplate; visuals: Visuals; assets: LocalMediaAsset[]; onClose: () => void }) {
  const id = useId();
  const { platform } = useSession();
  const { composition, projectId } = visuals;
  const [chosen, setChosen] = useState<string[]>([]);
  const [musicId, setMusicId] = useState('');
  const [follow, setFollow] = useState<Follow>('beat');
  const [keepSound, setKeepSound] = useState(true);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const online = assets.filter((asset) => asset.bindingStatus === 'available');
  const pictures = online.filter((asset) => asset.kind !== 'AUDIO');
  const songs = online.filter((asset) => asset.kind === 'AUDIO' && asset.durationSeconds);
  const now = chosen.flatMap((item) => pictures.find((asset) => asset.id === item) ?? []);
  const most = template.grows ? MOST_PLACES : template.places.length;
  const song = songs.find((asset) => asset.id === musicId);
  const beats = useQuery({
    queryKey: ['local-beats', musicId, song?.sha256],
    enabled: Boolean(song && platform.findLocalBeats),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: () => platform.findLocalBeats!(projectId, musicId),
  });
  const times = beats.data?.times;
  const finding = Boolean(song) && beats.isLoading;
  const music: FillMusic | null = song ? { assetId: song.id, durationSeconds: song.durationSeconds!, beats: follow === 'no' ? [] : (times ?? []), every: follow === 'second' ? 2 : 1 } : null;
  const hasClips = composition?.tracks.some((track) => track.clips.length > 0) ?? false;
  const options = { music, replace: replace && hasClips, keepSound: keepSound || !song };
  const planned = composition ? fillTemplate(template, now, composition, options) : null;
  const inUse = useMemo(() => new Map(chosen.map((item, i) => [item, i + 1])), [chosen]);

  const toggle = (item: string) => setChosen((list) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item].slice(0, most)));
  const move = (from: number, by: number) =>
    setChosen(() => {
      const list = now.map((asset) => asset.id);
      list.splice(from + by, 0, ...list.splice(from, 1));
      return list;
    });

  return (
    <div className="ed-media-scroll ed-shelf">
      <Button variant="secondary" onClick={onClose}>
        <Icon name="chevronLeft" size={14} />
        All templates
      </Button>
      <h3>{template.label}</h3>
      <p className="ed-hint">{template.about}.</p>
      {pictures.length === 0 ? (
        <p className="ed-hint">Import your videos and pictures under Files first.</p>
      ) : (
        <>
          <section aria-label="Your clips">
            <h3>Your clips</h3>
            <p className="ed-hint">
              Choose them in the order you want.{' '}
              {template.grows ? `This template has ${template.places.length} places and grows with more clips.` : `This template has ${template.places.length} ${template.places.length === 1 ? 'place' : 'places'}.`}
            </p>
            <div className="ed-stickers ed-grid-choice">
              {pictures.map((asset) => (
                <PictureChoice key={asset.id} asset={asset} place={inUse.get(asset.id) ?? 0} where="template" onToggle={() => toggle(asset.id)} />
              ))}
            </div>
            <Button variant="secondary" onClick={() => setChosen(now.length > 0 ? [] : pictures.slice(0, most).map((asset) => asset.id))}>
              {now.length > 0 ? 'Choose none' : 'Choose all'}
            </Button>
          </section>
          <section aria-label="Order">
            <ol className="ed-place-list">
              {(template.grows && now.length > template.places.length ? now : template.places).map((_, i) => (
                <li key={i}>
                  <span>
                    <strong>{now[i]?.fileName ?? 'Empty'}</strong>
                    {template.places[i]?.hint ? <span>{template.places[i]!.hint}</span> : null}
                  </span>
                  {now[i] ? (
                    <>
                      <IconButton icon="chevronLeft" className="ed-place-up" label={`Move ${now[i]!.fileName} earlier`} disabled={i === 0} onClick={() => move(i, -1)} />
                      <IconButton icon="chevronDown" label={`Move ${now[i]!.fileName} later`} disabled={i >= now.length - 1} onClick={() => move(i, 1)} />
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
          </section>
          <section aria-label="Music">
            <h3>Music</h3>
            {songs.length === 0 ? (
              <p className="ed-hint">Import a music file under Files to put it under the video. No music comes with a template.</p>
            ) : (
              <>
                <div className="ed-row">
                  <label htmlFor={`${id}-music`}>File</label>
                  <select id={`${id}-music`} className="ed-select" value={song ? musicId : ''} onChange={(e) => setMusicId(e.target.value)}>
                    <option value="">No music</option>
                    {songs.map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.fileName}
                      </option>
                    ))}
                  </select>
                </div>
                {song && platform.findLocalBeats ? (
                  finding ? (
                    <p className="ed-hint" role="status">
                      Finding the beat…
                    </p>
                  ) : times?.length ? (
                    <div className="ed-row">
                      <label htmlFor={`${id}-follow`}>Change the picture</label>
                      <select id={`${id}-follow`} className="ed-select" value={follow} onChange={(e) => setFollow(e.target.value as Follow)}>
                        <option value="beat">On every beat</option>
                        <option value="second">On every second beat</option>
                        <option value="no">As the template does</option>
                      </select>
                    </div>
                  ) : (
                    <p className="ed-hint" role="status">
                      No steady beat was found, so the pictures change as the template does.
                    </p>
                  )
                ) : null}
                {song ? (
                  <label className="ed-check">
                    <input type="checkbox" checked={keepSound} onChange={(e) => setKeepSound(e.target.checked)} />
                    Keep the sound of my clips
                  </label>
                ) : null}
              </>
            )}
          </section>
          {hasClips ? (
            <label className="ed-check">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              Take off what is on the timeline now
            </label>
          ) : null}
          <p className="ed-hint" role="status">
            {!planned
              ? 'Choose at least one clip.'
              : `${planned.filled < planned.places ? `Fills ${planned.filled} of ${planned.places} places` : 'Fills every place'}, ${secondsText(planned.seconds)}.${planned.filled < planned.places ? ' Choose more clips for the rest.' : ''}`}
          </p>
          <Button
            variant="primary"
            busy={busy}
            disabled={!planned || finding}
            onClick={() => {
              setBusy(true);
              void visuals
                .applyFilled((current) => fillTemplate(template, now, current, options))
                .then((done) => done && onClose())
                .finally(() => setBusy(false));
            }}
          >
            Make the video
          </Button>
        </>
      )}
    </div>
  );
}
