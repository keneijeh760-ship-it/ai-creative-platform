/** Structural copies of the product's timeline types, so this package depends on nothing but the AI SDK and zod. */
export interface CompactClip {
  id: string;
  assetId: string;
  linkedClipId: string | null;
  startSeconds: number;
  durationSeconds: number;
  inPointSeconds: number;
  transform?: { scale: number; x: number; y: number } | null;
  color?: { brightness: number; contrast: number; saturation: number } | null;
  /** 1 when left out, and 0 for a held frame. */
  speed?: number;
  effects?: {
    look?: { id?: string; strength?: number };
    transitionIn?: { id: string; seconds: number };
    motion?: string;
    videoEffects?: { id: string; amount: number }[];
    layout?: { x: number; y: number; scale: number };
  };
}

export interface CompactTrack {
  id: string;
  kind: string;
  role: string;
  name: string;
  muted: boolean;
  locked: boolean;
  clips: CompactClip[];
}

export interface CompactAsset {
  id: string;
  fileName: string;
  kind: string;
  durationSeconds: number | null;
  /** Parts of the source that are not silent. */
  keepRanges?: { startSeconds: number; endSeconds: number }[];
}

export interface CompactInput {
  frameRate: number;
  tracks: CompactTrack[];
  assets: CompactAsset[];
  /** Text on the video. */
  texts?: { id: string; startSeconds: number; durationSeconds: number; text: string }[];
  /** Only clips that touch this stretch are listed. Leave out for the whole timeline. */
  window?: { startSeconds: number; endSeconds: number } | null;
  /** Non-silent ranges are long, so they are sent only when the request is about sound or pauses. */
  includeSpeech?: boolean;
}

const MAX_RANGES = 60;
const time = (seconds: number): string => String(Math.round(seconds * 1000) / 1000);
const name = (text: string): string => JSON.stringify(text.length > 60 ? `${text.slice(0, 57)}...` : text);

/** Short names for ids. A UUID costs about 20 tokens each time it is written; "c12" costs two. */
export class IdAliases {
  private readonly toShort = new Map<string, string>();
  private readonly toLong = new Map<string, string>();

  add(prefix: string, ids: readonly string[]): void {
    ids.forEach((id, i) => {
      const short = `${prefix}${i + 1}`;
      this.toShort.set(id, short);
      this.toLong.set(short, id);
    });
  }

  short(id: string): string {
    return this.toShort.get(id) ?? id;
  }

  long(alias: string): string {
    return this.toLong.get(alias) ?? alias;
  }

  /** Swaps full ids for short ones inside a message meant for the model. */
  shorten(text: string): string {
    let out = text;
    for (const [id, short] of this.toShort) if (id.length >= 8) out = out.split(id).join(short);
    return out;
  }

  /** Swaps short ids back in every string field that is named as an id. Other text is left alone. */
  expand<T>(value: T, key = ''): T {
    if (typeof value === 'string') return (/ids?$/i.test(key) ? this.long(value) : value) as T;
    if (Array.isArray(value)) return value.map((item: unknown) => this.expand(item, key)) as T;
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([field, item]) => [field, this.expand(item, field)])) as T;
    }
    return value;
  }
}

