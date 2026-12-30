import type { AssCaptionTrack, MeasureText } from './captions-ass';
import type { FrameSize } from './frame-layout';
import { graphicFade, graphicItems, type GraphicTitle } from './graphics';

/** `\p4` divides every number by 8, so whole numbers are fine enough. */
const FINE = 8;

/** A filled shape, as the text of an event. */
export interface AssShape {
  startSeconds: number;
  endSeconds: number;
  body: string;
}

/** What a mark or a card draws between two moments, as tracks for libass in drawing order. All times are on the clock of the document. */
export function graphicTracks(title: GraphicTitle, from: number, to: number, frame: FrameSize, measure: MeasureText): AssCaptionTrack[] {
  const at = title.startSeconds;
  return graphicItems(title, frame, measure).flatMap((item): AssCaptionTrack[] => {
    const [startSeconds, endSeconds] = [Math.max(from, at + item.from), Math.min(to, at + item.to)];
    if (endSeconds - startSeconds < 0.005) return [];
    const { born, end, fadeIn, fadeOut } = graphicFade(item, title.durationSeconds);
    if (item.kind === 'text') return [{ preset: 'title', style: item.look, cues: [{ startSeconds, endSeconds, text: item.text, whole: { startSeconds: at + born, endSeconds: at + end } }] }];
    const ms = (seconds: number) => Math.round((at + seconds - startSeconds) * 1000);
    const fades = ms(born + fadeIn) > 0 || ms(end - fadeOut) < (endSeconds - startSeconds) * 1000;
    const fade = fades ? `\\fade(255,0,255,${[born, born + fadeIn, end - fadeOut, end].map(ms).join(',')})` : '';
    const color = `${item.color.slice(5, 7)}${item.color.slice(3, 5)}${item.color.slice(1, 3)}`.toUpperCase();
    const clear = Math.round((1 - item.opacity) * 255).toString(16).toUpperCase().padStart(2, '0');
    const path = item.outlines
      .map((outline) => {
        const whole = outline.map((value) => Math.round(value * FINE));
        return `m ${whole[0]} ${whole[1]} l ${whole.slice(2).join(' ')}`;
      })
      .join(' ');
    return [{ preset: 'title', cues: [], shape: { startSeconds, endSeconds, body: `{\\an7\\pos(0,0)\\bord0\\shad0\\1c&H${color}&\\1a&H${clear}&${fade}\\p4}${path}` } }];
  });
}
