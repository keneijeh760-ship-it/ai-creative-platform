import { drawScene, type SceneName } from './scenes';
import { type Clip, clipAt, OPENING, split, TOTAL, trim } from './timeline';

const NAMES: Record<SceneName, string> = { lagoon: 'bridge-morning', market: 'market-from-above', pitch: 'free-kick', night: 'night-drive' };
const TILE = { width: 128, height: 72 };
const tiles = new Map<string, HTMLCanvasElement>();

function tile(scene: SceneName, time: number): HTMLCanvasElement {
  const at = Math.round(time * 2) / 2;
  const key = `${scene}${at}`;
  let canvas = tiles.get(key);
  if (!canvas) {
    canvas = Object.assign(document.createElement('canvas'), TILE);
    drawScene(canvas.getContext('2d')!, scene, at);
    tiles.set(key, canvas);
  }
  return canvas;
}

const stamp = (time: number) => {
  const frames = Math.round(time * 30);
  return [Math.floor(frames / 1800), Math.floor(frames / 30) % 60, frames % 30].map((part) => String(part).padStart(2, '0')).join(':');
};

export function startDemo(root: HTMLElement): void {
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-demo="${name}"]`)!;
  const screen = find<HTMLCanvasElement>('screen');
  const context = screen.getContext('2d')!;
  const track = find('track');
  const playhead = find('playhead');
  const scrub = find<HTMLInputElement>('scrub');
  const clock = find('clock');
  const status = find('status');
  const play = find<HTMLButtonElement>('play');
  const remove = find<HTMLButtonElement>('delete');
  const undo = find<HTMLButtonElement>('undo');
  const reset = find<HTMLButtonElement>('reset');

  let clips: Clip[] = OPENING;
  let selected: number | null = null;
  let time = 0;
  let playing = false;
  let last = 0;
  const history: Clip[][] = [];

  const paint = () => {
    const clip = clipAt(clips, Math.min(time, TOTAL - 1e-6));
    if (clip) drawScene(context, clip.scene, clip.offset + time - clip.start);
    else {
      context.fillStyle = '#000';
      context.fillRect(0, 0, screen.width, screen.height);
    }
    playhead.style.transform = `translateX(${(time / TOTAL) * 100}cqw)`;
    scrub.value = String(time);
    scrub.setAttribute('aria-valuetext', `${time.toFixed(1)} seconds`);
    clock.textContent = stamp(time);
  };

  const film = (canvas: HTMLCanvasElement, clip: Clip) => {
    const { width, height } = canvas.getBoundingClientRect();
    if (width === 0) return;
    const scale = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const pen = canvas.getContext('2d')!;
    const step = (canvas.height * 16) / 9;
    for (let x = 0; x < canvas.width; x += step) pen.drawImage(tile(clip.scene, clip.offset + ((x + step / 2) / canvas.width) * clip.length), x, 0, step, canvas.height);
  };

  const layOut = () => {
    const old = new Map([...track.querySelectorAll<HTMLElement>('.clip')].map((node) => [Number(node.dataset.id), node]));
    clips.forEach((clip) => {
      let node = old.get(clip.id);
      old.delete(clip.id);
      if (!node) {
        node = document.createElement('div');
        node.className = 'clip';
        node.dataset.id = String(clip.id);
        node.innerHTML = `<button type="button" class="clip-body"><span></span><canvas aria-hidden="true"></canvas></button><i data-edge="start"></i><i data-edge="end"></i>`;
        node.querySelector('span')!.textContent = NAMES[clip.scene];
      }
      node.style.left = `${(clip.start / TOTAL) * 100}%`;
      node.style.width = `${(clip.length / TOTAL) * 100}%`;
      node.classList.toggle('is-selected', clip.id === selected);
      const body = node.querySelector('button')!;
      body.setAttribute('aria-pressed', String(clip.id === selected));
      body.setAttribute('aria-label', `${NAMES[clip.scene]}, ${clip.length.toFixed(1)} seconds, starts at ${clip.start.toFixed(1)}`);
      if (!node.isConnected) track.append(node);
      film(node.querySelector('canvas')!, clip);
    });
    for (const node of old.values()) node.remove();
    // Tab order follows the timeline. Moving a focused node would drop focus, so only out of order nodes move.
    [...clips]
      .sort((a, b) => a.start - b.start)
      .forEach((clip, i) => {
        const node = track.querySelector<HTMLElement>(`.clip[data-id="${clip.id}"]`)!;
        if (track.children[i] !== node) track.insertBefore(node, track.children[i] ?? null);
      });
    remove.disabled = selected === null;
    undo.disabled = history.length === 0;
    reset.hidden = history.length === 0;
    paint();
  };

  const change = (next: Clip[], said: string) => {
    history.push(clips);
    clips = next;
    status.textContent = said;
    layOut();
  };
  const frame = (now: number) => {
    if (!playing) return;
    time += Math.min(0.1, (now - last) / 1000);
    last = now;
    if (time >= TOTAL) {
      time = TOTAL;
      setPlaying(false);
    }
    paint();
    requestAnimationFrame(frame);
  };
  const setPlaying = (next: boolean) => {
    if (next === playing) return;
    playing = next;
    root.classList.toggle('is-playing', playing);
    play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if (!playing) return;
    if (time >= TOTAL) time = 0;
    last = performance.now();
    requestAnimationFrame(frame);
  };
  const seek = (next: number) => {
    setPlaying(false);
    time = Math.min(TOTAL, Math.max(0, next));
    paint();
  };

  const cut = () => {
    setPlaying(false);
    const next = split(clips, time);
    if (next) change(next, `Clip split at ${time.toFixed(1)} seconds. ${next.length} clips.`);
    else status.textContent = 'Move the playhead onto a clip, away from its edges, then split.';
  };
  const drop = () => {
    if (selected === null) return;
    setPlaying(false);
    const next = clips.filter((clip) => clip.id !== selected);
    selected = null;
    change(next, `Clip deleted. ${next.length} ${next.length === 1 ? 'clip' : 'clips'} left.`);
    scrub.focus({ preventScroll: true });
  };
  const back = () => {
    const previous = history.pop();
    if (!previous) return;
    clips = previous;
    if (!clips.some((clip) => clip.id === selected)) selected = null;
    status.textContent = `Undone. ${clips.length} clips.`;
    layOut();
  };

  play.addEventListener('click', () => setPlaying(!playing));
  find('split').addEventListener('click', cut);
  remove.addEventListener('click', drop);
  undo.addEventListener('click', back);
  reset.addEventListener('click', () => {
    history.length = 0;
    clips = OPENING;
    selected = null;
    status.textContent = 'Back to the start.';
    layOut();
    play.focus({ preventScroll: true });
  });
  scrub.addEventListener('input', () => seek(Number(scrub.value)));
  track.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    // The end of a trim also arrives as a click.
    if (target.dataset.edge) return;
    const node = target.closest<HTMLElement>('.clip');
    const id = node ? Number(node.dataset.id) : null;
    selected = id === selected ? null : id;
    setPlaying(false);
    layOut();
  });
  root.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      if (event.key.toLowerCase() !== 'z' || event.altKey) return;
      event.preventDefault();
      back();
      return;
    }
    const clip = clips.find((item) => item.id === selected);
    if (event.key === 's') cut();
    else if (event.key === 'Delete' || event.key === 'Backspace') drop();
    else if (event.key === '[' && clip) change(trim(clips, clip.id, 'start', time), 'Clip start trimmed to the playhead.');
    else if (event.key === ']' && clip) change(trim(clips, clip.id, 'end', time), 'Clip end trimmed to the playhead.');
    else return;
    event.preventDefault();
  });

  track.addEventListener('pointerdown', (event) => {
    const handle = event.target as HTMLElement;
    const edge = handle.dataset.edge as 'start' | 'end' | undefined;
    if (!edge) return;
    event.preventDefault();
    setPlaying(false);
    const id = Number(handle.parentElement!.dataset.id);
    const before = clips;
    const move = ({ clientX }: PointerEvent) => {
      const { left, width } = track.getBoundingClientRect();
      clips = trim(before, id, edge, ((clientX - left) / width) * TOTAL);
      const clip = clips.find((item) => item.id === id)!;
      time = edge === 'start' ? clip.start : Math.max(clip.start, clip.start + clip.length - 1 / 30);
      layOut();
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      if (clips !== before) history.push(before);
      status.textContent = 'Clip trimmed.';
      selected = id;
      layOut();
    };
    handle.setPointerCapture(event.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', end, { once: true });
  });

  new ResizeObserver(() => layOut()).observe(track);
  // The page's one moving moment: the cut plays through once. Any control stops it, and it never starts for people
  // who ask for less motion.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm) time = 1.6;
  layOut();
  root.classList.add('is-ready');
  new IntersectionObserver(([entry]) => {
    if (!entry!.isIntersecting) setPlaying(false);
  }).observe(screen);
  if (!calm) setTimeout(() => !document.hidden && time === 0 && setPlaying(true), 700);
}
