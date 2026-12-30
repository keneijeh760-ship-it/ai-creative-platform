import type { TextStyle } from '@acp/contracts';

/** Starting points for text. Every part can be changed afterwards. */
export const TITLE_PRESETS: readonly { id: string; label: string; text: string; style: TextStyle }[] = [
  { id: 'title', label: 'Title', text: 'Your title', style: { size: 1.8 } },
  { id: 'headline', label: 'Headline', text: 'BIG NEWS', style: { font: 'anton', size: 2.4, upperCase: true, animation: 'rise' } },
  { id: 'lower', label: 'Name tag', text: 'Your name', style: { font: 'fira', size: 1, box: { color: '#111111', opacity: 0.85 }, position: { x: 0.25, y: 0.8 }, animation: 'fade' } },
  { id: 'label', label: 'Label', text: 'New in stock', style: { font: 'andika', size: 0.9, color: '#111111', box: { color: '#f5c451', opacity: 1 }, position: { x: 0.5, y: 0.2 } } },
  { id: 'price', label: 'Price', text: '₦5,000', style: { font: 'unbounded', size: 1.8, color: '#ffe14d', outline: { color: '#111111', width: 1.6 } } },
  { id: 'note', label: 'Handwritten', text: 'a little note', style: { font: 'playpen', size: 1.2, outline: { color: '#000000', width: 0.5 }, animation: 'words' } },
  { id: 'elegant', label: 'Elegant', text: 'Our story', style: { font: 'serif', size: 1.7, outline: { color: '#000000', width: 0 }, animation: 'fade' } },
  { id: 'glow', label: 'Bright edge', text: 'Watch this', style: { font: 'unbounded', size: 1.3, outline: { color: '#e0218a', width: 2 }, animation: 'rise' } },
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
