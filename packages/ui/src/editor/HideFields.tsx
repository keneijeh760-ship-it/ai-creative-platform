import { type ClipEffects, type ClipView, clipSpeed, rationalToSeconds } from '@acp/contracts';
import { useEffect, useRef, useState } from 'react';
import { type CoverKey, followCovers, HIDE_STYLES, type HideStyle, MOST_COVERS, needsNewSearch } from '../../../media-local/src/hide';
import { Button, Spinner } from '../components/primitives';
import type { LocalMediaAsset } from '../platform';
import { findEveryFace } from './findFaces';
import { Section, SliderField } from './Inspector';

type ClipHide = NonNullable<ClipEffects['hide']>;
type Cover = ClipHide['covers'][number];

const SIDES = [
  { label: 'Cover across', at: 1, min: 0 },
  { label: 'Cover down', at: 2, min: 0 },
  { label: 'Cover width', at: 3, min: 2 },
  { label: 'Cover height', at: 4, min: 2 },
] as const;

const sideOf = ([, x, , width]: CoverKey) => (x + width / 2 < 0.4 ? 'left' : x + width / 2 > 0.6 ? 'right' : 'middle');

/** Covers over faces that move, and over areas that stay in one place. */
export function HideFields({ clip, asset, effects, onPreview, onCommit }: { clip: ClipView; asset: LocalMediaAsset; effects: ClipEffects; onPreview: (change: (effects: ClipEffects) => ClipEffects) => void; onCommit: () => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  const shown = useRef(clip);
  shown.current = clip;
  useEffect(() => () => job.current?.abort(new Error('Stopped')), []);

  /** It moves, but the app sees only its first picture, so a face could walk out from under its cover. */
  const gif = /\.gif$/i.test(asset.fileName);
  const { hide } = effects;
  const covers = hide?.covers ?? [];
  const save = (change: (covers: Cover[]) => Cover[], part: Partial<ClipHide> = {}) => {
    onPreview((now) => {
      const { hide: before, ...rest } = now;
      const next = change(before?.covers ?? []);
      return next.length > 0 ? { ...rest, hide: { style: before?.style ?? 'blur', assetId: before?.assetId ?? clip.assetId, ...part, covers: next } } : rest;
    });
  };
  const choose = (...change: Parameters<typeof save>) => {
    save(...change);
    onCommit();
  };
  const partOf = (item: ClipView) => {
    const from = rationalToSeconds(item.inPoint);
    return { from, to: from + rationalToSeconds(item.duration) * clipSpeed(item) };
  };
  const { from, to } = partOf(clip);

  const find = async () => {
    const control = new AbortController();
    job.current = control;
    setMessage(null);
    setProgress(0);
    try {
      const looks = await findEveryFace(asset, from, to, control.signal, setProgress);
      if (control.signal.aborted) return;
      const now = partOf(shown.current);
      if (shown.current.assetId !== clip.assetId || Math.abs(now.from - from) > 0.01 || Math.abs(now.to - to) > 0.01) return setMessage('The clip was changed meanwhile, so nothing was done. Try again.');
      const found = followCovers(looks, () => crypto.randomUUID());
      if (found.length === 0) return setMessage('No face was found. Nothing is covered yet. Use Cover an area instead.');
      const areas = covers.filter((cover) => cover.kind === 'area').length;
      const room = MOST_COVERS - areas;
      choose((before) => [...before.filter((cover) => cover.kind === 'area'), ...found.slice(0, room)], { assetId: clip.assetId });
      if (found.length > room) setMessage(`${found.length - room} faces are NOT covered, because one clip takes ${MOST_COVERS} covers. Split the clip, or cover an area instead.`);
    } catch (error) {
      if (!control.signal.aborted) setMessage(error instanceof Error ? error.message : 'The faces could not be found.');
    } finally {
      if (!control.signal.aborted) setProgress(null);
    }
  };

  const names = new Map<string, string>();
  for (const kind of ['face', 'area'] as const)
    covers.filter((cover) => cover.kind === kind).forEach((cover, i) => names.set(cover.id, kind === 'face' ? `Face ${i + 1}, ${sideOf(cover.keys[0]!)}` : `Area ${i + 1}`));

  return (
    <Section title="Hide a face or area" onReset={hide ? () => choose(() => []) : null}>
      {hide ? (
        <>
          <p className="ed-hint" role="note">
            <strong>Check every frame before you post.</strong> The app can miss a face, above all one that is turned away, small, dark or partly hidden. Voices and names are not hidden.
          </p>
          {needsNewSearch(hide, clip.assetId, from, to) ? (
            <p className="ed-hint" role="alert">
              {gif
                ? 'Faces cannot be followed in a GIF, so they can come out from under these covers. Cover an area that is large enough instead.'
                : 'This clip now shows a part where no faces were looked for, so the covers are larger there. Look for the faces again.'}
            </p>
          ) : null}
          <div className="ed-row">
            <span>Cover with</span>
            <select className="ed-select" aria-label="Cover with" value={hide.style} onChange={(e) => choose((now) => now, { style: e.target.value as HideStyle })}>
              {HIDE_STYLES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}
      {covers.map((cover) => (
        <div key={cover.id} role="group" aria-label={names.get(cover.id)}>
          <div className="ed-row">
            <span>{names.get(cover.id)}</span>
            <button type="button" className="btn btn-secondary" aria-label={`Remove the cover: ${names.get(cover.id)}`} onClick={() => choose((now) => now.filter((item) => item.id !== cover.id))}>
              Remove
            </button>
          </div>
          {cover.kind === 'area'
            ? SIDES.map(({ label, at, min }) => (
                <SliderField
                  key={label}
                  label={label}
                  unit="%"
                  min={min}
                  max={100}
                  step={1}
                  value={Math.round(cover.keys[0]![at] * 100)}
                  origin={min}
                  onPreview={(value) => save((now) => now.map((item) => (item.id === cover.id ? { ...item, keys: [item.keys[0]!.map((old, i) => (i === at ? value / 100 : old)) as CoverKey] } : item)))}
                  onCommit={onCommit}
                />
              ))
            : null}
        </div>
      ))}
      {progress === null ? (
        <>
          {gif && !hide ? <p className="ed-hint">Faces cannot be followed in a GIF. Cover an area that is large enough for the whole movement.</p> : null}
          <Button variant="secondary" disabled={gif || asset.bindingStatus !== 'available'} onClick={() => void find()}>
            {covers.some((cover) => cover.kind === 'face') ? 'Look for the faces again' : 'Find and cover faces'}
          </Button>
          <Button variant="secondary" disabled={covers.length >= MOST_COVERS} onClick={() => choose((now) => [...now, { id: crypto.randomUUID(), kind: 'area', keys: [[0, 0.35, 0.35, 0.3, 0.3]] }])}>
            Cover an area
          </Button>
        </>
      ) : (
        <p className="ed-hint" role="status">
          <Spinner label="Working" /> Looking for faces, {Math.round(progress * 100)}%{' '}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              job.current?.abort(new Error('Stopped'));
              setProgress(null);
            }}
          >
            Stop
          </button>
        </p>
      )}
      {message ? (
        <p className="ed-hint" role="status">
          {message}
        </p>
      ) : null}
    </Section>
  );
}
