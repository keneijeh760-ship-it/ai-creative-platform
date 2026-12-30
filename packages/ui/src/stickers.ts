import { type Sticker, stickerFileName } from '../../media-local/src/stickers';
import { STICKER_FILES } from './stickerFiles.js';

export const stickerUrl = (sticker: Sticker): string => STICKER_FILES[`../../media-local/stickers/${sticker.id}.png`] ?? '';

export async function loadSticker(sticker: Sticker): Promise<File> {
  const response = await fetch(stickerUrl(sticker));
  if (!response.ok) throw new Error('That sticker could not be loaded.');
  return new File([await response.blob()], stickerFileName(sticker), { type: 'image/png' });
}