/** The same project always gets the same short ids, whichever part of it is sent. */
export function aliasesFor(input: Pick<CompactInput, 'tracks' | 'assets' | 'texts'>): IdAliases {
  const aliases = new IdAliases();
  aliases.add('m', input.assets.map((asset) => asset.id));
  aliases.add('t', input.tracks.map((track) => track.id));
  aliases.add('c', input.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
  aliases.add('x', (input.texts ?? []).map((text) => text.id));
  return aliases;
}

function clipLine(clip: CompactClip, aliases: IdAliases): string {
  const parts = [
    aliases.short(clip.id),
    aliases.short(clip.assetId),
    `${time(clip.startSeconds)}-${time(clip.startSeconds + clip.durationSeconds)}`,
    `@${time(clip.inPointSeconds)}`,
  ];
  if (clip.linkedClipId) parts.push(`+${aliases.short(clip.linkedClipId)}`);
  if (clip.transform && clip.transform.scale !== 1) parts.push(`zoom ${clip.transform.scale}`);
  if (clip.color) parts.push(`color ${clip.color.brightness}/${clip.color.contrast}/${clip.color.saturation}`);
  if (clip.speed !== undefined && clip.speed !== 1) parts.push(clip.speed === 0 ? 'held frame' : `speed ${clip.speed}x`);
  const { look, transitionIn, motion, videoEffects, layout } = clip.effects ?? {};
  if (look?.id) parts.push(`filter ${look.id}`);
  if (transitionIn) parts.push(`transition ${transitionIn.id} ${time(transitionIn.seconds)}`);
  if (motion) parts.push(`motion ${motion}`);
  if (videoEffects?.length) parts.push(`effects ${videoEffects.map((effect) => effect.id).join('/')}`);
  if (layout) parts.push(`on top at ${time(layout.x)}/${time(layout.y)} size ${time(layout.scale)}`);
  return parts.join(' ');
}

export const COMPACT_LEGEND =
  'Timeline format: "clip media start-end @source-in +linked-clip", times in seconds. m, t and c are the ids of media, tracks and clips.';

export function compactTimeline(input: CompactInput): { text: string; aliases: IdAliases; omittedClips: number } {
  const aliases = aliasesFor(input);
  const { window } = input;
  const inWindow = (clip: CompactClip) =>
    !window || (clip.startSeconds < window.endSeconds && clip.startSeconds + clip.durationSeconds > window.startSeconds);
  const shown = new Set<string>();
  let omittedClips = 0;
  const trackLines = input.tracks.flatMap((track) => {
    const clips = [...track.clips].sort((a, b) => a.startSeconds - b.startSeconds);
    const visible = clips.filter(inWindow);
    omittedClips += clips.length - visible.length;
    for (const clip of visible) shown.add(clip.assetId);
    const end = clips.reduce((max, clip) => Math.max(max, clip.startSeconds + clip.durationSeconds), 0);
    const flags = `${track.locked ? ' locked' : ''}${track.muted ? ' muted' : ''}`;
    const hidden = clips.length > visible.length ? `, ${clips.length - visible.length} clips outside the shown range` : '';
    return [
      `${aliases.short(track.id)} ${track.role} ${name(track.name)}${flags} ends ${time(end)}${hidden}`,
      ...visible.map((clip) => `  ${clipLine(clip, aliases)}`),
    ];
  });
  const mediaLines = input.assets.map((asset) => {
    const line = `${aliases.short(asset.id)} ${asset.kind} ${asset.durationSeconds === null ? 'still' : time(asset.durationSeconds)} ${name(asset.fileName)}`;
    if (!input.includeSpeech || !asset.keepRanges?.length || !shown.has(asset.id)) return line;
    // Only the sound that is used by a listed clip can matter.
    const used = input.tracks.flatMap((track) => track.clips.filter((clip) => clip.assetId === asset.id && inWindow(clip)));
    const ranges = asset.keepRanges.filter((range) =>
      used.some((clip) => range.startSeconds < clip.inPointSeconds + clip.durationSeconds * (clip.speed ?? 1) && range.endSeconds > clip.inPointSeconds),
    );
    const more = ranges.length > MAX_RANGES ? ` and ${ranges.length - MAX_RANGES} more` : '';
    return `${line} not silent: ${ranges.slice(0, MAX_RANGES).map((range) => `${time(range.startSeconds)}-${time(range.endSeconds)}`).join(' ')}${more}`;
  });
  const texts = (input.texts ?? []).filter((text) => !window || (text.startSeconds < window.endSeconds && text.startSeconds + text.durationSeconds > window.startSeconds));
  const textLines = texts.length > 0 ? ['Text on the video', ...texts.map((text) => `${aliases.short(text.id)} ${time(text.startSeconds)}-${time(text.startSeconds + text.durationSeconds)} ${name(text.text)}`)] : [];
  return { text: [`${time(input.frameRate)} fps`, 'Media', ...mediaLines, 'Tracks', ...trackLines, ...textLines].join('\n'), aliases, omittedClips };
}
