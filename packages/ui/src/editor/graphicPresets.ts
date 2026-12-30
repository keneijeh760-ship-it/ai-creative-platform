import type { TextGraphic, TextStyle } from '@acp/contracts';
import { MARKS } from '../../../media-local/src/graphics';

export interface GraphicPreset {
  id: string;
  label: string;
  /** What it does, for the person who chooses. */
  about: string;
  text: string;
  seconds: number;
  style: TextStyle;
  graphic: TextGraphic;
}

/** The words are only there to be replaced. */
export const CARD_PRESETS: readonly GraphicPreset[] = [
  { id: 'list', label: 'Numbered list', about: 'The numbers wait, and each item fills in', text: 'First thing\nSecond thing\nThird thing', seconds: 5, style: { font: 'poppins' }, graphic: { id: 'list', times: [0.4, 1.4, 2.4] } },
  { id: 'ticks', label: 'Checklist', about: 'A tick draws itself in front of each item', text: 'First point\nSecond point\nThird point', seconds: 5, style: { font: 'poppins' }, graphic: { id: 'list', bullets: 'tick', accent: '#5cf08a', times: [0.4, 1.4, 2.4] } },
  { id: 'quote', label: 'Quote', about: 'Words in a speech bubble', text: 'Write what they said here\nTheir name', seconds: 4, style: { font: 'poppins' }, graphic: { id: 'quote', accent: '#3b82f6' } },
  { id: 'counter', label: 'Counting number', about: 'Counts up to a number or a price', text: '100\nwhat it counts', seconds: 3.5, style: { font: 'poppins' }, graphic: { id: 'counter' } },
  { id: 'compare', label: 'Before and after', about: 'Two sides, one after the other', text: 'Before\nHow it was\nAfter\nHow it is now', seconds: 4, style: { font: 'poppins' }, graphic: { id: 'compare', accent: '#5cf08a', times: [0, 1] } },
  { id: 'step', label: 'Step', about: 'A number that opens into words', text: '1\nWhat to do first', seconds: 3, style: { font: 'poppins', position: { x: 0.5, y: 0.2 } }, graphic: { id: 'step' } },
  { id: 'name', label: 'Name label', about: 'Who is speaking', text: 'Your name\nWhat you do', seconds: 4, style: { font: 'poppins', position: { x: 0.5, y: 0.62 } }, graphic: { id: 'name' } },
];

const COLORS: Partial<Record<(typeof MARKS)[number]['id'], string>> = { arrow_curved: '#ef4b4b', circle: '#ef4b4b', strike: '#ef4b4b', cross: '#ef4b4b', tick: '#5cf08a', brackets: '#ffffff' };
export const MARK_PRESETS: readonly GraphicPreset[] = MARKS.map(({ id, label }) => ({
  id,
  label,
  about: 'Draws itself',
  text: label,
  seconds: 3,
  style: {},
  graphic: { id, color: COLORS[id] ?? '#ffe14d', drawSeconds: 0.6 },
}));
