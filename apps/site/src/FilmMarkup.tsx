import type { CSSProperties } from 'react';
import { edit } from './edit';

/** A block of the timeline in two places: where it was in the raw recording, and where the assistant put it. In % of the lane. */
const place = (from: number, rawLength: number, at: number, length: number) =>
  ({ '--a': from / edit.rawSeconds, '--b': rawLength / edit.rawSeconds, '--c': at / edit.rawSeconds, '--d': length / edit.rawSeconds }) as CSSProperties;

const LANES = ['Clips', 'Voice', 'Captions', 'Title', 'Music'];

/** The film on the home page. `film.ts` brings it to life. Every block is read from the project that the assistant made. */
export function Film() {
  return (
    <div className="film" id="film">
      <div className="film-stand">
        <div className="film-screen">
          <video data-film="raw" src="/film/raw.mp4" poster="/film/raw.webp" width={540} height={960} muted playsInline preload="metadata" aria-label="The raw recording: a man sets up a camera, clips on a microphone and talks" />
          <video data-film="cut" src="/film/cut.mp4" poster="/film/cut.webp" width={540} height={960} muted playsInline preload="metadata" aria-label="The finished video, with a title, captions and transitions">
            <track kind="captions" src="/film/cut.vtt" srcLang="en" label="English" />
          </video>
          <i className="film-flash" data-film="flash" aria-hidden="true" />
        </div>
        <div className="ask">
          <p className="ask-box">
            <span className="only-read">What we typed: make this good</span>
            <span data-film="typed" aria-hidden="true">
              make this good
            </span>
            <i aria-hidden="true" />
          </p>
          <div className="film-tools" role="group" aria-label="The film">
            <button type="button" data-film="play" aria-label="Play">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
                <path className="icon-play" d="M7 4.5v15l12-7.5z" />
                <path className="icon-pause" d="M6 5h4v14H6zM14 5h4v14h-4z" />
              </svg>
            </button>
            <button type="button" data-film="sound" aria-pressed="false">
              Sound
            </button>
            <div className="film-switch" role="group" aria-label="Which version">
              <button type="button" data-film="before" aria-pressed="false">
                Before
              </button>
              <button type="button" data-film="after" aria-pressed="true">
                After
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="film-desk">
        <div className="wrap">
          <div className="lanes" data-film="lanes" role="img" aria-label={`The timeline: ${edit.clips.length} pieces of picture, the voice cut in the same places, captions, a title and music. ${Math.round(edit.rawSeconds)} seconds became ${Math.round(edit.seconds)}.`}>
            {LANES.map((name, lane) => (
              <div className={`lane is-${name.toLowerCase()}`} key={name}>
                <span>{name}</span>
                <div>
                  {lane === 0 &&
                    edit.clips.map((c, i) => <i key={i} style={{ ...place(c.from, c.length, c.at, c.length), backgroundImage: `url(/film/thumb-${c.source}.webp)` }} />)}
                  {lane === 1 && edit.clips.map((v, i) => <i key={i} style={{ ...place(v.from, v.length, v.at, v.length), '--wave': v.from / edit.rawSeconds } as CSSProperties} data-from={v.from} data-length={v.length} />)}
                  {lane === 2 && edit.captions.map(([at, length, words], i) => <b key={i} style={place(at, length, at, length)}>{words}</b>)}
                  {lane === 3 && <b style={place(edit.title.at, edit.title.length, edit.title.at, edit.title.length)}>{edit.title.words}</b>}
                  {lane === 4 && edit.music && <b style={place(0, edit.seconds, 0, edit.seconds)}>{edit.music}</b>}
                </div>
              </div>
            ))}
            <div className="film-playhead">
              <i data-film="playhead" />
            </div>
          </div>
          <p className="film-note">This is the timeline the assistant really made. It got one recording and those three words. The footage is licensed stock and the voice is made by a computer. The edit is real.</p>
        </div>
      </div>
    </div>
  );
}
