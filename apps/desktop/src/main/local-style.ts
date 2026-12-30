import { randomUUID } from 'node:crypto';
import { ClipEffects, HexColor, TextStyle } from '@acp/contracts';
import { TEXT_FONTS } from '@acp/media-local';
import type { LookContent, SavedLook, StyleChange, StyleKit } from '@acp/ui';
import { LocalProjectError } from './local-projects';

export const MAX_LOOKS = 100;
export const MAX_COLORS = 6;
export const MAX_FONTS = 2;
export const MAX_LOGO_BYTES = 10 * 1024 * 1024;

const LookEffects = ClipEffects.pick({ color: true, look: true, videoEffects: true, motion: true }).strict();
const EMPTY: StyleKit = { looks: [], colors: [], fonts: [], logo: null };

/** Where a host keeps the kit. */
export interface StyleFiles {
  /** Null when nothing was saved yet. */
  read(): Promise<string | null>;
  write(data: string): Promise<void>;
  /** Puts a file that could not be read aside, so that nothing is lost. */
  setAside(): Promise<void>;
  writeLogo(key: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
  readLogo(key: string): Promise<Uint8Array<ArrayBuffer>>;
}

const refuse = (message: string): never => {
  throw new LocalProjectError(message, 'INVALID_INPUT');
};

function parseName(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 60 ? name : refuse('Give it a name of up to 60 characters.');
}

function parseLook(value: unknown): LookContent {
  const { kind, effects, style } = (value ?? {}) as Record<string, unknown>;
  if (kind === 'clip') {
    const parsed = LookEffects.safeParse(effects);
    if (parsed.success && Object.values(parsed.data).some((part) => part !== undefined)) return { kind, effects: parsed.data };
  } else if (kind === 'text') {
    const parsed = TextStyle.safeParse(style);
    if (parsed.success) return { kind, style: parsed.data };
  }
  return refuse('There is no look here to save.');
}

function parseBrand(colors: unknown, fonts: unknown): Pick<StyleKit, 'colors' | 'fonts'> {
  const list = HexColor.array().max(MAX_COLORS).safeParse(colors);
  if (!list.success) return refuse(`Choose up to ${MAX_COLORS} colors.`);
  if (!Array.isArray(fonts) || fonts.length > MAX_FONTS || !fonts.every((id) => TEXT_FONTS.some((font) => font.id === id))) return refuse(`Choose up to ${MAX_FONTS} fonts of the app.`);
  return { colors: [...new Set(list.data.map((color) => color.toLowerCase()))], fonts: [...new Set(fonts as string[])] };
}

/** The kind of picture by its first bytes. A name can say anything. */
export function logoType(data: Uint8Array): 'png' | 'jpg' | 'webp' | null {
  const starts = (bytes: number[], at = 0) => bytes.every((byte, i) => data[at + i] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpg';
  return starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8) ? 'webp' : null;
}

function parseKit(raw: string): StyleKit {
  const stored = JSON.parse(raw) as StyleKit;
  // One entry from a newer version must not hide the others.
  const keep = <T>(items: unknown, read: (item: never) => T): T[] =>
    (items as never[]).flatMap((item) => {
      try {
        return [read(item)];
      } catch {
        return [];
      }
    });
  return {
    looks: keep(stored.looks, (item: SavedLook) => ({ id: String(item.id), name: parseName(item.name), ...parseLook(item) })),
    colors: keep(stored.colors, (color: string) => HexColor.parse(color)).slice(0, MAX_COLORS),
    fonts: stored.fonts.filter((id) => TEXT_FONTS.some((font) => font.id === id)).slice(0, MAX_FONTS),
    logo: stored.logo && /^logo-[0-9a-f-]{36}\.(png|jpg|webp)$/.test(stored.logo.key) ? { fileName: String(stored.logo.fileName), key: stored.logo.key } : null,
  };
}

/** Looks and the brand of the user, shared by all projects. Everything is checked here, because it comes from the window. */
export class LocalStyleStore {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly files: StyleFiles) {}

  async get(): Promise<StyleKit> {
    const raw = await this.files.read();
    if (raw === null) return EMPTY;
    try {
      return parseKit(raw);
    } catch {
      await this.files.setAside();
      return EMPTY;
    }
  }

  change(value: unknown): Promise<StyleKit> {
    const next = this.queue.then(async () => {
      const kit = await this.apply(await this.get(), (value ?? {}) as StyleChange);
      await this.files.write(`${JSON.stringify(kit, null, 2)}\n`);
      return kit;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }

  async logo(): Promise<{ fileName: string; key: string; data: Uint8Array<ArrayBuffer> } | null> {
    const { logo } = await this.get();
    return logo && { ...logo, data: await this.files.readLogo(logo.key) };
  }

  private async apply(kit: StyleKit, change: StyleChange): Promise<StyleKit> {
    switch (change.type) {
      case 'addLook': {
        if (kit.looks.length >= MAX_LOOKS) return refuse(`You can keep ${MAX_LOOKS} looks. Delete one first.`);
        return { ...kit, looks: [...kit.looks, { id: randomUUID(), name: parseName(change.name), ...parseLook(change.look) }] };
      }
      case 'renameLook': {
        const name = parseName(change.name);
        return { ...kit, looks: kit.looks.map((look) => (look.id === change.id ? { ...look, name } : look)) };
      }
      case 'removeLook':
        return { ...kit, looks: kit.looks.filter((look) => look.id !== change.id) };
      case 'setBrand':
        return { ...kit, ...parseBrand(change.colors, change.fonts) };
      case 'setLogo': {
        const { data, fileName } = change;
        if (!(data instanceof Uint8Array) || data.length > MAX_LOGO_BYTES) return refuse('Choose a picture of up to 10 MB.');
        const type = logoType(data) ?? refuse('Choose a PNG, JPG or WebP picture.');
        // A new name each time: projects may still use the picture before it.
        const key = `logo-${randomUUID()}.${type}`;
        await this.files.writeLogo(key, data);
        return { ...kit, logo: { fileName: typeof fileName === 'string' && fileName.trim() ? fileName.trim().slice(0, 120) : 'Logo', key } };
      }
      case 'removeLogo':
        return { ...kit, logo: null };
      default:
        return refuse('Those settings are out of range.');
    }
  }
}
