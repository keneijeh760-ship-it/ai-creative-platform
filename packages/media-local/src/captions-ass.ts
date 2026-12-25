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
  const clamped = Math.max(0, seconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.round((clamped - Math.floor(clamped)) * 100);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function escapeAss(text: string): string {
  return text.replace(/[{}\\]/g, '\\$&').replace(/\n/g, '\\N');
}

/** Build a single ASS document for burned-in captions across the composition timeline. */
export function buildAssDocument(tracks: AssCaptionTrack[]): string {
  const styleFor = (preset: AssCaptionTrack['preset']) => {
    if (preset === 'hormozi_pop') {
      return 'Style: Hormozi,Arial Black,72,&H00FFFFFF,&H000000FF,&H00000000,&H96000000,1,0,0,0,100,100,0,0,1,4,2,2,80,80,120,1';
    }
    return 'Style: CleanLower,Arial,42,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,1,2,40,40,60,1';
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
    'PlayResX: 1920',
    'PlayResY: 1080',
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
