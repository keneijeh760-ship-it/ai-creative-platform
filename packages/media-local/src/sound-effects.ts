/**
 * The sound effects that ship with the app. Pure, with no imports, because the panel, the desktop app and the browser
 * all read it. The files are in `packages/media-local/sounds`. `scripts/make-sounds.mjs` calculates them, so they are
 * ours, except the two laughs: those are recordings in the public domain, listed in `sound-sources.md`.
 */
export const SOUND_EFFECTS = [
  { id: 'pop', label: 'Pop', group: 'Text and cuts', seconds: 0.18 },
  { id: 'bubble', label: 'Bubble', group: 'Text and cuts', seconds: 0.3 },
  { id: 'click', label: 'Click', group: 'Text and cuts', seconds: 0.12 },
  { id: 'shutter', label: 'Camera shutter', group: 'Text and cuts', seconds: 0.35 },
  { id: 'typing', label: 'Typing', group: 'Text and cuts', seconds: 1.6 },
  { id: 'rip', label: 'Paper rip', group: 'Text and cuts', seconds: 0.75 },
  { id: 'swish', label: 'Swish', group: 'Movement', seconds: 0.35 },
  { id: 'whoosh', label: 'Whoosh', group: 'Movement', seconds: 0.8 },
  { id: 'riser', label: 'Riser', group: 'Movement', seconds: 2.5 },
  { id: 'riserhit', label: 'Riser with hit', group: 'Movement', seconds: 3.6 },
  { id: 'suckin', label: 'Reverse suck-in', group: 'Movement', seconds: 1.2 },
  { id: 'rewind', label: 'Rewind', group: 'Movement', seconds: 0.9 },
  { id: 'tapestop', label: 'Tape stop', group: 'Movement', seconds: 1.1 },
  { id: 'scratch', label: 'Scratch', group: 'Movement', seconds: 0.6 },
  { id: 'laser', label: 'Laser', group: 'Movement', seconds: 0.45 },
  { id: 'slide', label: 'Falling slide whistle', group: 'Movement', seconds: 1.3 },
  { id: 'boom', label: 'Boom', group: 'Impact', seconds: 1.8 },
  { id: 'drop', label: 'Bass drop', group: 'Impact', seconds: 1.6 },
  { id: 'thud', label: 'Thud', group: 'Impact', seconds: 0.4 },
  { id: 'punch', label: 'Punch', group: 'Impact', seconds: 0.45 },
  { id: 'echohit', label: 'Deep echo hit', group: 'Impact', seconds: 2.6 },
  { id: 'trailer', label: 'Trailer horn', group: 'Impact', seconds: 2.8 },
  { id: 'heartbeat', label: 'Heartbeat', group: 'Impact', seconds: 1.8 },
  { id: 'glitch', label: 'Glitch', group: 'Impact', seconds: 0.5 },
  { id: 'explosion', label: 'Explosion', group: 'Impact', seconds: 2.2 },
  { id: 'suspense', label: 'Suspense', group: 'Impact', seconds: 3 },
  { id: 'ding', label: 'Ding', group: 'Alerts', seconds: 1.4 },
  { id: 'notification', label: 'Notification', group: 'Alerts', seconds: 0.8 },
  { id: 'success', label: 'Success', group: 'Alerts', seconds: 1.2 },
  { id: 'wrong', label: 'Wrong answer', group: 'Alerts', seconds: 0.7 },
  { id: 'cash', label: 'Cash register', group: 'Alerts', seconds: 1.5 },
  { id: 'sparkle', label: 'Sparkle', group: 'Alerts', seconds: 1.6 },
  { id: 'chime', label: 'Magic chime', group: 'Alerts', seconds: 2.6 },
  { id: 'levelup', label: 'Level up', group: 'Alerts', seconds: 1.1 },
  { id: 'countdown', label: 'Countdown', group: 'Alerts', seconds: 3.6 },
  { id: 'buzz', label: 'Phone buzz', group: 'Alerts', seconds: 1.5 },
  { id: 'bleep', label: 'Censor bleep', group: 'Alerts', seconds: 0.8 },
  { id: 'rimshot', label: 'Ba-dum-tss', group: 'Fun and life', seconds: 1.5 },
  { id: 'drumroll', label: 'Drum roll', group: 'Fun and life', seconds: 2 },
  { id: 'applause', label: 'Applause', group: 'Fun and life', seconds: 3.5 },
  { id: 'crowdlaugh', label: 'Crowd laugh', group: 'Fun and life', seconds: 3.4 },
  { id: 'sitcomlaugh', label: 'Sitcom laugh', group: 'Fun and life', seconds: 3.6 },
  { id: 'horn', label: 'Air horn', group: 'Fun and life', seconds: 1.3 },
  { id: 'trombone', label: 'Sad trombone', group: 'Fun and life', seconds: 3.3 },
  { id: 'boing', label: 'Boing', group: 'Fun and life', seconds: 0.9 },
  { id: 'knock', label: 'Door knock', group: 'Fun and life', seconds: 0.9 },
  { id: 'drip', label: 'Water drop', group: 'Fun and life', seconds: 0.9 },
  { id: 'clock', label: 'Ticking clock', group: 'Fun and life', seconds: 2 },
  { id: 'crickets', label: 'Crickets', group: 'Fun and life', seconds: 2.2 },
  { id: 'thunder', label: 'Thunder', group: 'Fun and life', seconds: 4 },
] as const;

export type SoundEffect = (typeof SOUND_EFFECTS)[number];
export type SoundEffectId = SoundEffect['id'];

export function soundEffect(id: unknown): SoundEffect | undefined {
  return SOUND_EFFECTS.find((sound) => sound.id === id);
}

/** The name the sound has in a project. */
export function soundFileName(sound: SoundEffect): string {
  return `${sound.label}.wav`;
}
