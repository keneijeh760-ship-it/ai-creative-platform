import type { TextStyle } from '@acp/contracts';

/** Starting points for text. Every part can be changed afterwards. */
export const TITLE_PRESETS: readonly { id: string; label: string; text: string; style: TextStyle }[] = [
  { id: 'title', label: 'Title', text: 'Your title', style: { size: 1.8 } },
  { id: 'headline', label: 'Headline', text: 'BIG NEWS', style: { font: 'anton', size: 2.4, upperCase: true, animation: 'rise' } },
  { id: 'lower', label: 'Name tag', text: 'Your name', style: { font: 'fira', size: 1, box: { color: '#111111', opacity: 0.85 }, position: { x: 0.25, y: 0.8 }, animation: 'fade' } },
  { id: 'label', label: 'Label', text: 'New in stock', style: { font: 'andika', size: 0.9, color: '#111111', box: { color: '#f5c451', opacity: 1 }, position: { x: 0.5, y: 0.2 } } },
  { id: 'price', label: 'Price', text: 'Only $25', style: { font: 'unbounded', size: 1.8, color: '#ffe14d', outline: { color: '#111111', width: 1.6 } } },
  { id: 'note', label: 'Handwritten', text: 'a little note', style: { font: 'playpen', size: 1.2, outline: { color: '#000000', width: 0.5 }, animation: 'words' } },
  { id: 'elegant', label: 'Elegant', text: 'Our story', style: { font: 'serif', size: 1.7, outline: { color: '#000000', width: 0 }, animation: 'fade' } },
  { id: 'hook', label: 'Hook', text: 'Wait for it', style: { font: 'bangers', size: 2, color: '#ffe14d', outline: { color: '#111111', width: 1.5 }, animation: 'pop' } },
  { id: 'stamp', label: 'Stamp', text: 'Sold out', style: { font: 'bebas', size: 2.2, upperCase: true, color: '#ef4b4b', outline: { color: '#ffffff', width: 1 }, animation: 'stomp' } },
  { id: 'typed', label: 'Typed', text: 'Day one', style: { font: 'typewriter', size: 1.2, outline: { color: '#000000', width: 0.5 }, animation: 'typewriter' } },
  { id: 'script', label: 'Script', text: 'With love', style: { font: 'vibes', size: 1.9, outline: { color: '#000000', width: 0.4 }, animation: 'fade' } },
  { id: 'glow', label: 'Bright edge', text: 'Watch this', style: { font: 'unbounded', size: 1.3, outline: { color: '#e0218a', width: 2 }, animation: 'rise' } },
  { id: 'neon', label: 'Neon', text: 'Open late', style: { font: 'poppins', size: 1.8, outline: { color: '#e0218a', width: 0.4 }, glow: '#ff2bd6', animation: 'flicker' } },
  { id: 'sunset', label: 'Two colors', text: 'Golden hour', style: { font: 'anton', size: 2.2, color: '#ffe14d', gradient: '#e0218a', outline: { color: '#111111', width: 0.5 }, animation: 'blur' } },
  { id: 'rough', label: 'Rough', text: 'ROAD TRIP', style: { font: 'distressed', size: 2.2, outline: { color: '#000000', width: 0 }, animation: 'pop' } },
  { id: 'slant', label: 'Italic', text: 'Part one', style: { font: 'instrument', size: 2, outline: { color: '#000000', width: 0 }, animation: 'blur' } },
  { id: 'window', label: 'See-through', text: 'SUMMER', style: { font: 'anton', size: 3, spacing: 0.04, cutout: true, box: { color: '#ffffff', opacity: 1 } } },
  { id: 'arch', label: 'Bent', text: 'Best day ever', style: { font: 'poppins', size: 1.6, curve: 90 } },
];

export const CAPTION_LOOKS: readonly { id: string; label: string; style: TextStyle | undefined }[] = [
  { id: 'classic', label: 'Classic', style: undefined },
  { id: 'yellow', label: 'Yellow word', style: { highlight: '#ffe14d', upperCase: true } },
  { id: 'green', label: 'Green word', style: { font: 'anton', highlight: '#5cf08a', upperCase: true } },
  { id: 'boxed', label: 'Boxed', style: { font: 'fira', box: { color: '#111111', opacity: 0.85 } } },
  { id: 'typed', label: 'Word by word', style: { font: 'fira', animation: 'words' } },
  { id: 'soft', label: 'Handwritten', style: { font: 'playpen', outline: { color: '#000000', width: 0.6 } } },
];

export const SWATCHES = ['#ffffff', '#111111', '#ffe14d', '#f5943c', '#ef4b4b', '#e0218a', '#8b5cf6', '#3b82f6', '#22c7c7', '#5cf08a'];
