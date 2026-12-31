/** Long enough for the window to ask for the screen after somebody chose one. */
const CHOICE_MS = 10_000;

type Source = Electron.DesktopCapturerSource;

/** The one screen or window that somebody chose in the app. It can be used once, and soon. */
export class ScreenChoiceKeeper {
  private offered = new Map<string, Source>();
  private chosen: { source: Source; sound: boolean; until: number } | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  offer(sources: Source[]): void {
    this.offered = new Map(sources.map((source) => [source.id, source]));
  }

  choose(id: unknown, sound: unknown): void {
    const source = typeof id === 'string' ? this.offered.get(id) : undefined;
    if (!source || typeof sound !== 'boolean') throw new Error('That screen or window is no longer there. Choose again.');
    this.chosen = { source, sound, until: this.now() + CHOICE_MS };
  }

  /** For the permission handler. */
  waiting(): boolean {
    return this.chosen !== null && this.now() < this.chosen.until;
  }

  take(): { source: Source; sound: boolean } | null {
    const found = this.waiting() ? this.chosen : null;
    this.chosen = null;
    return found;
  }
}
