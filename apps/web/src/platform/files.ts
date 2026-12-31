import type { MediaFacts } from '../engine/protocol';

const EXTENSIONS: Record<MediaFacts['kind'], string[]> = {
  VIDEO: ['.mp4', '.mov', '.mkv', '.webm', '.m4v'],
  AUDIO: ['.mp3', '.wav', '.aac', '.m4a', '.flac'],
  IMAGE: ['.png', '.jpg', '.jpeg', '.webp', '.gif'],
};
const ACCEPT = Object.values(EXTENSIONS).flat();
const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.aac': 'audio/aac', '.m4a': 'audio/mp4', '.flac': 'audio/flac',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
};

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}

export function kindOf(name: string): MediaFacts['kind'] | null {
  const extension = extensionOf(name);
  return (Object.keys(EXTENSIONS) as MediaFacts['kind'][]).find((kind) => EXTENSIONS[kind].includes(extension)) ?? null;
}

export function mimeOf(name: string): string {
  return MIME[extensionOf(name)] ?? 'application/octet-stream';
}

export interface PickedFile {
  file: File;
  /** Present where the browser can reopen the original later. */
  handle: FileSystemFileHandle | null;
}

type PickerWindow = Window & {
  showOpenFilePicker?: (options: object) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: object) => Promise<FileSystemFileHandle>;
};
const pickers = window as PickerWindow;
const cancelled = (error: unknown) => error instanceof DOMException && error.name === 'AbortError';

export async function pickFiles(multiple: boolean): Promise<PickedFile[]> {
  if (pickers.showOpenFilePicker) {
    try {
      const handles = await pickers.showOpenFilePicker({
        multiple,
        types: [{ description: 'Video, audio and images', accept: { 'video/*': EXTENSIONS.VIDEO, 'audio/*': EXTENSIONS.AUDIO, 'image/*': EXTENSIONS.IMAGE } }],
      });
      return Promise.all(handles.map(async (handle) => ({ handle, file: await handle.getFile() })));
    } catch (error) {
      if (cancelled(error)) return [];
      throw error;
    }
  }
  return new Promise((done) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    input.accept = ACCEPT.join(',');
    input.hidden = true;
    document.body.append(input);
    const finish = () => {
      input.remove();
      done([...(input.files ?? [])].map((file) => ({ file, handle: null })));
    };
    input.addEventListener('change', finish, { once: true });
    input.addEventListener('cancel', finish, { once: true });
    input.click();
  });
}

/** False when the person closed the dialog. Browsers without a save dialog put the file in Downloads. */
export async function saveFile(
  file: File,
  name: string,
  type: { description: string; accept: Record<string, string[]> } = { description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } },
): Promise<boolean> {
  if (pickers.showSaveFilePicker) {
    try {
      const handle = await pickers.showSaveFilePicker({ suggestedName: name, types: [type] });
      const writable = await handle.createWritable();
      await file.stream().pipeTo(writable);
      return true;
    } catch (error) {
      if (cancelled(error)) return false;
      // The dialog only opens soon after a click. When the work took longer, the file goes to Downloads.
      if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The download reads the URL after this returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** Same rules as the desktop export name. */
export function exportName(projectName: string, extension = 'mp4'): string {
  const cleaned = [...projectName]
    .map((char) => (char < ' ' || '<>:"/\\|?*'.includes(char) ? ' ' : char))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100)
    .replace(/[. ]+$/, '');
  return `${cleaned || 'composition'}.${extension}`;
}
