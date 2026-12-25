/** The markup for the small timeline on the home page. `demo.ts` brings it to life. */
export function Demo() {
  return (
    <div className="demo" id="demo" role="region" aria-label="Try a small timeline">
      <div className="demo-screen">
        <canvas data-demo="screen" width={1280} height={720} role="img" aria-label="Preview of the demo timeline: a bridge at sunrise, a market, a free kick and a road at night" />
        <noscript>
          <img src="/img/preview.webp" width={890} height={714} alt="The preview panel of the editor" />
        </noscript>
      </div>
      <div className="demo-desk">
        <div className="wrap">
          <div className="demo-tools" role="group" aria-label="Demo controls">
            <button type="button" data-demo="play" className="demo-play" aria-label="Play">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor">
                <path className="icon-play" d="M7 4.5v15l12-7.5z" />
                <path className="icon-pause" d="M6 5h4v14H6zM14 5h4v14h-4z" />
              </svg>
            </button>
            <output data-demo="clock" aria-label="Position">
              00:00:00
            </output>
            <button type="button" data-demo="split">
              Split
            </button>
            <button type="button" data-demo="delete" disabled>
              Delete
            </button>
            <button type="button" data-demo="undo" disabled>
              Undo
            </button>
            <button type="button" data-demo="reset" hidden>
              Start again
            </button>
            <p className="demo-hint">Go on, cut something. Click a clip to select it, then drag its edges to trim.</p>
          </div>
          <div className="demo-lane">
            <input type="range" data-demo="scrub" min={0} max={16} step={0.0333} defaultValue={0} aria-label="Playhead" />
            <div className="demo-ruler" aria-hidden="true">
              {[0, 2, 4, 6, 8, 10, 12, 14].map((second) => (
                <span key={second}>{second}s</span>
              ))}
            </div>
            <div className="demo-track" data-demo="track" role="group" aria-label="Clips" />
            <div className="demo-playhead" data-demo="playhead" aria-hidden="true" />
          </div>
          <p className="only-read" data-demo="status" role="status" />
        </div>
      </div>
    </div>
  );
}
