import type { CSSProperties } from 'react';
import { edit } from './edit';

const QUIET = 0.06;
const quietShare = edit.loudness.filter((level) => level < QUIET).length / Math.max(1, edit.loudness.length);

/** What is said beside the layers. The number of a step is the moment of the scroll that it belongs to. */
const STEPS: [string, string][] = [
  ['It takes out the silence', 'It finds the pauses between your sentences and closes them, without cutting into a word.'],
  ['It writes your words down', 'The app listens on your own computer and writes English captions, timed to each word. Correct a name and it stays corrected.'],
  ['It adds a title and labels', 'They match the subject, and keep out of the way of your face and your captions.'],
  ['It picks the music', 'Chosen by mood, and turned down while you talk.'],
  ['Then it is one film again', 'With every layer still there, for the day you want to change one.'],
];

/** The edit taken apart. Scrolling lifts each layer off the picture and then lays them down again as the finished film. */
export const Layers = () => (
  <section className="layers" aria-labelledby="layers-title" data-layers data-step="0" style={{ '--quiet': quietShare } as CSSProperties}>
    <div className="layers-view">
      <div className="wrap">
        <div className="layers-copy">
          <h2 id="layers-title">What three words get you</h2>
          <ol>
            {STEPS.map(([title, text], i) => (
              <li key={title} data-of={i}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="layers-stage" aria-hidden="true">
          <div className="stack">
            <div className="sheet is-sound">
              {edit.loudness.slice(0, 30).map((level, i) => (
                <i key={i} style={{ height: `${Math.max(6, level * 100).toFixed(0)}%` }} />
              ))}
            </div>
            <div className="sheet is-picture">
              <video data-loop src="/film/layer.mp4" poster="/film/layer.webp" width={360} height={640} muted loop playsInline preload="none" />
            </div>
            <div className="sheet is-words">
              <b>
                It writes the <em>captions.</em>
              </b>
            </div>
            <div className="sheet is-title">
              <b>Captions</b>
            </div>
            <video className="sheet is-film" data-loop src="/film/layer-done.mp4" poster="/film/layer-done.webp" width={360} height={640} muted loop playsInline preload="none" />
          </div>
          <div className="voice">
            <div>
              {edit.loudness.map((level, i) => (
                <i key={i} className={level < QUIET ? 'is-quiet' : undefined} style={{ height: `${Math.max(3, level * 100).toFixed(0)}%` }} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
);
