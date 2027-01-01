import { animate, scroll } from 'motion';
import { edit } from './edit';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The voice as bars, drawn once for each piece from the loudness that was measured in the recording. */
function drawVoice(root: HTMLElement): void {
  const perSecond = edit.loudness.length / edit.rawSeconds;
  for (const piece of root.querySelectorAll<HTMLElement>('[data-from]')) {
    const from = Number(piece.dataset.from);
    const bars = edit.loudness.slice(Math.floor(from * perSecond), Math.ceil((from + Number(piece.dataset.length)) * perSecond));
    const path = bars.map((level, i) => `M${i * 4 + 2} ${20 - Math.max(1, level * 17)}V${20 + Math.max(1, level * 17)}`).join('');
    piece.innerHTML = `<svg viewBox="0 0 ${bars.length * 4} 40" preserveAspectRatio="none"><path d="${path}" stroke="currentColor" stroke-width="2.4"/></svg>`;
  }
}

export function startFilm(root: HTMLElement): void {
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-film="${name}"]`)!;
  const raw = find<HTMLVideoElement>('raw');
  const cut = find<HTMLVideoElement>('cut');
  const typed = find('typed');
  const lanes = find('lanes');
  const playhead = find('playhead');
  const play = find<HTMLButtonElement>('play');
  const sound = find<HTMLButtonElement>('sound');
  const before = find<HTMLButtonElement>('before');
  const after = find<HTMLButtonElement>('after');
  const blocks = [...lanes.querySelectorAll<HTMLElement>('.lane > div > *')];
  const words = typed.textContent!.trim();
  let shown = cut;
  /** Goes up when a person takes over, which ends the opening wherever it is. */
  let turn = 0;

  drawVoice(root);

  const assemble = (done: boolean, move: boolean) => {
    lanes.classList.toggle('is-raw', !done);
    blocks.forEach((block, i) => {
      const to = { '--t': done ? 1 : 0 };
      if (move) void animate(block, to, { type: 'spring', duration: 1.1, bounce: 0.14, delay: done ? Math.min(1.3, i * 0.022) : 0 });
      else block.style.setProperty('--t', String(to['--t']));
    });
  };
  const show = (video: HTMLVideoElement, move: boolean) => {
    const other = video === cut ? raw : cut;
    other.pause();
    shown = video;
    root.classList.toggle('shows-raw', video === raw);
    before.setAttribute('aria-pressed', String(video === raw));
    after.setAttribute('aria-pressed', String(video === cut));
    assemble(video === cut, move);
  };
  const start = (video = shown) => video.play().catch(() => undefined);
  const label = () => {
    play.setAttribute('aria-label', shown.paused ? 'Play' : 'Pause');
    root.classList.toggle('is-playing', !shown.paused);
  };
  for (const video of [raw, cut]) for (const event of ['play', 'pause', 'ended']) video.addEventListener(event, label);

  const follow = () => {
    playhead.style.transform = `translateX(${(shown.currentTime / edit.rawSeconds) * 100}%)`;
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);

  play.addEventListener('click', () => {
    turn++;
    typed.textContent = words;
    if (shown.paused) void start();
    else shown.pause();
  });
  sound.addEventListener('click', () => {
    turn++;
    typed.textContent = words;
    // The raw clips have no sound of their own, so sound always means the finished film.
    if (shown === raw) show(cut, !calm.matches);
    cut.muted = !cut.muted;
    sound.setAttribute('aria-pressed', String(!cut.muted));
    if (!cut.muted && cut.paused) void start(cut);
  });
  for (const [button, video] of [[before, raw], [after, cut]] as const)
    button.addEventListener('click', () => {
      turn++;
      typed.textContent = words;
      const playing = !shown.paused;
      show(video, !calm.matches);
      if (playing || !calm.matches) void start(video);
    });

  show(cut, false);
  if (calm.matches) return;

  /** Raw clips, the three words, and the edit falls into place. It happens once. */
  const opening = async () => {
    const mine = turn;
    const over = () => mine !== turn;
    show(raw, false);
    typed.textContent = '';
    raw.currentTime = 12.5;
    await start(raw);
    await wait(1500);
    for (let i = 1; i <= words.length && !over(); i++) {
      typed.textContent = words.slice(0, i);
      await wait(62);
    }
    await wait(450);
    if (over()) return;
    void animate(find('flash'), { opacity: [0, 1, 0] }, { duration: 0.5, times: [0, 0.3, 1] });
    await wait(150);
    show(cut, true);
    cut.currentTime = 0;
    void start(cut);
  };
  // The film itself has no box of its own on the page, so its picture is what is watched for.
  const screen = raw.parentElement!;
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) return;
    seen.disconnect();
    void opening();
  }, { threshold: 0.3 });
  seen.observe(screen);
  // Nobody watches a film they have scrolled past.
  new IntersectionObserver(([entry]) => entry!.isIntersecting || !cut.muted || shown.pause()).observe(screen);
}

const between = (p: number, from: number, to: number) => {
  const t = Math.min(1, Math.max(0, (p - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Short films that go round. They load and play only while they are on the screen. */
function startLoops(): void {
  const loops = document.querySelectorAll<HTMLVideoElement>('[data-loop], [data-room]');
  if (calm.matches) return;
  const wall = document.querySelector<HTMLElement>('[data-wall]');
  const stopped = (video: HTMLVideoElement) => wall?.classList.contains('is-stopped') && wall.contains(video);
  const seen = new Set<HTMLVideoElement>();
  const watch = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      const video = target as HTMLVideoElement;
      if (isIntersecting) seen.add(video);
      else seen.delete(video);
      if (isIntersecting && !stopped(video)) void video.play().catch(() => undefined);
      else video.pause();
    }
  }, { rootMargin: '80px' });
  for (const video of loops) watch.observe(video);
  const button = wall?.querySelector<HTMLButtonElement>('[data-wall-pause]');
  button?.addEventListener('click', () => {
    const stop = wall!.classList.toggle('is-stopped');
    button.setAttribute('aria-pressed', String(stop));
    for (const video of seen) if (wall!.contains(video)) void (stop ? video.pause() : video.play().catch(() => undefined));
  });
}

/** Parts of the page that are played by scrolling. */
export function startScrolled(): void {
  startLoops();
  if (calm.matches) return;
  for (const piece of document.querySelectorAll<HTMLElement>('[data-scrolled]'))
    scroll((progress: number) => piece.style.setProperty('--p', progress.toFixed(4)), { target: piece, offset: ['start end', 'center 0.5'] });
  const layers = document.querySelector<HTMLElement>('[data-layers]');
  if (!layers) return;
  layers.classList.add('is-played');
  scroll((p: number) => {
    const set = (name: string, value: number) => layers.style.setProperty(name, value.toFixed(4));
    set('--cut', between(p, 0.02, 0.16));
    set('--open', between(p, 0.18, 0.34) - between(p, 0.8, 0.93));
    set('--words', between(p, 0.22, 0.34));
    set('--title', between(p, 0.42, 0.52));
    set('--sound', between(p, 0.6, 0.7));
    set('--done', between(p, 0.9, 0.95));
    layers.dataset.step = String([0.2, 0.41, 0.59, 0.79].filter((at) => p >= at).length);
  }, { target: layers, offset: ['start start', 'end end'] });
}
