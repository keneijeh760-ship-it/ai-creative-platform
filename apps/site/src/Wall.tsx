/** Each of these is a real export from ClipAide. The name is what the effect is called in the app. */
const ROWS: [string, string, boolean][][] = [
  [['whip', 'Whip left', true], ['slam', 'Slam', false], ['zoom', 'Blurred zoom', true], ['cinema', 'Cinema', false], ['cards', 'Cards left', true], ['neon', 'Neon', false]],
  [['bounce', 'Bounce', true], ['type', 'Typewriter', false], ['leak', 'Light leak', true], ['spin', 'Spin', false], ['glitch', 'Glitch', true], ['stomp', 'Stomp', false]],
];

const Tiles = ({ row, again = false }: { row: (typeof ROWS)[number]; again?: boolean }) => (
  <ul aria-hidden={again || undefined}>
    {row.map(([id, name, wide]) => (
      <li key={id} className={wide ? 'is-wide' : undefined}>
        <video data-loop src={`/wall/${id}.mp4`} poster={`/wall/${id}.webp`} width={wide ? 640 : 432} height={wide ? 360 : 540} muted loop playsInline preload="none" aria-hidden="true" />
        <span>{name}</span>
      </li>
    ))}
  </ul>
);

export const Wall = () => (
  <section className="wall" aria-labelledby="wall-title" data-wall>
    <div className="wrap split">
      <h2 id="wall-title">30 transitions, 35 fonts, 50 sounds, and it knows when to stop</h2>
      <div>
        <p>The assistant picks from the same tools you have. Every moving picture here was exported from ClipAide.</p>
        <button type="button" className="button is-quiet" data-wall-pause aria-pressed="false">
          Stop the motion
        </button>
      </div>
    </div>
    {ROWS.map((row, i) => (
      <div className="wall-row" key={i}>
        <div>
          <Tiles row={row} />
          <Tiles row={row} again />
        </div>
      </div>
    ))}
  </section>
);
