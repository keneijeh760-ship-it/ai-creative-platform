import { useState } from 'react';
import { type Sticker, STICKERS } from '../../../media-local/src/stickers';
import { stickerUrl } from '../stickers';

const GROUPS = [...new Set(STICKERS.map((sticker) => sticker.group))];

/** The pictures that come with the app. Choosing one puts it on top of the video at the playhead. */
export function StickerShelf({ onAdd }: { onAdd: (sticker: Sticker) => Promise<void> }) {
  const [adding, setAdding] = useState(false);
  const add = async (sticker: Sticker) => {
    setAdding(true);
    try {
      await onAdd(sticker);
    } finally {
      setAdding(false);
    }
  };
  return (
    <div className="ed-media-scroll ed-shelf">
      <p className="ed-hint">Select a sticker to put it on the video at the playhead. Change its size, place and keyframes on the right.</p>
      {GROUPS.map((group) => (
        <section key={group} aria-label={group}>
          <h3>{group}</h3>
          <div className="ed-stickers">
            {STICKERS.filter((sticker) => sticker.group === group).map((sticker) => (
              <button key={sticker.id} type="button" aria-label={`Add ${sticker.label} sticker`} title={sticker.label} disabled={adding} onClick={() => void add(sticker)}>
                <img src={stickerUrl(sticker)} alt="" width={64} height={64} loading="lazy" draggable={false} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
