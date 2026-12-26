import { captionLayout, type FrameSize } from './frame-layout';

export interface AssCaptionCue {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

export interface AssCaptionTrack {
  preset: 'hormozi_pop' | 'clean_lower';
  cues: AssCaptionCue[];
}

function assTimestamp(seconds: number): string {
  // Work in whole centiseconds so 1.999 rounds to 2.00 instead of the invalid 1.100.
  const total = Math.round(Math.max(0, seconds) * 100);
  const hours = Math.floor(total / 360_000);
  const minutes = Math.floor((total % 360_000) / 6_000);
  const secs = Math.floor((total % 6_000) / 100);
  const centis = total % 100;
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function escapeAss(text: string): string {
  return text.replace(/[{}\\]/g, '\\$&').replace(/\n/g, '\\N');
}

/** Three decimals at most, without trailing zeros. */
const num = (value: number) => String(Number(value.toFixed(3)));

/** Build a single ASS document for burned-in captions across the composition timeline. */
export function buildAssDocument(tracks: AssCaptionTrack[], frame: FrameSize = { width: 1920, height: 1080 }): string {
  const { frameWidth, frameHeight } = captionLayout('clean_lower', frame);
  const styleFor = (preset: AssCaptionTrack['preset']) => {
    const layout = captionLayout(preset, frame);
    const name = preset === 'hormozi_pop' ? 'Hormozi' : 'CleanLower';
    // ASS stores transparency, not opacity.
    const shadowAlpha = Math.round((1 - layout.shadowOpacity) * 255).toString(16).toUpperCase().padStart(2, '0');
    const colours = `&H00FFFFFF,&H000000FF,&H00000000,&H${shadowAlpha}000000`;
    const edges = `${num(layout.outline)},${num(layout.shadow)}`;
    const margins = `${layout.side},${layout.side},${layout.bottom}`;
    return `Style: ${name},${layout.family},${num(layout.lineHeight)},${colours},${layout.weight > 400 ? 1 : 0},0,0,0,100,100,0,0,1,${edges},2,${margins},1`;
  };
  const styles = Array.from(new Set(tracks.map((track) => track.preset))).map(styleFor);
  const events: string[] = [];
  for (const track of tracks) {
    const style = track.preset === 'hormozi_pop' ? 'Hormozi' : 'CleanLower';
    for (const cue of track.cues) {
      events.push(
        `Dialogue: 0,${assTimestamp(cue.startSeconds)},${assTimestamp(cue.endSeconds)},${style},,0,0,0,,${escapeAss(cue.text)}`,
      );
    }
  }
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${frameWidth}`,
    `PlayResY: ${frameHeight}`,
    'ScaledBorderAndShadow: yes',
    'WrapStyle: 0',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n');
}
