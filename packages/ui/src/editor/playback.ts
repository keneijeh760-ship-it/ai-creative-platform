import { useSyncExternalStore } from 'react';

export interface TransportState {
  playing: boolean;
  rate: number;
}

type Scheduler = {
  request: (cb: (now: number) => void) => number;
  cancel: (id: number) => void;
  now: () => number;
};

const browserScheduler: Scheduler = {
  request: (cb) => requestAnimationFrame(cb),
  cancel: (id) => cancelAnimationFrame(id),
  now: () => performance.now(),
};

/**
 * Frames arrive about once a second while the window is covered, and the media keeps playing meanwhile, so the
 * clock follows real time across gaps that long. Anything longer is the computer waking up, and must not leap.
 */
const MAX_STEP_SECONDS = 1.5;

/**
 * The sequence clock. The playhead lives here instead of React state so that playback updates only the few
 * nodes that show time; the rest of the editor never renders during playback.
 */
export class PlaybackClock {
  private time = 0;
  private duration = 0;
  private fps = 30;
  private state: TransportState = { playing: false, rate: 1 };
  private handle: number | null = null;
  private last = 0;
  private readonly timeListeners = new Set<(time: number) => void>();
  private readonly stateListeners = new Set<() => void>();
  /** Set by the program monitor: true while media is still loading, so sound and picture do not start late. */
  isBuffering: () => boolean = () => false;

  constructor(private readonly scheduler: Scheduler = browserScheduler) {}

  getTime = (): number => this.time;
  getDuration = (): number => this.duration;
  getState = (): TransportState => this.state;

  subscribeTime = (listener: (time: number) => void): (() => void) => {
    this.timeListeners.add(listener);
    return () => this.timeListeners.delete(listener);
  };

  subscribeState = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  configure(duration: number, fps: number): void {
    this.duration = duration;
    this.fps = fps;
  }

  /** Moves the playhead. While stopped it always rests on a frame. */
  seek = (seconds: number): void => {
    const target = Math.max(0, seconds);
    this.setTime(this.state.playing ? target : Math.round(target * this.fps) / this.fps);
  };

  step = (frames: number): void => {
    this.pause();
    this.seek(this.time + frames / this.fps);
  };

  play = (rate = 1): void => {
    if (this.duration <= 0) return;
    if (this.time >= this.duration - 0.5 / this.fps) this.setTime(0);
    this.setState({ playing: true, rate });
    if (this.handle !== null) return;
    this.last = this.scheduler.now();
    this.handle = this.scheduler.request(this.tick);
  };

  pause = (): void => {
    if (!this.state.playing) return;
    if (this.handle !== null) this.scheduler.cancel(this.handle);
    this.handle = null;
    this.setState({ playing: false, rate: 1 });
    this.seek(this.time);
  };

  toggle = (): void => {
    if (this.state.playing) this.pause();
    else this.play();
  };

  dispose(): void {
    if (this.handle !== null) this.scheduler.cancel(this.handle);
    this.handle = null;
    this.state = { playing: false, rate: 1 };
  }

  private readonly tick = (now: number): void => {
    this.handle = null;
    if (!this.state.playing) return;
    const elapsed = Math.min(MAX_STEP_SECONDS, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.isBuffering()) {
      this.emitTime();
    } else {
      const next = this.time + elapsed * this.state.rate;
      if (next >= this.duration) {
        this.time = this.duration;
        this.pause();
        return;
      }
      this.setTime(next);
    }
    // A listener may have paused or restarted playback.
    if (this.state.playing && this.handle === null) this.handle = this.scheduler.request(this.tick);
  };

  private setTime(time: number): void {
    this.time = time;
    this.emitTime();
  }

  private emitTime(): void {
    for (const listener of this.timeListeners) listener(this.time);
  }

  private setState(state: TransportState): void {
    if (state.playing === this.state.playing && state.rate === this.state.rate) return;
    this.state = state;
    for (const listener of this.stateListeners) listener();
  }
}

export function useTransport(clock: PlaybackClock): TransportState {
  return useSyncExternalStore(clock.subscribeState, clock.getState, clock.getState);
}

/** Something derived from the playhead that rarely changes, such as "can split here". Renders only when it does. */
export function useAtPlayhead<T extends string | number | boolean | null>(
  clock: PlaybackClock,
  read: (seconds: number) => T,
): T {
  const snapshot = () => read(clock.getTime());
  return useSyncExternalStore(clock.subscribeTime, snapshot, snapshot);
}

/** A tiny observable value for things that change at pointer speed, such as an inspector slider being dragged. */
export class LiveValue<T> {
  private readonly listeners = new Set<() => void>();
  constructor(private value: T) {}
  get = (): T => this.value;
  set = (value: T): void => {
    if (value === this.value) return;
    this.value = value;
    for (const listener of this.listeners) listener();
  };
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}

export type MediaCorrection = { seekTo: number | null; rate: number };

/** Playing media drifts from the clock. Small errors are absorbed by rate; large ones need a seek. */
export function correctDrift(currentTime: number, target: number, rate: number): MediaCorrection {
  const drift = target - currentTime;
  if (Math.abs(drift) > 0.25 * Math.max(1, rate)) return { seekTo: target, rate };
  if (Math.abs(drift) > 0.04)
    return { seekTo: null, rate: rate * (1 + Math.max(-0.08, Math.min(0.08, drift * 0.5))) };
  return { seekTo: null, rate };
}
